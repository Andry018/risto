import { Plus, ShoppingBag } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';

export default function ArriviTelefono({ prenotazioni, tavoli, onAsporto, onNuova, onModifica, onArrivato }: {
  prenotazioni: Reservation[]; tavoli: Tavolo[]; onAsporto?: () => void; onNuova: () => void; onModifica: (r: Reservation) => void; onArrivato: (r: Reservation) => void;
}) {
  const attesi = prenotazioni.filter(r => r.status === 'CONFERMATA');
  const persone = attesi.reduce((s, r) => s + (r.persone || 0), 0);
  return (
    <>
      <header className="shrink-0 px-4 pt-4 pb-3.5 flex items-center gap-3">
        <h1 className="flex-1 text-[26px] font-bold leading-tight">Arrivi<span className="block text-[15px] font-medium text-sky-300">{attesi.length ? `${attesi.length} in attesa, ${persone} ${persone === 1 ? 'persona' : 'persone'}` : 'Oggi, nessuno in attesa'}</span></h1>
        <button onClick={onNuova} aria-label="Nuova prenotazione" className="h-12 px-4 rounded-2xl bg-gold text-black text-[17px] font-bold flex items-center gap-1.5 active:scale-95"><Plus size={20} strokeWidth={2.8} />Nuova</button>
      </header>
      <main data-scorre className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 flex flex-col gap-2.5">
        {onAsporto && <button onClick={onAsporto} className="shrink-0 h-14 rounded-2xl bg-[#42260F] text-[#FDBA74] text-[17px] font-bold flex items-center justify-center gap-2.5 active:scale-[0.98]"><ShoppingBag size={21} />Nuovo asporto</button>}
        {prenotazioni.map(r => {
          const arrivato = r.status === 'ARRIVATA';
          const tavolo = tavoli.find(t => t.id === r.tavolo_id);
          return (
            <div key={r.id} className={`shrink-0 min-h-[88px] rounded-[22px] flex items-center ${arrivato ? 'bg-[#123B2E]' : 'bg-[#10293A]'}`}>
              <button onClick={() => onModifica(r)} aria-label={`Modifica ${r.nome}`} className="flex-1 min-w-0 self-stretch p-2.5 flex items-center gap-3 text-left active:opacity-80">
                <span className={`w-[72px] h-[68px] shrink-0 rounded-2xl flex items-center justify-center text-[22px] font-bold text-[#0B1A24] tabular-nums ${arrivato ? 'bg-emerald-400' : 'bg-sky-400'}`}>{(r.ora || '').slice(0, 5)}</span>
                <span className="min-w-0">
                  <span className="block text-[19px] font-bold leading-tight break-words">{r.nome}</span>
                  <span className="block text-[15px] font-medium text-gray-200">{r.persone} {r.persone === 1 ? 'persona' : 'persone'}, {tavolo ? tavolo.nome : 'senza tavolo'}{arrivato ? ', arrivati' : ''}</span>
                  {r.note && <span className="block text-[15px] font-medium text-amber-300 break-words">{r.note}</span>}
                </span>
              </button>
              {!arrivato && <button onClick={() => onArrivato(r)} aria-label={`${r.nome} arrivato`} className="h-[52px] mr-2.5 px-3.5 rounded-2xl bg-emerald-400 text-[#06281B] text-base font-bold active:scale-95">Arrivato</button>}
            </div>
          );
        })}
        {prenotazioni.length === 0 && <p className="py-16 text-center text-gray-300">Nessuna prenotazione per oggi.</p>}
      </main>
    </>
  );
}
