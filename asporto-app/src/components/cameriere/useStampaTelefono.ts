import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { carrelloDaOrdine } from '../../lib/comandaCassa';
import { giaPagato } from '../../lib/conto';
import { printPreContoViaAgent, printErrorMessage, isPrintQueued } from '../../lib/lanPrint';
import { calculateRemovalsPrice } from '../../lib/orderCarrelloMap';
import { calculateItemPrice, roundCents } from '../../lib/priceUtils';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../../lib/printConfig';
import { scontoFromOrder, scontoLabel, type Sconto } from '../../lib/sconto';
import { stampaComanda } from '../../lib/stampaComanda';
import type { CustomizedItem, Tavolo } from '../../types/entities';
import { useConfirm } from '../ConfirmModal';
import { useToast } from '../Toast';
import type { ModoSalva } from './useAzioniTavolo';
import type { ContoCameriere } from './useContoTelefono';
import type { SalaCameriere } from './useSalaTelefono';

/** Quello che finisce in stampa: il conto a schermo, o quello salvato se il tavolo non è aperto. */
interface DaStampare { nome: string; coperti: number; allergie: string; cart: CustomizedItem[]; pieno: number; totale: number; sconto: Sconto; pagato: number }

/** Ristampa della comanda e pre-conto, dal tavolo aperto o dalla sala. */
export function useStampaTelefono({ products, ingredients }: SalaCameriere, conto: ContoCameriere, saveOrder: (modo: ModoSalva) => Promise<void>) {
  const { cart, selectedTable, sconto, pagato, fullTotal, total } = conto;
  const toast = useToast();
  const { confirm } = useConfirm();
  /** Stampa in corso (comanda o pre-conto): blocca i pulsanti, così più tocchi non mandano più stampe. */
  const [printBusy, setPrintBusy] = useState<null | 'comanda' | 'conto'>(null);

  /** Ristampa TUTTA la comanda (cucina + sala): azione secondaria, chiede conferma per evitare doppioni in cucina. */
  const handlePrint = async (table: Tavolo) => {
    if (printBusy) return;
    const daStampare = await contoDaStampare(table);
    if (!daStampare) return;
    const aperto = selectedTable?.id === table.id;
    const ok = await confirm({
      title: 'Ristampare tutta la comanda?',
      message: 'La cucina riceverà di nuovo TUTTI i piatti del tavolo. Per mandare solo le aggiunte usa Invia.',
      confirmLabel: 'Ristampa tutto',
      cancelLabel: 'Annulla',
    });
    if (!ok) return;
    setPrintBusy('comanda');
    try {
      // STAMPA = ristampa SEMPRE tutto il carrello (escluso Servizio/Coperto)
      const { failed, reason } = await stampaComanda(daStampare.cart, daStampare.nome, daStampare.allergie);
      if (failed.length > 0) throw reason;
      toast.addToast({
        type: 'success',
        title: 'Comanda stampata',
        message: 'Cucina e sala inviate alla stampante LAN.',
        duration: 2500,
      });
      if (aperto) await saveOrder('giaStampata');
    } catch (error) {
      console.error('Print failed:', error);
      toast.addToast({
        type: isPrintQueued(error) ? 'warning' : 'error',
        title: isPrintQueued(error) ? 'Comanda in attesa di stampa' : 'Stampa non riuscita',
        message: printErrorMessage(error),
        duration: isPrintQueued(error) ? 10000 : 4500,
      });
      // In attesa = uscirà comunque: l'ordine va salvato come se fosse stampato
      if (aperto && isPrintQueued(error)) await saveOrder('giaStampata');
    } finally {
      setPrintBusy(null);
    }
  };

  /** Il conto del tavolo: quello a schermo se è aperto, altrimenti quello salvato. null = niente da stampare. */
  async function contoDaStampare(table: Tavolo): Promise<DaStampare | null> {
    const base = { nome: table.nome, coperti: table.clienti || 0, allergie: table.allergie || '' };
    if (selectedTable?.id === table.id) {
      if (cart.length > 0) return { ...base, cart, pieno: fullTotal, totale: total, sconto, pagato };
    } else if (supabase) {
      const { data, error } = await supabase.from('ordini').select('*').eq('nome_cliente', table.nome).eq('status', 'IN_ATTESA')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) {
        toast.addToast({ type: 'error', title: 'Conto non letto', message: 'Controlla la connessione e riprova.', duration: 4000 });
        return null;
      }
      if (data?.carrello?.length) {
        const righe = carrelloDaOrdine(data, products, ingredients);
        return {
          ...base, cart: righe, pieno: roundCents(righe.reduce((s, i) => s + calculateItemPrice(i, ingredients), 0)),
          totale: Number(data.totale), sconto: scontoFromOrder(data), pagato: giaPagato(data),
        };
      }
    }
    toast.addToast({ type: 'info', title: 'Niente da stampare', message: `${table.nome} non ha ancora una comanda.`, duration: 3000 });
    return null;
  }

  const handlePreConto = async (table: Tavolo) => {
    if (printBusy) return;
    const daStampare = await contoDaStampare(table);
    if (!daStampare) return;
    setPrintBusy('conto');
    try {
      await printPreContoViaAgent(
        daStampare.cart,
        daStampare.nome,
        daStampare.totale,
        getPrintAgentUrl(),
        getPrinterIp(),
        getPrinterPort(),
        daStampare.coperti,
        daStampare.cart.map(item => calculateRemovalsPrice(item.removedIngredients, ingredients)),
        { discount: roundCents(daStampare.pieno - daStampare.totale), discountLabel: scontoLabel(daStampare.sconto), paid: daStampare.pagato },
      );
      toast.addToast({ type: 'success', title: 'Pre-conto stampato', message: 'Conto non fiscale inviato alla stampante.', duration: 2500 });
    } catch (error) {
      toast.addToast({ type: 'error', title: 'Stampa non riuscita', message: printErrorMessage(error), duration: 4500 });
    } finally {
      setPrintBusy(null);
    }
  };

  return { printBusy, handlePrint, handlePreConto };
}
