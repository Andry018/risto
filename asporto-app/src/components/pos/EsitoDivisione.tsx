import { Calculator, CreditCard } from 'lucide-react';

/** Quanto viene a testa: si paga con carta (una quota alla volta sul terminale) o in contanti. */
export default function EsitoDivisione({ parts, eachAmount, discountedTotal, finishingOrder, onCarta, onContanti, onIndietro }: {
  parts: number; eachAmount: number; discountedTotal: number; finishingOrder: boolean; onCarta: () => void; onContanti: () => void; onIndietro: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-surface border border-surface-light w-full max-w-md rounded-[40px] shadow-2xl overflow-hidden p-10 text-center">
        <div className="w-16 h-16 rounded-full bg-gold/20 flex items-center justify-center mx-auto mb-6">
          <Calculator size={32} className="text-gold" />
        </div>
        <h2 className="text-3xl font-black italic uppercase text-white tracking-tighter mb-2">Conto Diviso</h2>
        <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mb-8">
          {parts} quote da €{discountedTotal.toFixed(2)}
        </p>

        <div className="bg-charcoal border border-surface-light rounded-3xl p-6 mb-8">
          <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mb-2">Importo per quota</p>
          <p className="text-5xl font-black italic text-gold">€{eachAmount.toFixed(2)}</p>
          <p className="text-xs text-gray-500 mt-2">× {parts} persone</p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            onClick={onCarta}
            disabled={finishingOrder}
            className="w-full bg-sky-500 hover:bg-sky-400 text-white font-black py-5 rounded-3xl text-base shadow-xl shadow-sky-500/20 active:scale-95 transition-all disabled:opacity-30 flex items-center justify-center gap-2 uppercase tracking-widest"
          >
            <CreditCard size={18} /> PAGA CON CARTA
          </button>
          <div className="flex gap-3">
            <button
              onClick={onIndietro}
              className="flex-1 bg-charcoal border border-surface-light text-gray-300 font-black py-4 rounded-2xl text-sm uppercase tracking-widest hover:bg-surface-light active:scale-95 transition-all"
            >
              INDIETRO
            </button>
            <button
              onClick={onContanti}
              disabled={finishingOrder}
              className="flex-[2] bg-gold hover:bg-gold-hover text-black font-black py-4 rounded-2xl text-sm shadow-xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30 uppercase tracking-widest"
            >
              CONTANTE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
