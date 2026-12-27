import { useState } from 'react';
import type { Ingredient } from '../../types/entities';
import { dividiPerStampa } from '../../lib/comandaCassa';
import { calculateItemPrice } from '../../lib/priceUtils';
import { scontoLabel } from '../../lib/sconto';
import { printReceiptViaAgent, printErrorMessage, isPrintQueued } from '../../lib/lanPrint';
import { stampaComanda } from '../../lib/stampaComanda';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../../lib/printConfig';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmModal';
import type { Ristampa } from './Scontrino';
import type { Conto } from './useConto';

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
      const { failed, reason } = await stampaComanda(items, tavolo, tableAllergie);
      if (failed.length > 0) throw reason;
      toast.addToast(kind === 'tutto'
        ? { type: 'success', title: 'Comanda stampata', message: 'Cucina e sala inviate alla stampante LAN.', duration: 2500 }
        : { type: 'success', title: 'Ristampata', message: `Comanda ${kind} inviata alla stampante.`, duration: 2500 });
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
