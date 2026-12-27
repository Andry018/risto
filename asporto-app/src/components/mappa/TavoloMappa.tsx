import type { MouseEvent, PointerEvent } from 'react';
import { AlertTriangle, BookOpen, Pencil, Users } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';
import { STATO_TAVOLO, durataBreve, nomeCorto, statoTavolo } from '../../lib/tableStatus';

/** Un tavolo sulla mappa: si tocca per aprirlo e, con `modifica`, si trascina. */
export default function TavoloMappa({ tavolo: t, mins, prenotazione, altre, scelto, trascinato, modifica, onPointerDown, onPointerUp, onTocca, onPrenotazione, onConfigura }: {
  tavolo: Tavolo; mins: number | null;
  /** La prenotazione di adesso o la prossima, e quante altre ne ha oggi */
  prenotazione?: Reservation; altre: number;
  scelto: boolean; trascinato: boolean; modifica: boolean;
  onPointerDown: (e: PointerEvent) => void; onPointerUp: (e: PointerEvent) => void; onTocca: (e: MouseEvent) => void;
  onPrenotazione: () => void; onConfigura: () => void;
}) {
  const stato = STATO_TAVOLO[statoTavolo(t, mins)];
  const corto = nomeCorto(t.nome);
  return (
    <div
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      className={`absolute min-h-[54px] touch-none select-none ${t.shape === 'RECTANGLE' ? 'w-[17.4%] max-w-48 aspect-[2/1]' : 'w-[8.7%] max-w-24 aspect-square'} ${trascinato ? 'scale-105 z-50 cursor-grabbing' : modifica ? 'z-10 cursor-grab' : 'z-10 cursor-pointer'}`}
      style={{ left: `${t.x}%`, top: `min(${t.y}%, calc(100% - 100px))` }}
    >
      <div
        onClick={e => { e.stopPropagation(); onTocca(e); }}
        className={`group relative w-full h-full border-2 px-0.5 flex flex-col items-center justify-center active:scale-95 transition ${t.shape === 'ROUND' ? 'rounded-full' : 'rounded-2xl'} ${stato.box} ${scelto ? 'ring-4 ring-white' : ''}`}
      >
        <span className={`max-w-full truncate font-bold text-white leading-none ${corto.length <= 3 ? 'text-[28px]' : 'text-sm'}`}>{corto}</span>
        {t.status === 'OCCUPATO' && (
          <span className={`mt-1 flex items-center gap-1 text-[13px] font-semibold leading-none tabular-nums whitespace-nowrap ${stato.testo}`}>
            <Users size={12} className="max-xl:hidden" />{t.clienti}{mins !== null && ` · ${durataBreve(mins)}`}
          </span>
        )}
        {t.status === 'PRENOTATO' && prenotazione && (
          <span className={`mt-1 max-w-full text-center text-[13px] font-semibold leading-tight ${stato.testo}`}>
            <span className="block tabular-nums">{prenotazione.ora?.slice(0, 5)}{altre > 0 && ` +${altre}`}</span>
            <span className="block truncate portrait:hidden">{prenotazione.nome}</span>
          </span>
        )}
        {t.allergie && (
          <span title={`Allergie: ${t.allergie}`} className="absolute -top-2 -left-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center"><AlertTriangle size={13} /></span>
        )}
        {(t.status === 'PRENOTATO' || (t.status !== 'OCCUPATO' && prenotazione)) && (
          <button onClick={e => { e.stopPropagation(); onPrenotazione(); }} aria-label={`Prenotazione ${t.nome}`} className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-sky-400 text-[#0B1A24] flex items-center justify-center active:scale-90 z-20"><BookOpen size={16} /></button>
        )}
        {modifica && (
          <button onClick={e => { e.stopPropagation(); onConfigura(); }} aria-label={`Configura ${t.nome}`} className="absolute -bottom-3 -left-3 w-11 h-11 rounded-full bg-gold text-black flex items-center justify-center active:scale-90 z-20"><Pencil size={17} /></button>
        )}
      </div>
    </div>
  );
}
