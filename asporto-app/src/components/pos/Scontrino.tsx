import { AlertTriangle, Calculator, CheckCircle, ChefHat, Edit3, Minus, Pause, Plus, Printer, Save, ShoppingCart, Trash2 } from 'lucide-react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import type { PendingSummary } from '../../lib/orderPending';
import type { Sconto } from '../../lib/sconto';
import { calculateItemPrice } from '../../lib/priceUtils';

const RISTAMPE = ['tutto', 'cucina', 'sala'] as const;
export type Ristampa = (typeof RISTAMPE)[number];

/** In orizzontale tutto su una riga; in verticale (colonna stretta) il nome sta sopra ai comandi */
function RigaScontrino({ item, nuovi, prezzo, onModifica, onTogliUno, onAggiungi, onElimina }: {
  item: CustomizedItem; nuovi: number; prezzo: number;
  onModifica: (i: CustomizedItem) => void; onTogliUno: (uniqueId: string) => void; onAggiungi: (i: CustomizedItem) => void; onElimina: (uniqueId: string) => void;
}) {
  return (
    <div className={`bg-charcoal/50 border rounded-2xl p-2 border-l-4 flex flex-wrap landscape:flex-nowrap items-center gap-2 ${nuovi > 0 ? 'border-gold/50 border-l-gold' : 'border-surface-light border-l-surface-light'}`}>
      <button onClick={() => onModifica(item)} aria-label={`Modifica ${item.nome}`} className="basis-full landscape:basis-0 landscape:order-2 grow min-w-0 min-h-10 px-1 text-left active:opacity-70">
        <span className="block font-bold text-white text-[15px] leading-snug line-clamp-2">
          {item.nome}{'\u00A0'}<Edit3 size={12} className="inline text-gray-500" />
        </span>
        {(nuovi > 0 || item.addedIngredients.length > 0 || item.removedIngredients.length > 0 || item.notes) && (
          <span className="flex flex-wrap gap-1 mt-1 text-[12px] font-bold leading-tight">
            {nuovi > 0 && <span className="px-1.5 py-0.5 rounded-md bg-gold text-black">{nuovi === item.quantity ? 'nuovo' : `+${nuovi} nuovo`}</span>}
            {item.addedIngredients.map(a => <span key={a.nome} className="text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">+{a.nome}</span>)}
            {item.removedIngredients.map(r => <span key={r} className="text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">NO {r}</span>)}
            {item.notes && <span className="text-amber-400 italic w-full">{item.notes}</span>}
          </span>
        )}
      </button>
      <div className="landscape:order-1 flex items-center shrink-0 bg-surface rounded-xl border border-surface-light">
        <button onClick={() => onTogliUno(item.uniqueId)} aria-label={`Togli un ${item.nome}`} className="w-10 h-10 flex items-center justify-center text-gray-300 active:scale-90"><Minus size={18} /></button>
        <span className="w-6 text-center font-black text-white text-base tabular-nums">{item.quantity}</span>
        <button onClick={() => onAggiungi(item)} aria-label={`Aggiungi un ${item.nome}`} className="w-10 h-10 flex items-center justify-center text-gold active:scale-90"><Plus size={18} /></button>
      </div>
      <p className="order-3 ml-auto shrink-0 text-white font-black text-[15px] tabular-nums">€{prezzo.toFixed(2)}</p>
      <button onClick={() => onElimina(item.uniqueId)} aria-label={`Elimina ${item.nome}`} className="order-4 w-10 h-10 shrink-0 flex items-center justify-center text-gray-500 hover:text-red-500 active:scale-90">
        <Trash2 size={17} />
      </button>
    </div>
  );
}

/** Colonna di destra: righe del conto, totale, ristampe e pulsanti per inviare, sospendere e chiudere. */
export default function Scontrino({
  cart, ingredients, pending, total, discountedTotal, sconto, giaPagato, daIncassare, tableAllergie, isTable, orderSuccess, finishingOrder, printBusy,
  onRiepilogo, onSvuota, onModifica, onTogliUno, onAggiungi, onElimina, onSconto, onRistampa, onInvia, onSospendi, onChiudi,
}: {
  cart: CustomizedItem[]; ingredients: Ingredient[]; pending: PendingSummary; total: number; discountedTotal: number; sconto: Sconto;
  giaPagato: number; daIncassare: number; tableAllergie: string; isTable: boolean; orderSuccess: boolean; finishingOrder: boolean;
  printBusy: null | 'comanda' | 'ricevuta';
  onRiepilogo: () => void; onSvuota: () => void; onModifica: (i: CustomizedItem) => void; onTogliUno: (uniqueId: string) => void;
  onAggiungi: (i: CustomizedItem) => void; onElimina: (uniqueId: string) => void; onSconto: () => void; onRistampa: (cosa: Ristampa) => void;
  onInvia: () => void; onSospendi: () => void; onChiudi: () => void;
}) {
  return (
    <aside className="w-full max-w-[450px] shrink-0 sm:portrait:w-[290px] md:portrait:w-[320px] md:landscape:w-[400px] lg:landscape:w-[420px] bg-surface flex flex-col min-h-0 border-l border-surface-light shadow-2xl relative overflow-hidden">
      {/* Decor */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-gold/5 blur-3xl pointer-events-none" />

      <header className="p-3 lg:px-4 border-b border-surface-light flex justify-between items-center bg-surface-light/20 relative z-10">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="w-10 h-10 bg-charcoal rounded-xl portrait:hidden flex items-center justify-center text-gold border border-surface-light">
            <Calculator className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-black text-white">Scontrino</h2>
        </div>
        <button
          onClick={onRiepilogo}
          disabled={cart.length === 0}
          className="ml-auto mr-2 px-4 py-3 bg-charcoal border border-surface-light rounded-xl sm:rounded-2xl text-gray-200 font-bold text-sm hover:text-gold hover:border-gold/30 transition-all active:scale-95 disabled:opacity-30"
          title="Apri il riepilogo del conto"
        >
          Riepilogo
        </button>
        <button 
          onClick={onSvuota}
          className="w-11 h-11 shrink-0 flex items-center justify-center bg-charcoal border border-surface-light rounded-xl text-gray-400 hover:text-red-500 hover:border-red-500/20 transition-all active:scale-90"
          title="Svuota carrello"
          aria-label="Svuota carrello"
        >
          <Trash2 className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-3 custom-scrollbar relative z-10">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
            <ShoppingCart className="w-16 h-16 mb-4" />
            <p className="font-black uppercase tracking-widest text-[12px]">Aggiungi prodotti</p>
          </div>
        ) : (
          <div className="space-y-2">
            {cart.map(item => (
              <RigaScontrino
                key={item.uniqueId}
                item={item}
                nuovi={pending.newQtyById.get(item.uniqueId) || 0}
                prezzo={calculateItemPrice(item, ingredients)}
                onModifica={onModifica}
                onTogliUno={onTogliUno}
                onAggiungi={onAggiungi}
                onElimina={onElimina}
              />
            ))}
          </div>
        )}
      </div>

      {/* Total & Checkout */}
      <div className="p-3 sm:p-4 border-t border-surface-light bg-surface-light/10 relative z-10">

        {giaPagato > 0 && (
          <p className="mb-2 flex justify-between text-sm font-bold text-emerald-400"><span>Già pagato €{giaPagato.toFixed(2)}</span><span>Restano €{daIncassare.toFixed(2)}</span></p>
        )}
        {tableAllergie && (
          <p className="mb-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 text-sm font-bold flex items-center gap-2 break-words">
            <AlertTriangle size={16} className="shrink-0" /> <span className="min-w-0">Allergie: {tableAllergie}</span>
          </p>
        )}
        <div className="flex justify-between items-end mb-1">
          <span className="text-[12px] font-black text-gray-400 uppercase tracking-[.3em]">Totale</span>
          {sconto.tipo ? (
            <div className="flex flex-col items-end">
              <span className="text-sm font-black text-gray-500 line-through">€{total.toFixed(2)}</span>
              <span className="text-3xl sm:text-4xl font-black text-white italic tracking-tighter leading-none">€<span className="text-gold">{discountedTotal.toFixed(2)}</span></span>
            </div>
          ) : (
            <span className="text-3xl sm:text-4xl font-black text-white italic tracking-tighter leading-none">€<span className="text-gold">{total.toFixed(2)}</span></span>
          )}
        </div>
        <div className="flex justify-end mb-2 sm:mb-3">
          <button
            type="button"
            onClick={onSconto}
            disabled={cart.length === 0}
            className="min-h-9 text-[13px] font-bold text-gray-300 hover:text-gold disabled:opacity-30 disabled:pointer-events-none transition-all"
          >
            {sconto.tipo ? `Sconto: ${sconto.tipo === 'percentuale' ? sconto.valore + '%' : '€' + sconto.valore.toFixed(2)} · Modifica` : '+ Applica sconto'}
          </button>
        </div>

        {orderSuccess ? (
          <div className="w-full bg-emerald-500 text-black font-black text-base sm:text-lg py-3 sm:py-4 rounded-xl sm:rounded-2xl flex items-center justify-center gap-3 animate-in zoom-in">
            <CheckCircle className="w-4.5 h-4.5 sm:w-5 sm:h-5" /> OPERAZIONE COMPLETATA!
          </div>
        ) : (
            <div className="flex flex-col gap-1.5 sm:gap-2">
              {/* Ristampe: azioni secondarie, con conferma */}
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] font-bold text-gray-500 mr-1">Ristampa</span>
                {RISTAMPE.map(kind => (
                  <button
                    key={kind}
                    onClick={() => onRistampa(kind)}
                    disabled={cart.length === 0 || !!printBusy}
                    className="flex-1 bg-charcoal hover:bg-surface-light text-gray-300 font-bold text-xs py-2 rounded-xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-1 disabled:opacity-30"
                  >
                    <Printer className="w-3 h-3" /> {kind === 'tutto' ? (printBusy === 'comanda' ? '…' : 'Tutto') : kind === 'cucina' ? 'Cucina' : 'Sala'}
                  </button>
                ))}
              </div>
              {isTable ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={onInvia}
                    disabled={cart.length === 0 || finishingOrder || !pending.dirty}
                    className={`w-full font-black text-sm py-3 rounded-2xl border transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60 ${pending.dirty ? 'bg-amber-500/15 text-amber-200 border-amber-500/50 hover:bg-amber-500/25' : 'bg-surface-light text-gray-400 border-surface-light'}`}
                    title="Manda in cucina i piatti nuovi (stampa solo le aggiunte)"
                  >
                    {pending.count > 0
                      ? <>Invia · {pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'} <ChefHat size={16} /></>
                      : pending.dirty ? <>Salva modifiche <Save size={16} /></> : <>Tutto inviato <CheckCircle size={16} /></>}
                  </button>
                  <button
                    onClick={onSospendi}
                    disabled={cart.length === 0 || finishingOrder}
                    className="w-full bg-surface-light hover:bg-white/10 text-amber-500 font-black text-xs py-3 rounded-2xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                    title="Metti in sospeso e libera lo schermo"
                  >
                    Metti in Sospeso <Pause size={16} />
                  </button>
                </div>
                <button
                  onClick={onChiudi}
                  disabled={cart.length === 0 || finishingOrder}
                  className="w-full bg-gold hover:bg-gold-hover text-black font-black text-lg py-3 rounded-2xl shadow-lg shadow-gold/20 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale"
                >
                  {finishingOrder ? <>Attendi...</> : <>Chiudi Conto <CheckCircle size={20} /></>}
                </button>
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  onClick={onSospendi}
                  disabled={cart.length === 0 || finishingOrder}
                  className="w-full bg-surface-light hover:bg-white/10 text-amber-500 font-black text-xs py-3 rounded-2xl border border-surface-light transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  Metti in Sospeso <Pause size={16} />
                </button>
                <button
                  onClick={onChiudi}
                  disabled={cart.length === 0 || finishingOrder}
                  className="w-full bg-gold hover:bg-gold-hover text-black font-black text-base py-3 rounded-2xl shadow-lg shadow-gold/20 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale"
                >
                  {finishingOrder ? <>Attendi...</> : <>Chiudi Conto <CheckCircle size={20} /></>}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
