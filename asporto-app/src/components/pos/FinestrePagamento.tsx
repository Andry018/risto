import type { Ingredient, Pagamento } from '../../types/entities';
import { calculateItemPrice } from '../../lib/priceUtils';
import CardPaymentModal from '../CardPaymentModal';
import CashPaymentModal from '../CashPaymentModal';
import PaymentChoiceModal from '../PaymentChoiceModal';
import { useToast } from '../Toast';
import EsitoDivisione from './EsitoDivisione';
import FinestraDividi from './FinestraDividi';
import type { Conto } from './useConto';
import type { PagamentoPiatti, Pagamenti } from './usePagamenti';

/** Le finestre per incassare: divisione, scelta del metodo, contanti e carta. */
export default function FinestrePagamento({ conto, pagamenti: p, ingredients, tableName, finishingOrder, onChiudi, onPagaPiatti }: {
  conto: Conto; pagamenti: Pagamenti; ingredients: Ingredient[]; tableName: string | null; finishingOrder: boolean;
  onChiudi: (incassato: { importo: number; metodo: Pagamento['metodo'] }) => void; onPagaPiatti: (pay: PagamentoPiatti) => void;
}) {
  const { cart, total, discountedTotal, daIncassare, discountRatio, tableClienti } = conto;
  const { itemSplitPaying, splitResult } = p;
  const toast = useToast();

  const contantiPresi = () => {
    const { mancano, importo } = p.incassaQuota();
    if (mancano > 0) {
      toast.addToast({ type: 'success', title: `Quota pagata: €${importo.toFixed(2)}`, message: mancano === 1 ? 'Manca l\'ultima.' : `Ne mancano ${mancano}.`, duration: 3000 });
      return;
    }
    if (itemSplitPaying) onPagaPiatti(itemSplitPaying);
    else onChiudi({ importo, metodo: 'contanti' });
  };

  const cartaPagata = () => {
    p.cartaPagata();
    if (itemSplitPaying) onPagaPiatti(itemSplitPaying);
    else onChiudi({ importo: p.cardTotal, metodo: 'carta' });
  };

  return (
    <>
      {p.dividiAperto && (
        <FinestraDividi
          cart={cart}
          ingredients={ingredients}
          total={total}
          discountedTotal={discountedTotal}
          discountRatio={discountRatio}
          tableClienti={tableClienti}
          finishingOrder={finishingOrder}
          splitType={p.splitType}
          customSplitCount={p.customSplitCount}
          itemSelection={p.itemSelection}
          setSplitType={p.setSplitType}
          setCustomSplitCount={p.setCustomSplitCount}
          setItemSelection={p.setItemSelection}
          onProcedi={parts => p.setSplitResult({ parts, eachAmount: discountedTotal / parts })}
          onPagaPiatti={p.pagaPiattiScelti}
          onClose={() => p.setDividiAperto(false)}
        />
      )}
      {splitResult && (
        <EsitoDivisione
          parts={splitResult.parts}
          eachAmount={splitResult.eachAmount}
          discountedTotal={discountedTotal}
          finishingOrder={finishingOrder}
          onCarta={() => p.apriCarta(splitResult.parts)}
          onContanti={() => p.pagaQuoteContanti(splitResult.parts)}
          onIndietro={() => p.setSplitResult(null)}
        />
      )}
      <PaymentChoiceModal
        open={p.sceltaAperta}
        total={daIncassare}
        onClose={() => p.setSceltaAperta(false)}
        onCash={() => { p.setSceltaAperta(false); p.apriContanti(daIncassare); }}
        onCard={() => { p.setSceltaAperta(false); p.apriCarta(); }}
      />
      {/* La chiave cambia a ogni quota: il "ricevuto" riparte da zero */}
      <CashPaymentModal
        key={p.quoteContanti}
        open={p.cashOpen}
        total={p.cashAmount}
        loading={finishingOrder}
        onClose={p.annullaContanti}
        onConfirm={contantiPresi}
      />
      <CardPaymentModal
        open={p.cardOpen}
        totalAmount={itemSplitPaying ? itemSplitPaying.amount : p.cardTotal}
        splitParts={p.cardSplitParts}
        label={tableName || 'POS'}
        fiscalItems={(itemSplitPaying ? itemSplitPaying.paid : cart).map(item => ({
          nome:     item.nome,
          prezzo:   calculateItemPrice(item, ingredients),
          quantita: item.quantity,
          iva:      '10',
        }))}
        onClose={p.annullaCarta}
        onAllPaid={cartaPagata}
      />
    </>
  );
}
