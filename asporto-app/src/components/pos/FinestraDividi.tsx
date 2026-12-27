import type { Dispatch, SetStateAction } from 'react';
import { CheckCircle, CreditCard, Minus, Plus, Receipt, Users, X } from 'lucide-react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import { calculateItemPrice } from '../../lib/priceUtils';
import { applyItemSplit, splitAmount, type ItemSelection } from '../../lib/splitByItems';

export type TipoDivisione = 'NONE' | 'EQUAL' | 'GUESTS' | 'CUSTOM' | 'ITEMS';
export type MetodoPagamento = 'cash' | 'card';

/** Scelta dei piatti che paga una persona. */
function PerPiatto({ cart, ingredients, discountRatio, selezione, busy, onSelezione, onPaga }: {
  cart: CustomizedItem[]; ingredients: Ingredient[]; discountRatio: number; selezione: ItemSelection; busy: boolean;
  onSelezione: Dispatch<SetStateAction<ItemSelection>>; onPaga: (metodo: MetodoPagamento) => void;
}) {
  const { paid } = applyItemSplit(cart, selezione);
  const amount = splitAmount(paid, ingredients, discountRatio);
  const tutti = paid.reduce((n, i) => n + i.quantity, 0) === cart.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="mb-6">
      <div className="max-h-[40vh] overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
        {cart.map(item => {
          const sel = selezione[item.uniqueId] || 0;
          const unit = calculateItemPrice({ ...item, quantity: 1 }, ingredients);
          const setSel = (n: number) => onSelezione(prev => ({ ...prev, [item.uniqueId]: Math.max(0, Math.min(item.quantity, n)) }));
          return (
            <div key={item.uniqueId} className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${sel > 0 ? 'border-gold/60 bg-gold/5' : 'border-surface-light bg-charcoal'}`}>
              <button onClick={() => setSel(sel > 0 ? 0 : item.quantity)} className="flex-1 min-w-0 text-left">
                <p className="font-bold text-white truncate">{item.nome}</p>
                <p className="text-xs text-gray-400">€{unit.toFixed(2)} cad. · al tavolo {item.quantity}</p>
              </button>
              {item.quantity > 1 ? (
                <div className="flex items-center bg-surface rounded-xl border border-surface-light shrink-0">
                  <button onClick={() => setSel(sel - 1)} className="w-9 h-9 flex items-center justify-center text-gray-300"><Minus size={16} /></button>
                  <span className="w-10 text-center font-black text-white tabular-nums">{sel}/{item.quantity}</span>
                  <button onClick={() => setSel(sel + 1)} className="w-9 h-9 flex items-center justify-center text-gray-300"><Plus size={16} /></button>
                </div>
              ) : (
                <span className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 ${sel > 0 ? 'bg-gold border-gold text-black' : 'border-surface-light'}`}>{sel > 0 && <CheckCircle size={16} />}</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between mt-4 mb-3">
        <span className="text-sm text-gray-400">{paid.length === 0 ? 'Tocca i piatti di chi paga' : tutti ? 'Tutto il conto' : 'Da pagare ora'}</span>
        <span className="text-3xl font-black text-gold tabular-nums">€{amount.toFixed(2)}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => onPaga('cash')} disabled={paid.length === 0 || busy} className="py-4 rounded-2xl bg-gold text-black font-black active:scale-95 disabled:opacity-30">Contanti</button>
        <button onClick={() => onPaga('card')} disabled={paid.length === 0 || busy} className="py-4 rounded-2xl bg-sky-500 text-white font-black flex items-center justify-center gap-2 active:scale-95 disabled:opacity-30"><CreditCard size={18} /> Carta</button>
      </div>
    </div>
  );
}

/** Come dividere il conto: in due, per coperti, per numero o per piatto. */
export default function FinestraDividi({
  cart, ingredients, total, discountedTotal, discountRatio, tableClienti, finishingOrder, splitType, customSplitCount, itemSelection,
  setSplitType, setCustomSplitCount, setItemSelection, onProcedi, onPagaPiatti, onClose,
}: {
  cart: CustomizedItem[]; ingredients: Ingredient[]; total: number; discountedTotal: number; discountRatio: number; tableClienti: number; finishingOrder: boolean;
  splitType: TipoDivisione; customSplitCount: number; itemSelection: ItemSelection;
  setSplitType: (t: TipoDivisione) => void; setCustomSplitCount: (n: number) => void; setItemSelection: Dispatch<SetStateAction<ItemSelection>>;
  onProcedi: (quote: number) => void; onPagaPiatti: (metodo: MetodoPagamento) => void; onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[110] flex justify-center p-4 overflow-y-auto bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-surface border border-surface-light w-full max-w-xl my-auto rounded-[40px] shadow-2xl p-6 md:p-10">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h2 className="text-4xl font-black italic uppercase text-white tracking-tighter">Divisione <span className="text-gold">Conto</span></h2>
            <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mt-1">Seleziona come dividere il totale di €{total.toFixed(2)}</p>
          </div>
          <button onClick={onClose} className="p-4 bg-charcoal rounded-2xl text-gray-500 hover:text-white border border-surface-light"><X size={24} /></button>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-10">
          <button 
            onClick={() => setSplitType('EQUAL')}
            className={`p-6 rounded-3xl border-2 flex flex-col items-center gap-4 transition-all ${splitType === 'EQUAL' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
          >
            <div className="w-12 h-12 rounded-2xl bg-surface flex items-center justify-center text-xl font-black italic">1/2</div>
            <div className="text-center">
              <div className="text-xs font-black uppercase tracking-widest">In due</div>
              <div className="text-[12px] opacity-60 mt-1">€{(discountedTotal / 2).toFixed(2)} a testa</div>
            </div>
          </button>

          <button 
            onClick={() => setSplitType('GUESTS')}
            className={`p-6 rounded-3xl border-2 flex flex-col items-center gap-4 transition-all ${splitType === 'GUESTS' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
          >
            <Users size={32} />
            <div className="text-center">
              <div className="text-xs font-black uppercase tracking-widest">Per Coperti</div>
              <div className="text-[12px] opacity-60 mt-1">Diviso {tableClienti || 1} persone</div>
            </div>
          </button>

          <div className={`col-span-2 p-6 rounded-3xl border-2 flex items-center justify-between transition-all ${splitType === 'CUSTOM' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}>
            <div className="flex items-center gap-4">
              <button onClick={() => setSplitType('CUSTOM')} className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black ${splitType === 'CUSTOM' ? 'bg-gold text-black' : 'bg-surface'}`}>N</button>
              <div>
                <div className="text-xs font-black uppercase tracking-widest">Dividi per numero...</div>
                {splitType === 'CUSTOM' && <div className="text-[12px] opacity-60 mt-1">€{(discountedTotal / customSplitCount).toFixed(2)} a testa</div>}
              </div>
            </div>
            {splitType === 'CUSTOM' && (
              <div className="flex items-center gap-4 bg-charcoal p-2 rounded-2xl border border-surface-light">
                <button onClick={() => setCustomSplitCount(Math.max(1, customSplitCount - 1))} className="p-2 text-gold"><Minus size={16} /></button>
                <span className="text-xl font-black italic text-white w-8 text-center">{customSplitCount}</span>
                <button onClick={() => setCustomSplitCount(customSplitCount + 1)} className="p-2 text-gold"><Plus size={16} /></button>
              </div>
            )}
          </div>
        </div>

        {/* Per piatto: ognuno paga il suo, il resto rimane sul tavolo */}
        <button
          onClick={() => { setSplitType('ITEMS'); setItemSelection({}); }}
          className={`w-full -mt-6 mb-6 p-5 rounded-3xl border-2 flex items-center gap-4 text-left transition-all ${splitType === 'ITEMS' ? 'bg-gold/10 border-gold text-gold shadow-xl' : 'bg-charcoal border-surface-light text-gray-500'}`}
        >
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${splitType === 'ITEMS' ? 'bg-gold text-black' : 'bg-surface'}`}><Receipt size={22} /></div>
          <div>
            <div className="text-xs font-black uppercase tracking-widest">Per piatto</div>
            <div className="text-[12px] opacity-70 mt-1">Ognuno paga quello che ha preso, il resto rimane sul tavolo</div>
          </div>
        </button>

        {splitType === 'ITEMS' && (
          <PerPiatto cart={cart} ingredients={ingredients} discountRatio={discountRatio} selezione={itemSelection} busy={finishingOrder} onSelezione={setItemSelection} onPaga={onPagaPiatti} />
        )}

        {splitType !== 'ITEMS' && <button 
          onClick={() => onProcedi(splitType === 'EQUAL' ? 2 : splitType === 'GUESTS' ? (tableClienti || 1) : customSplitCount)}
          disabled={splitType === 'NONE' || finishingOrder}
          className="w-full bg-gold hover:bg-gold-hover text-black font-black py-6 rounded-3xl text-xl shadow-2xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30"
        >
          PROCEDI AL PAGAMENTO DIVISO
        </button>}
      </div>
    </div>
  );
}
