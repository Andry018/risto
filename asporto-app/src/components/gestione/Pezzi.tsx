import type { ReactNode } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Minus, Plus, RefreshCw } from 'lucide-react';
import { toLocalISODate } from '../../lib/dateUtils';
import { btnTesta } from './stile';

export function Testata({ titolo, sotto, onIndietro, children }: {
  titolo: ReactNode; sotto?: ReactNode; onIndietro: () => void; children?: ReactNode;
}) {
  return (
    <header className="shrink-0 flex items-center gap-3">
      <button onClick={onIndietro} aria-label="Indietro" className={btnTesta}><ArrowLeft size={22} /></button>
      <div className="flex-1 min-w-0">
        <h1 className="text-[26px] font-bold leading-tight text-white truncate">{titolo}</h1>
        {sotto && <p className="text-[15px] font-medium text-gray-300 truncate">{sotto}</p>}
      </div>
      {children && <div className="flex items-center gap-2 shrink-0">{children}</div>}
    </header>
  );
}

export interface Scheda<T extends string> { id: T; nome: string; icona?: ReactNode; numero?: number; tono?: string }

export function Schede<T extends string>({ voci, attiva, onScegli }: {
  voci: Scheda<T>[]; attiva: T; onScegli: (id: T) => void;
}) {
  return (
    <div className="shrink-0 flex gap-1 p-1 bg-surface rounded-[20px] overflow-x-auto hide-scrollbar">
      {voci.map(v => (
        <button
          key={v.id}
          onClick={() => onScegli(v.id)}
          aria-pressed={attiva === v.id}
          className={`flex-1 min-w-fit h-12 px-3 rounded-2xl text-[15px] font-semibold whitespace-nowrap flex items-center justify-center gap-2 transition-colors ${attiva === v.id ? 'bg-white text-black' : 'text-gray-300'}`}
        >
          {v.icona && <span className="hidden sm:inline">{v.icona}</span>}{v.nome}
          {!!v.numero && <span className={`min-w-6 h-6 px-1.5 rounded-full text-sm font-bold flex items-center justify-center ${v.tono ?? 'bg-rose-500 text-white'}`}>{v.numero}</span>}
        </button>
      ))}
    </div>
  );
}

/** Etichetta sopra e campo sotto. `gruppo`: più pulsanti o campi insieme, quindi senza <label>. */
export function Campo({ nome, nota, gruppo, children }: { nome: string; nota?: string; gruppo?: boolean; children: ReactNode }) {
  const Tag = gruppo ? 'div' : 'label';
  return (
    <Tag className="block min-w-0">
      <span className="block mb-1.5 text-[15px] font-medium text-gray-300">{nome}</span>
      {children}
      {nota && <span className="block mt-1.5 text-sm text-gray-400">{nota}</span>}
    </Tag>
  );
}

export function Vuoto({ icona, titolo, testo, children }: { icona: ReactNode; titolo: string; testo?: string; children?: ReactNode }) {
  return (
    <div className="py-14 px-6 flex flex-col items-center text-center text-gray-400">
      {icona}
      <p className="mt-3 text-lg font-bold text-white">{titolo}</p>
      {testo && <p className="mt-1 text-[15px] max-w-md">{testo}</p>}
      {children}
    </div>
  );
}

/** Meno, numero, più: persone e coperti. */
export function Contatore({ valore, nome, minimo = 1, onCambia }: { valore: number; nome: string; minimo?: number; onCambia: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 min-h-[52px] p-1 bg-charcoal border border-surface-light rounded-2xl">
      <button type="button" onClick={() => onCambia(Math.max(minimo, valore - 1))} aria-label={`Meno ${nome}`} className={btnTesta}><Minus size={20} /></button>
      <span className="text-2xl font-bold text-white tabular-nums">{valore}</span>
      <button type="button" onClick={() => onCambia(valore + 1)} aria-label={`Più ${nome}`} className={btnTesta}><Plus size={20} /></button>
    </div>
  );
}

const spostaGiorno = (giorno: string, passo: number) => { const [y, m, d] = giorno.split('-').map(Number); return new Date(y, m - 1, d + passo); };

/** Un giorno alla volta, fino a oggi, con il pulsante per ricaricare. */
export function SceltaGiorno({ giorno, carica, onCambia, onAggiorna }: { giorno: string; carica: boolean; onCambia: (giorno: string) => void; onAggiorna: () => void }) {
  const oggi = giorno === toLocalISODate();
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => onCambia(toLocalISODate(spostaGiorno(giorno, -1)))} aria-label="Giorno precedente" className={btnTesta}><ChevronLeft size={21} /></button>
      <p className="flex-1 min-w-0 text-center text-lg font-semibold">{oggi ? 'Oggi' : spostaGiorno(giorno, 0).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <button onClick={() => onCambia(toLocalISODate(spostaGiorno(giorno, 1)))} disabled={oggi} aria-label="Giorno successivo" className={btnTesta}><ChevronRight size={21} /></button>
      <button onClick={onAggiorna} disabled={carica} aria-label="Aggiorna" className={btnTesta}><RefreshCw size={19} className={carica ? 'animate-spin' : ''} /></button>
    </div>
  );
}
