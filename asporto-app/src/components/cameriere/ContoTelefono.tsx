import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, MoreVertical, Plus, Receipt, Send } from 'lucide-react';
import type { CustomizedItem, Ingredient, Tavolo } from '../../types/entities';
import { calculateItemPrice } from '../../lib/priceUtils';
import type { PendingSummary } from '../../lib/orderPending';
import { btn, btnOro, euro } from '../sala/ui';
import { btnIcona, USCITE } from './stile';
import { dettagliPiatto } from './dettagli';

export default function ContoTelefono({ tavolo, sotto, cart, ingredients, pending, totale, note, busy, stampa, onIndietro, onAllergie, onPiatto, onCoperti, onPreConto, onAzioni, onAggiungi, onInvia, onSenzaStampa, stato }: {
  tavolo: Tavolo; sotto: string; cart: CustomizedItem[]; ingredients: Ingredient[]; pending: PendingSummary; totale: number;
  /** sconto e parti già pagate in cassa */
  note: string[]; busy: boolean; stampa: boolean; stato: ReactNode;
  onIndietro: () => void; onAllergie: () => void; onPiatto: (i: CustomizedItem) => void; onCoperti: () => void;
  onPreConto: () => void; onAzioni: () => void; onAggiungi: () => void; onInvia: () => void; onSenzaStampa: () => void;
}) {
  const gruppi = [...USCITE.map(u => ({ nome: `${u.value}ª uscita`, stile: u.off, righe: cart.filter(i => i.portata === u.value) })),
    { nome: 'Coperti e altro', stile: 'bg-surface-light text-gray-200', righe: cart.filter(i => !USCITE.some(u => u.value === i.portata)) }].filter(g => g.righe.length > 0);
  return (
    <>
      <header className="shrink-0 px-4 py-3 flex items-center gap-3 bg-surface border-b border-surface-light">
        <button onClick={onIndietro} aria-label="Torna ai tavoli" className={btnIcona}><ChevronLeft size={24} /></button>
        <h1 className="min-w-0 text-2xl font-bold leading-tight"><span className="block truncate">{tavolo.nome}</span><span className="flex items-center gap-2 text-[15px] font-normal text-gray-300">{sotto}{stato}</span></h1>
        <span className="ml-auto shrink-0 px-3 py-2 rounded-2xl bg-[#2A2113] text-amber-400 text-[22px] font-bold tabular-nums">{euro(totale)}</span>
      </header>
      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 flex flex-col gap-3">
        <button onClick={onAllergie} className={`shrink-0 min-h-[50px] px-3.5 py-2 rounded-2xl flex items-center gap-2.5 text-left text-[17px] font-bold ${tavolo.allergie ? 'bg-red-900 text-white' : 'bg-surface border border-surface-light text-gray-300'}`}>
          <AlertTriangle size={21} className="shrink-0" /><span className="min-w-0 break-words">{tavolo.allergie ? `Allergie: ${tavolo.allergie}` : 'Aggiungi allergie o avviso'}</span>
        </button>
        {note.map(n => <p key={n} className="shrink-0 px-3.5 py-3 rounded-2xl bg-[#123B2E] text-emerald-300 font-semibold">{n}</p>)}
        {gruppi.map(g => (
          <section key={g.nome} className="shrink-0 rounded-[20px] bg-surface overflow-hidden">
            <div className={`min-h-11 px-3.5 flex items-center justify-between font-bold ${g.stile}`}><h2 className="text-lg">{g.nome}</h2><span className="tabular-nums">{euro(g.righe.reduce((s, i) => s + calculateItemPrice(i, ingredients), 0))}</span></div>
            {g.righe.map(i => {
              const nuovi = pending.newQtyById.get(i.uniqueId) || 0;
              const dettagli = dettagliPiatto(i);
              return (
                <button key={i.uniqueId} onClick={() => (i.nome === 'COPERTO' ? onCoperti() : onPiatto(i))} aria-label={`Modifica ${i.nome}`}
                  className={`w-full min-h-[54px] px-3.5 py-2 flex items-center gap-3 text-left border-t border-surface-light active:bg-white/5 ${nuovi ? 'bg-[#33280F]' : ''}`}>
                  <span className={`min-w-8 h-8 px-1 shrink-0 rounded-[10px] flex items-center justify-center text-[17px] font-bold tabular-nums ${g.stile}`}>{i.quantity}</span>
                  <span className="flex-1 min-w-0 text-[17px] font-medium leading-snug break-words">{i.nome}
                    {dettagli && <span className="block text-[15px] text-amber-400">{dettagli}</span>}
                    {nuovi > 0 && i.categoria !== 'Servizio' && <span className="block text-sm font-bold text-amber-300">{nuovi === i.quantity ? 'da inviare' : `${nuovi} da inviare`}</span>}
                  </span>
                  <span className="text-base text-gray-300 tabular-nums">{euro(calculateItemPrice(i, ingredients))}</span>
                </button>
              );
            })}
          </section>
        ))}
        {cart.length === 0 && <p className="py-12 text-center text-gray-300">Ancora niente sul conto.</p>}
      </main>
      <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-2.5 bg-surface border-t border-surface-light">
        <div className="grid grid-cols-2 gap-2.5">
          <button onClick={onPreConto} disabled={cart.length === 0 || stampa} className={`${btn} h-[52px] text-[17px] flex items-center justify-center gap-2`}><Receipt size={20} />{stampa ? 'Stampo…' : 'Pre-conto'}</button>
          <button onClick={onAzioni} className={`${btn} h-[52px] text-[17px] flex items-center justify-center gap-1.5`}><MoreVertical size={20} />Azioni tavolo</button>
        </div>
        {pending.count > 0 && <button onClick={onSenzaStampa} disabled={busy} className={`${btn} h-[52px] text-[17px]`}>Metti sul conto senza stampare</button>}
        {pending.dirty ? (
          <div className="flex gap-2.5">
            <button onClick={onAggiungi} aria-label="Aggiungi piatti" className={`${btn} w-16 h-16 shrink-0 flex items-center justify-center`}><Plus size={26} strokeWidth={2.6} /></button>
            <button onClick={onInvia} disabled={busy} className={`${btnOro} flex-1 h-16 px-5 text-xl flex items-center justify-between gap-2`}>
              <span className="flex items-center gap-2.5"><Send size={22} />{busy ? 'Invio…' : pending.count > 0 ? 'Invia' : 'Salva modifiche'}</span>
              {pending.count > 0 && <span className="text-[17px] font-semibold tabular-nums">{pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'}, {euro(pending.amount)}</span>}
            </button>
          </div>
        ) : <button onClick={onAggiungi} className={`${btnOro} h-16 text-xl flex items-center justify-center gap-2.5`}><Plus size={24} strokeWidth={2.8} />Aggiungi piatti</button>}
      </div>
    </>
  );
}
