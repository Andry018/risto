import { useState } from 'react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import { quotaRomana } from '../../lib/conto';
import { roundCents } from '../../lib/priceUtils';
import { applyItemSplit, splitAmount, type ItemSelection } from '../../lib/splitByItems';
import type { MetodoPagamento, TipoDivisione } from './FinestraDividi';
import type { Conto } from './useConto';

/** Pagamento in corso di una parte (per piatto): cosa si paga, cosa resta, quanto */
export interface PagamentoPiatti { paid: CustomizedItem[]; remaining: CustomizedItem[]; amount: number }

/** Quale finestra di pagamento è aperta e quanto si sta incassando. Le scritture le fa `useAzioniConto`. */
export function usePagamenti({ cart, discountedTotal, daIncassare, discountRatio }: Conto, ingredients: Ingredient[]) {
  const [sceltaAperta, setSceltaAperta] = useState(false);

  // Divisione
  const [dividiAperto, setDividiAperto] = useState(false);
  const [splitType, setSplitType] = useState<TipoDivisione>('NONE');
  const [customSplitCount, setCustomSplitCount] = useState(2);
  const [splitResult, setSplitResult] = useState<{ parts: number; eachAmount: number } | null>(null);
  /** Divisione per piatto: pezzi scelti per chi paga adesso */
  const [itemSelection, setItemSelection] = useState<ItemSelection>({});
  const [itemSplitPaying, setItemSplitPaying] = useState<PagamentoPiatti | null>(null);

  // Contanti
  const [cashOpen, setCashOpen] = useState(false);
  const [cashAmount, setCashAmount] = useState(0);
  /** Alla romana in contanti: quante quote mancano. 0 = pagamento unico */
  const [quoteContanti, setQuoteContanti] = useState(0);
  const [incassatoQuote, setIncassatoQuote] = useState(0);

  // Carta (ECR / PAX A35)
  const [cardOpen, setCardOpen] = useState(false);
  /** Importo fissato all'apertura: se arrivano altri piatti mentre si paga, la carta non deve cambiare cifra */
  const [cardTotal, setCardTotal] = useState(0);
  const [cardSplitParts, setCardSplitParts] = useState<number | undefined>(undefined);

  const apriContanti = (importo: number, quote = 0) => {
    setQuoteContanti(quote);
    setCashAmount(importo);
    setCashOpen(true);
  };

  const apriCarta = (splitParts?: number) => {
    setCardSplitParts(splitParts);
    setCardTotal(daIncassare);
    setCardOpen(true);
  };

  /** Avvia il pagamento dei piatti scelti. Se sono tutti, è un normale "chiudi conto". */
  const pagaPiattiScelti = (method: MetodoPagamento) => {
    const { paid, remaining } = applyItemSplit(cart, itemSelection);
    if (paid.length === 0) return;
    setDividiAperto(false);
    if (remaining.length === 0) {
      setItemSplitPaying(null);
      if (method === 'cash') apriContanti(discountedTotal);
      else apriCarta();
      return;
    }
    const amount = splitAmount(paid, ingredients, discountRatio);
    setItemSplitPaying({ paid, remaining, amount });
    if (method === 'cash') apriContanti(amount);
    else { setCardSplitParts(undefined); setCardOpen(true); }
  };

  /** Alla romana in contanti, una quota alla volta: prima se ne incassava una sola e il conto si chiudeva */
  const pagaQuoteContanti = (parts: number) => {
    setIncassatoQuote(0);
    setSplitResult(null);
    setDividiAperto(false);
    apriContanti(quotaRomana(discountedTotal, parts), parts);
  };

  /** Quota in contanti presa: se ne mancano altre prepara la prossima e dice quante, altrimenti `mancano` è 0. */
  const incassaQuota = (): { mancano: number; importo: number } => {
    if (quoteContanti > 1) {
      const incassato = roundCents(incassatoQuote + cashAmount);
      const mancano = quoteContanti - 1;
      setIncassatoQuote(incassato);
      setQuoteContanti(mancano);
      setCashAmount(quotaRomana(roundCents(discountedTotal - incassato), mancano));
      return { mancano, importo: cashAmount };
    }
    const importo = roundCents((quoteContanti === 1 ? incassatoQuote : 0) + cashAmount);
    setQuoteContanti(0);
    setCashOpen(false);
    return { mancano: 0, importo };
  };

  const annullaContanti = () => { setCashOpen(false); setItemSplitPaying(null); setQuoteContanti(0); };
  const annullaCarta = () => { setCardOpen(false); setCardSplitParts(undefined); setItemSplitPaying(null); };
  const cartaPagata = () => { setCardOpen(false); setCardSplitParts(undefined); setSplitResult(null); setDividiAperto(false); };
  const piattiPagati = () => { setItemSelection({}); setItemSplitPaying(null); };
  const azzeraDivisione = () => { setSplitType('NONE'); setSplitResult(null); };

  return {
    sceltaAperta, setSceltaAperta,
    dividiAperto, setDividiAperto, splitType, setSplitType, customSplitCount, setCustomSplitCount,
    splitResult, setSplitResult, itemSelection, setItemSelection, itemSplitPaying,
    cashOpen, cashAmount, quoteContanti, cardOpen, cardTotal, cardSplitParts,
    apriContanti, apriCarta, pagaPiattiScelti, pagaQuoteContanti, incassaQuota,
    annullaContanti, annullaCarta, cartaPagata, piattiPagati, azzeraDivisione,
  };
}

export type Pagamenti = ReturnType<typeof usePagamenti>;
