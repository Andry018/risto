import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { campo } from '../gestione/stile';

/** Ricerca e pulsanti in cima a una sezione. */
export function SearchField({ value, onChange, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative flex-1 min-w-[200px]">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={20} />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full h-12 pl-12 pr-12 rounded-2xl bg-surface border border-surface-light text-base text-white placeholder:text-gray-400 outline-none focus:border-gold [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button onClick={() => onChange('')} aria-label="Cancella ricerca" className="absolute right-0 top-0 w-12 h-12 flex items-center justify-center text-gray-300"><X size={19} /></button>
      )}
    </div>
  );
}

/** Disponibile o esaurito: si legge e si cambia con un tocco. */
export function AvailabilitySwitch({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${label}: ${on ? 'disponibile' : 'esaurito'}`}
      onClick={onToggle}
      className={`shrink-0 w-[116px] h-12 rounded-2xl text-[15px] font-bold active:scale-95 transition ${on ? 'bg-[#123B2E] text-[#6EE7B7]' : 'bg-red-600 text-white'}`}
    >
      {on ? 'Disponibile' : 'Esaurito'}
    </button>
  );
}

/** Prezzo da cambiare al volo: si salva uscendo dal campo. */
export function CampoPrezzo({ nome, valore, segno = '€', bloccato, onScrivi, onEsci }: {
  nome: string; valore: string; segno?: string; bloccato: boolean; onScrivi: (v: string) => void; onEsci: (v: string) => void;
}) {
  return (
    <label className="shrink-0 flex items-center gap-1.5 text-base font-semibold text-gray-300">
      {segno}
      <input
        type="text"
        inputMode="decimal"
        aria-label={nome}
        value={valore}
        onChange={e => onScrivi(e.target.value)}
        onBlur={e => onEsci(e.target.value)}
        readOnly={bloccato}
        className={`${campo} !w-[84px] !min-h-12 !px-2 !py-0 text-center font-bold tabular-nums ${bloccato ? 'opacity-60' : ''}`}
      />
    </label>
  );
}

/** Riga di piatto o aggiunta: rossa quando è esaurita. */
export function Riga({ esaurito, children }: { esaurito?: boolean; children: ReactNode }) {
  return <li className={`rounded-[20px] p-3 pl-4 flex items-center gap-3 ${esaurito ? 'bg-[#33161A]' : 'bg-surface'}`}>{children}</li>;
}

export const GRIGLIA = 'grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-2.5';
