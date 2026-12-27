import { Search, WifiOff, X } from 'lucide-react';
import type { Portata } from '../../types/entities';
import { USCITE } from '../cameriere/stile';
import { Testata } from '../gestione/Pezzi';
import { btn } from '../sala/ui';

export type ElencoConti = 'tavolo' | 'oggi' | 'sospesi';

/** Sopra la griglia: quale conto si sta battendo, elenchi dei conti, ricerca e uscita. */
export default function TestataCassa({ tableId, tableName, tableClienti, pendingSyncCount, searchQuery, currentPortata, onIndietro, onStorico, onCerca, onUscita }: {
  tableId: string | null; tableName: string | null; tableClienti: number; pendingSyncCount: number; searchQuery: string; currentPortata: Portata;
  onIndietro: () => void; onStorico: (elenco: ElencoConti) => void; onCerca: (testo: string) => void; onUscita: (uscita: Portata) => void;
}) {
  return (
    <header className="shrink-0 mb-3 flex flex-col gap-3">
      {/* Quale conto si sta battendo: deve leggersi sempre, anche col riepilogo chiuso */}
      <Testata
        titolo={tableName || 'Banco'}
        sotto={<>
          {tableId ? (tableClienti > 0 ? `${tableClienti} ${tableClienti === 1 ? 'coperto' : 'coperti'}` : 'Tavolo') : tableName ? 'Conto con nome' : 'Vendita senza tavolo'}
          {pendingSyncCount > 0 && <span className="ml-2 inline-flex items-center gap-1 text-sky-300"><WifiOff size={14} /> {pendingSyncCount} da mandare</span>}
        </>}
        onIndietro={onIndietro}
      >
        {tableName && <button type="button" onClick={() => onStorico('tavolo')} className={`${btn} h-12 px-3.5 text-[15px]`}>Storico</button>}
        <button type="button" onClick={() => onStorico('oggi')} className={`${btn} h-12 px-3.5 text-[15px]`}>Oggi</button>
        <button type="button" onClick={() => onStorico('sospesi')} className={`${btn} h-12 px-3.5 text-[15px]`}>Sospesi</button>
      </Testata>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={20} />
          <input type="text" placeholder="Cerca prodotto..." aria-label="Cerca un prodotto" value={searchQuery} onChange={e => onCerca(e.target.value)} className="w-full h-12 pl-12 pr-12 rounded-2xl bg-surface border border-surface-light text-base text-white placeholder:text-gray-400 outline-none focus:border-gold" />
          {searchQuery && <button onClick={() => onCerca('')} aria-label="Cancella ricerca" className="absolute right-0 top-0 w-12 h-12 flex items-center justify-center text-gray-300"><X size={19} /></button>}
        </div>
        {/* Uscita: un tocco per scegliere dove vanno i piatti che aggiungi */}
        <div role="group" aria-label="Uscita" className="flex gap-1.5">
          {USCITE.map(u => (
            <button key={u.value} type="button" onClick={() => onUscita(u.value)} aria-pressed={currentPortata === u.value} className={`w-[52px] h-12 rounded-2xl text-lg font-bold active:scale-95 ${currentPortata === u.value ? u.on : u.off}`}>{u.value}ª</button>
          ))}
        </div>
      </div>
    </header>
  );
}
