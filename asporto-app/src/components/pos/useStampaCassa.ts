import { useState } from 'react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import { dividiPerStampa } from '../../lib/comandaCassa';
import { calculateItemPrice } from '../../lib/priceUtils';
import { scontoLabel } from '../../lib/sconto';
import { printKitchenViaAgent, printSalaViaAgent, printReceiptViaAgent, printErrorMessage, isPrintQueued } from '../../lib/lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../../lib/printConfig';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmModal';
import type { Ristampa } from './Scontrino';
import type { Conto } from './useConto';

const stampaCucina = (items: CustomizedItem[], tavolo: string, allergie: string) => {
  const orderTime = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return printKitchenViaAgent(items, tavolo, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), orderTime, allergie || undefined);
};
const stampaSala = (items: CustomizedItem[], tavolo: string) =>
  printSalaViaAgent(items, tavolo, getPrintAgentUrl(), getPrinterIp(), getPrinterPort());

/**
 * Stampa i fogli di cucina e sala. Si provano sempre tutti e due, anche se il primo non esce:
 * `failed` dice quali non sono usciti.
 */
export async function stampaComanda(items: CustomizedItem[], tavolo: string, allergie: string): Promise<{ failed: string[]; reason: unknown }> {
  const { cucina, sala } = dividiPerStampa(items);
  const failed: string[] = [];
  let reason: unknown;
  if (cucina.length > 0) await stampaCucina(cucina, tavolo, allergie).catch((e: unknown) => { failed.push('cucina'); reason = e; });
  if (sala.length > 0) await stampaSala(sala, tavolo).catch((e: unknown) => { failed.push('sala'); reason = e; });
  return { failed, reason };
}

/** Ricevuta e ristampe della Cassa. */
export function useStampaCassa(conto: Conto, ingredients: Ingredient[], tableName: string | null) {
  const { cart, total, discountedTotal, sconto, tableAllergie } = conto;
  const toast = useToast();
  const { confirm } = useConfirm();
  /** Stampa in corso: blocca i pulsanti di stampa così più tocchi non mandano più copie. */
  const [printBusy, setPrintBusy] = useState<null | 'comanda' | 'ricevuta'>(null);

  const stampaRicevuta = async () => {
    if (cart.length === 0 || printBusy) return;
    setPrintBusy('ricevuta');
    try {
      await printReceiptViaAgent(cart, tableName || 'POS', discountedTotal, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), {
        lineTotals: cart.map(i => calculateItemPrice(i, ingredients)),
        subtotal: total,
        discount: Math.max(0, total - discountedTotal),
        discountLabel: scontoLabel(sconto),
      });
      toast.addToast({ type: 'success', title: 'Ricevuta stampata', message: 'Inviata alla stampante.', duration: 2500 });
    } catch (error) {
      toast.addToast({ type: 'error', title: 'Stampa non riuscita', message: printErrorMessage(error), duration: 4500 });
    } finally {
      setPrintBusy(null);
    }
  };

  /** Ristampa di cucina, sala o tutto: chiede conferma (doppioni in cucina) e segnala gli errori. */
  const ristampa = async (kind: Ristampa) => {
    if (cart.length === 0 || printBusy) return;
    const ok = await confirm({
      title: kind === 'tutto' ? 'Ristampare tutta la comanda?' : `Ristampare la comanda ${kind}?`,
      message: 'Viene stampato di nuovo TUTTO, non solo le aggiunte. Per mandare solo i piatti nuovi usa INVIA.',
      confirmLabel: 'Ristampa',
      cancelLabel: 'Annulla',
    });
    if (!ok) return;
    const tavolo = tableName || 'Tavolo';
    const items = kind === 'tutto' ? cart : dividiPerStampa(cart)[kind];
    if (items.length === 0) return;
    setPrintBusy('comanda');
    try {
      if (kind === 'tutto') {
        const { failed, reason } = await stampaComanda(items, tavolo, tableAllergie);
        if (failed.length > 0) throw reason;
        toast.addToast({ type: 'success', title: 'Comanda stampata', message: 'Cucina e sala inviate alla stampante LAN.', duration: 2500 });
      } else {
        if (kind === 'cucina') await stampaCucina(items, tavolo, tableAllergie);
        else await stampaSala(items, tavolo);
        toast.addToast({ type: 'success', title: 'Ristampata', message: `Comanda ${kind} inviata alla stampante.`, duration: 2500 });
      }
    } catch (error) {
      console.error('Print failed:', error);
      toast.addToast({
        type: isPrintQueued(error) ? 'warning' : 'error',
        title: isPrintQueued(error) ? 'Comanda in attesa di stampa' : 'Stampa non riuscita',
        message: printErrorMessage(error),
        duration: isPrintQueued(error) ? 10000 : 4500,
      });
    } finally {
      setPrintBusy(null);
    }
  };

  return { printBusy, stampaRicevuta, ristampa };
}
