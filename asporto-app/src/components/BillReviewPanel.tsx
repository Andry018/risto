import type { CustomizedItem, Ingredient } from '../types/entities';
import { calculateItemPrice } from '../lib/priceUtils';
import type { PendingSummary } from '../lib/orderPending';
import { AlertTriangle, ChefHat, Percent, X } from 'lucide-react';
import { dettagliPiatto } from './cameriere/dettagli';
import { USCITE } from './cameriere/stile';
import { btnTesta, riquadro } from './gestione/stile';
import { btn, btnOro, euro } from './sala/ui';

interface Props {
  cart: CustomizedItem[];
  ingredients: Ingredient[];
  tableName: string | null;
  covers: number;
  allergie?: string;
  giaPagato?: number;
  total: number;
  discountedTotal: number;
  scontoTipo: 'percentuale' | 'fisso' | null;
  scontoValore: number;
  pending: PendingSummary;
  isTable: boolean;
  busy: boolean;
  printBusy: boolean;
  onClose: () => void;
  onDiscount: () => void;
  onPrintReceipt: () => void;
  onSend: () => void;
  onSendNoPrint: () => void;
  onSplit: () => void;
  onHold: () => void;
  onFreeTable: () => void;
  onCheckout: () => void;
}

/**
 * Riepilogo del conto (POS): lo scontrino a sinistra, le azioni a destra in ordine d'uso.
 * Si apre entrando in un tavolo che ha già una comanda, o dal pulsante "Riepilogo" dello scontrino.
 */
export default function BillReviewPanel({
  cart, ingredients, tableName, covers, allergie, giaPagato = 0, total, discountedTotal, scontoTipo, scontoValore, pending,
  isTable, busy, printBusy,
  onClose, onDiscount, onPrintReceipt, onSend, onSendNoPrint, onSplit, onHold, onFreeTable, onCheckout,
}: Props) {
  const toPay = Math.max(0, (scontoTipo ? discountedTotal : total) - giaPagato);
  const pieces = cart.filter(i => i.categoria !== 'Servizio').reduce((s, i) => s + i.quantity, 0);
  // persone rimaste sul conto: i coperti ancora da pagare (dopo un pagamento per piatto possono essere meno)
  const copertiSulConto = cart.filter(i => /coperto/i.test(i.nome)).reduce((s, i) => s + i.quantity, 0);
  const persone = copertiSulConto || covers;

  // righe raggruppate per uscita (senza uscita in fondo)
  const groups = new Map<string, CustomizedItem[]>();
  for (const item of cart) {
    const k = item.portata || '_';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === '_' ? 99 : Number(a)) - (b === '_' ? 99 : Number(b)));

  return (
    <div className="fixed inset-0 z-[100] bg-charcoal text-white animate-in fade-in duration-150">
      <div className="h-full p-3 sm:p-4 grid grid-rows-[minmax(0,1fr)_auto] md:landscape:grid-rows-1 md:landscape:grid-cols-[minmax(0,1fr)_340px] gap-3 sm:gap-4">
        <section className={`${riquadro} min-h-0 flex flex-col overflow-hidden`}>
          <header className="shrink-0 p-3 flex items-center gap-3">
            <button onClick={onClose} aria-label="Chiudi riepilogo" className={btnTesta}><X size={22} /></button>
            <div className="flex-1 min-w-0">
              <h2 className="text-2xl font-bold leading-tight truncate">{tableName || 'Banco'}</h2>
              <p className="text-[15px] font-medium text-gray-300">{covers > 0 && `${covers} ${covers === 1 ? 'coperto' : 'coperti'}, `}{pieces} {pieces === 1 ? 'piatto' : 'piatti'}</p>
            </div>
          </header>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 pb-3">
            {ordered.map(([k, items]) => {
              const uscita = USCITE.find(u => u.value === k);
              return (
                <div key={k} className="mb-4">
                  <h3 className={`mb-1 h-9 px-3.5 rounded-xl flex items-center justify-between text-[15px] font-bold ${uscita?.off ?? 'bg-surface-light text-gray-200'}`}>
                    <span>{uscita ? `${uscita.value}ª uscita` : 'Senza uscita'}</span>
                    <span className="tabular-nums">{euro(items.reduce((s, i) => s + calculateItemPrice(i, ingredients), 0))}</span>
                  </h3>
                  {items.map(item => {
                    const fresh = pending.newQtyById.get(item.uniqueId) || 0;
                    const dettagli = dettagliPiatto(item);
                    return (
                      <div key={item.uniqueId} className="py-2 flex items-start gap-3 text-[17px] border-b border-surface-light last:border-0">
                        <span className="w-7 shrink-0 text-right font-bold text-gold tabular-nums">{item.quantity}</span>
                        <span className="flex-1 min-w-0">
                          <span className="font-semibold break-words">{item.nome}</span>
                          {fresh > 0 && <span className="ml-2 px-2 py-0.5 rounded-lg bg-gold text-black text-sm font-bold whitespace-nowrap">{fresh === item.quantity ? 'da inviare' : `${fresh} da inviare`}</span>}
                          {dettagli && <span className="block text-[15px] font-medium text-amber-300 break-words">{dettagli}</span>}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">{euro(calculateItemPrice(item, ingredients))}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {cart.length === 0 && <p className="py-16 text-center text-gray-400">Nessun piatto sul conto</p>}
          </div>

          {allergie && <p className="shrink-0 px-4 py-3 bg-red-700 font-semibold flex items-center gap-2.5"><AlertTriangle size={20} className="shrink-0" /><span className="min-w-0 break-words">Allergie: {allergie}</span></p>}

          <footer className="shrink-0 px-4 py-3 border-t border-surface-light flex items-end justify-between gap-4">
            <div className="text-[15px] text-gray-300">
              {scontoTipo && <p>Prima dello sconto <span className="tabular-nums">{euro(total)}</span></p>}
              {giaPagato > 0 && <p className="text-emerald-300">Già pagati {euro(giaPagato)}</p>}
              {persone > 1 && toPay > 0 && <p>A testa <span className="font-semibold text-white tabular-nums">{euro(toPay / persone)}</span></p>}
              <button type="button" onClick={onDiscount} className={`${btn} mt-1.5 h-11 px-4 flex items-center gap-2`}><Percent size={17} /> {scontoTipo ? `Sconto ${scontoTipo === 'percentuale' ? `${String(scontoValore).replace('.', ',')}%` : euro(scontoValore)}` : 'Sconto'}</button>
            </div>
            <p className="text-right"><span className="block text-[15px] text-gray-300">{giaPagato > 0 ? 'Restano' : 'Totale'}</span><span className="text-5xl font-bold tabular-nums leading-none">{euro(toPay)}</span></p>
          </footer>
        </section>

        <aside className="min-h-0 overflow-y-auto hide-scrollbar flex flex-col gap-2.5">
          <button onClick={onCheckout} disabled={cart.length === 0 || busy} className={`${btnOro} shrink-0 h-[72px] text-xl`}>{busy ? 'Attendi…' : 'Chiudi conto'}</button>
          {isTable && pending.dirty && (
            <button onClick={onSend} disabled={busy} className="shrink-0 h-16 rounded-2xl bg-[#43330D] text-[#FCD34D] text-lg font-bold flex items-center justify-center gap-2.5 active:scale-[0.97] disabled:opacity-40">
              {pending.count > 0 ? <><ChefHat size={21} /> Invia {pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'}</> : 'Salva modifiche'}
            </button>
          )}
          {isTable && pending.count > 0 && <button onClick={onSendNoPrint} disabled={busy} className={`${btn} shrink-0 h-14 px-2`}>Metti sul conto senza stampare</button>}
          <div className="shrink-0 grid grid-cols-2 gap-2.5">
            <button onClick={onClose} className={`${btn} h-16 px-2 leading-tight`}>Aggiungi o modifica</button>
            {isTable && <button onClick={onSplit} disabled={cart.length === 0 || busy} className={`${btn} h-16 px-2`}>Dividi conto</button>}
            <button onClick={onPrintReceipt} disabled={cart.length === 0 || printBusy} className={`${btn} h-16 px-2`}>{printBusy ? 'Stampo…' : 'Stampa ricevuta'}</button>
            <button onClick={onHold} disabled={cart.length === 0 || busy} className={`${btn} h-16 px-2 leading-tight`}>Metti in sospeso</button>
          </div>
          {isTable && (
            <button onClick={onFreeTable} disabled={busy} className="shrink-0 mt-auto h-14 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-semibold active:scale-[0.97] disabled:opacity-40">Libera tavolo, cancella la comanda</button>
          )}
        </aside>
      </div>
    </div>
  );
}
