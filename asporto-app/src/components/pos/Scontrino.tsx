import { AlertTriangle, CheckCircle, ChefHat, Minus, Plus, ReceiptText, Trash2 } from 'lucide-react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import type { PendingSummary } from '../../lib/orderPending';
import type { Sconto } from '../../lib/sconto';
import { calculateItemPrice } from '../../lib/priceUtils';
import { dettagliPiatto } from '../cameriere/dettagli';
import { Vuoto } from '../gestione/Pezzi';
import { btnTesta } from '../gestione/stile';
import { btn, btnOro, euro } from '../sala/ui';

const RISTAMPE = ['tutto', 'cucina', 'sala'] as const;
export type Ristampa = (typeof RISTAMPE)[number];

/** In orizzontale tutto su una riga; in verticale (colonna stretta) il nome sta sopra ai comandi */
function RigaScontrino({ item, nuovi, prezzo, onModifica, onTogliUno, onAggiungi, onElimina }: {
  item: CustomizedItem; nuovi: number; prezzo: number;
  onModifica: (i: CustomizedItem) => void; onTogliUno: (uniqueId: string) => void; onAggiungi: (i: CustomizedItem) => void; onElimina: (uniqueId: string) => void;
}) {
  const dettagli = dettagliPiatto(item);
  return (
    <li className="py-2 flex flex-wrap landscape:flex-nowrap items-center gap-x-1.5 gap-y-1">
      <button onClick={() => onModifica(item)} aria-label={`Modifica ${item.nome}`} className="basis-full landscape:basis-0 landscape:order-2 grow min-w-0 min-h-11 px-1 text-left active:opacity-60">
        <span className="block text-base font-semibold leading-tight break-words">{item.nome}</span>
        {dettagli && <span className="block text-[15px] font-medium leading-tight text-amber-300 break-words">{dettagli}</span>}
        {nuovi > 0 && <span className="inline-block mt-0.5 px-1.5 rounded-md bg-gold text-black text-sm font-bold">{nuovi === item.quantity ? 'nuovo' : `${nuovi} ${nuovi === 1 ? 'nuovo' : 'nuovi'}`}</span>}
      </button>
      <div className="landscape:order-1 flex items-center shrink-0 rounded-2xl bg-surface-light">
        <button onClick={() => onTogliUno(item.uniqueId)} aria-label={`Togli un ${item.nome}`} className="w-10 h-11 flex items-center justify-center active:scale-90"><Minus size={18} /></button>
        <span className="w-6 text-center text-[17px] font-bold tabular-nums">{item.quantity}</span>
        <button onClick={() => onAggiungi(item)} aria-label={`Aggiungi un ${item.nome}`} className="w-10 h-11 flex items-center justify-center text-gold active:scale-90"><Plus size={18} strokeWidth={2.8} /></button>
      </div>
      <p className="order-3 ml-auto shrink-0 text-base font-bold tabular-nums">{euro(prezzo)}</p>
      <button onClick={() => onElimina(item.uniqueId)} aria-label={`Elimina ${item.nome}`} className="order-4 w-10 h-11 shrink-0 flex items-center justify-center text-gray-400 active:scale-90"><Trash2 size={18} /></button>
    </li>
  );
}

/** Colonna di destra: righe del conto, totale, ristampe e pulsanti per inviare, sospendere e chiudere. */
export default function Scontrino({
  cart, ingredients, pending, total, discountedTotal, sconto, giaPagato, daIncassare, tableAllergie, isTable, contoAperto, orderSuccess, finishingOrder, printBusy,
  onRiepilogo, onSvuota, onModifica, onTogliUno, onAggiungi, onElimina, onSconto, onRistampa, onInvia, onSenzaStampa, onSospendi, onChiudi,
}: {
  cart: CustomizedItem[]; ingredients: Ingredient[]; pending: PendingSummary; total: number; discountedTotal: number; sconto: Sconto;
  giaPagato: number; daIncassare: number; tableAllergie: string; isTable: boolean; contoAperto: boolean; orderSuccess: boolean; finishingOrder: boolean;
  printBusy: null | 'comanda' | 'ricevuta';
  onRiepilogo: () => void; onSvuota: () => void; onModifica: (i: CustomizedItem) => void; onTogliUno: (uniqueId: string) => void;
  onAggiungi: (i: CustomizedItem) => void; onElimina: (uniqueId: string) => void; onSconto: () => void; onRistampa: (cosa: Ristampa) => void;
  onInvia: () => void; onSenzaStampa: () => void; onSospendi: () => void; onChiudi: () => void;
}) {
  const vuoto = cart.length === 0;
  return (
    <aside className="w-full max-w-[450px] shrink-0 sm:portrait:w-[290px] md:portrait:w-[320px] md:landscape:w-[400px] lg:landscape:w-[420px] bg-surface flex flex-col min-h-0">
      <header className="shrink-0 p-3 flex items-center gap-2">
        <h2 className="flex-1 pl-1 text-xl font-bold">Conto</h2>
        <button onClick={onRiepilogo} disabled={vuoto} className={`${btn} h-12 px-4`}>Riepilogo</button>
        <button onClick={onSvuota} aria-label="Svuota carrello" className={btnTesta}><Trash2 size={19} /></button>
      </header>

      <ul className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 divide-y divide-surface-light">
        {vuoto && <li><Vuoto icona={<ReceiptText size={36} />} titolo="Conto vuoto" testo="Tocca un piatto per aggiungerlo." /></li>}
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
      </ul>

      <div className="shrink-0 p-3 border-t border-surface-light flex flex-col gap-2.5">
        {tableAllergie && <p className="px-3.5 py-2 rounded-2xl bg-red-700 text-base font-semibold flex items-center gap-2.5"><AlertTriangle size={19} className="shrink-0" /><span className="min-w-0 break-words">Allergie: {tableAllergie}</span></p>}
        <div className="flex items-end justify-between gap-3">
          <button type="button" onClick={onSconto} disabled={vuoto} className={`${btn} h-11 px-3.5 text-[15px]`}>
            {sconto.tipo ? `Sconto ${sconto.tipo === 'percentuale' ? `${String(sconto.valore).replace('.', ',')}%` : euro(sconto.valore)}` : 'Sconto'}
          </button>
          <p className="text-right tabular-nums">
            {sconto.tipo && <span className="block text-[15px] text-gray-400 line-through">{euro(total)}</span>}
            {giaPagato > 0 && <span className="block text-[15px] font-medium text-emerald-300">Già pagati {euro(giaPagato)}, restano</span>}
            <span className="block text-4xl font-bold leading-none">{euro(giaPagato > 0 ? daIncassare : sconto.tipo ? discountedTotal : total)}</span>
          </p>
        </div>

        {orderSuccess ? (
          <p role="status" className="h-16 rounded-2xl bg-emerald-400 text-[#06281B] text-xl font-bold flex items-center justify-center gap-2.5"><CheckCircle size={24} /> Fatto</p>
        ) : <>
          {/* Ristampe: azioni secondarie, con conferma */}
          <div className="flex items-center gap-1.5">
            <span className="pl-1 pr-1 text-[15px] text-gray-300">Ristampa</span>
            {RISTAMPE.map(kind => (
              <button key={kind} onClick={() => onRistampa(kind)} disabled={vuoto || !!printBusy} className={`${btn} flex-1 h-11 text-[15px]`}>{kind === 'tutto' ? (printBusy === 'comanda' ? '…' : 'Tutto') : kind === 'cucina' ? 'Cucina' : 'Sala'}</button>
            ))}
          </div>
          {isTable && pending.count > 0 && <button onClick={onSenzaStampa} disabled={finishingOrder} className={`${btn} h-12 px-2 text-base leading-tight`}>Metti sul conto senza stampare</button>}
          <div className="grid grid-cols-2 gap-2">
            {isTable && (
              <button onClick={onInvia} disabled={(vuoto && !contoAperto) || finishingOrder || !pending.dirty} className={`h-14 px-2 rounded-2xl text-base font-bold leading-tight flex items-center justify-center gap-2 active:scale-[0.97] disabled:opacity-60 ${pending.dirty ? 'bg-[#43330D] text-[#FCD34D]' : 'bg-surface-light text-gray-300'}`}>
                {pending.count > 0 ? <><ChefHat size={19} /> Invia {pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'}</> : pending.dirty ? 'Salva modifiche' : 'Tutto inviato'}
              </button>
            )}
            <button onClick={onSospendi} disabled={vuoto || finishingOrder} className={`${btn} h-14 px-2 leading-tight ${isTable ? '' : 'col-span-2'}`}>Metti in sospeso</button>
          </div>
          <button onClick={onChiudi} disabled={vuoto || finishingOrder} className={`${btnOro} h-16 text-xl`}>{finishingOrder ? 'Attendi…' : 'Chiudi conto'}</button>
        </>}
      </div>
    </aside>
  );
}
