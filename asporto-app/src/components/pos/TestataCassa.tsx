import { LayoutDashboard, Pause, Receipt, Search, WifiOff, X } from 'lucide-react';
import type { Portata } from '../../types/entities';
import { USCITE_CASSA } from './uscite';

export type ElencoConti = 'tavolo' | 'oggi' | 'sospesi';

/** Sopra la griglia: quale conto si sta battendo, elenchi dei conti, ricerca e uscita. */
export default function TestataCassa({ tableId, tableName, tableClienti, pendingSyncCount, searchQuery, currentPortata, onIndietro, onStorico, onCerca, onUscita }: {
  tableId: string | null; tableName: string | null; tableClienti: number; pendingSyncCount: number; searchQuery: string; currentPortata: Portata;
  onIndietro: () => void; onStorico: (elenco: ElencoConti) => void; onCerca: (testo: string) => void; onUscita: (uscita: Portata) => void;
}) {
  return (
    <header className="mb-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <button
          onClick={onIndietro}
          aria-label="Torna indietro"
          className="w-12 h-12 shrink-0 flex items-center justify-center bg-surface border border-surface-light rounded-2xl text-gray-400 hover:text-white active:scale-95"
        >
          <LayoutDashboard className="w-6 h-6" />
        </button>
        {/* Quale conto si sta battendo: deve leggersi sempre, anche col riepilogo chiuso */}
        <div className="min-w-0 mr-auto">
          <h1 className="text-3xl font-black text-white tracking-tight leading-none truncate">{tableName || 'Banco'}</h1>
          <p className="mt-1 text-sm font-bold text-gray-400">
            {tableId ? (tableClienti > 0 ? `${tableClienti} coperti` : 'Tavolo') : tableName ? 'Conto con nome' : 'Vendita senza tavolo'}
            {pendingSyncCount > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 text-sky-300"><WifiOff size={12} /> {pendingSyncCount} da sincronizzare</span>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {tableName && (
            <button type="button" onClick={() => onStorico('tavolo')} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-gray-300 active:scale-95">
              <Receipt size={15} /> Storico
            </button>
          )}
          <button type="button" onClick={() => onStorico('oggi')} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-gray-300 active:scale-95">
            <Receipt size={15} /> Oggi
          </button>
          <button type="button" onClick={() => onStorico('sospesi')} className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-charcoal border border-surface-light text-[13px] font-bold text-amber-400 active:scale-95">
            <Pause size={15} /> Sospesi
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative w-full max-w-md">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
        <input
          type="text"
          placeholder="Cerca prodotto..."
          value={searchQuery}
          onChange={e => onCerca(e.target.value)}
          className="w-full bg-surface border border-surface-light rounded-2xl py-3 pl-12 pr-12 text-white font-bold outline-none focus:border-gold transition-all"
        />
        {searchQuery && (
          <button
            onClick={() => onCerca('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Uscita: un tocco per scegliere dove vanno i piatti che aggiungi */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-gray-400">Uscita</span>
        <div className="flex gap-1.5">
          {USCITE_CASSA.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onUscita(opt.value)}
              aria-pressed={currentPortata === opt.value}
              className={`min-w-[52px] h-11 px-3 rounded-xl border font-black text-sm transition-all active:scale-95 ${
                currentPortata === opt.value ? `${opt.color} border-current ring-2 ring-current/40` : 'bg-charcoal border-surface-light text-gray-400'
              }`}
            >
              {opt.label.split(' ')[0]}
            </button>
          ))}
        </div>
      </div>

    </header>
  );
}
