import { AlertTriangle, Users } from 'lucide-react';
import type { Order, Reservation, Tavolo } from '../../types/entities';
import { STATO_TAVOLO, statoTavolo, durataBreve, nomeCorto } from '../../lib/tableStatus';
import { daPagare } from '../../lib/conto';
import { euro } from './ui';

export interface TavoloVista { tavolo: Tavolo; mins: number | null; ordine?: Order; prenotazione?: Reservation }

interface Props {
  tavoli: TavoloVista[];
  vista: 'mappa' | 'griglia';
  scelto: string | null;
  /** Si sta scegliendo un tavolo libero (spostamento o prenotazione senza tavolo): gli altri si spengono */
  soloLiberi: boolean;
  onTocca: (t: Tavolo) => void;
}

function voce({ tavolo, mins, prenotazione }: TavoloVista): string {
  const stato = STATO_TAVOLO[statoTavolo(tavolo, mins)].label;
  return [tavolo.nome, stato, tavolo.status === 'OCCUPATO' && `${tavolo.clienti} coperti`, prenotazione && `${prenotazione.nome} ${prenotazione.ora?.slice(0, 5)}`]
    .filter(Boolean).join(', ');
}

export default function PianoSala({ tavoli, vista, scelto, soloLiberi, onTocca }: Props) {
  if (tavoli.length === 0) {
    return <p className="flex-1 flex items-center justify-center text-gray-400 font-semibold">Nessun tavolo in questa sala</p>;
  }

  const spento = (t: Tavolo) => soloLiberi && t.status === 'OCCUPATO';
  const anello = (t: Tavolo) => (t.id === scelto ? 'ring-4 ring-white' : '');

  if (vista === 'griglia') {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-1 -m-1">
        <div className="grid grid-cols-3 min-[900px]:grid-cols-4 min-[1300px]:grid-cols-5 gap-3">
          {tavoli.map(v => {
            const { tavolo: t, mins, ordine, prenotazione } = v;
            const stato = STATO_TAVOLO[statoTavolo(t, mins)];
            return (
              <button key={t.id} onClick={() => onTocca(t)} disabled={spento(t)} aria-label={voce(v)} aria-pressed={t.id === scelto}
                className={`min-h-[128px] p-3.5 rounded-[20px] border-2 text-left flex flex-col justify-between gap-2 active:scale-[0.97] transition disabled:opacity-30 ${stato.box} ${anello(t)}`}>
                <span className="flex items-start justify-between gap-2">
                  <span className={`font-bold text-white leading-none ${nomeCorto(t.nome).length <= 3 ? 'text-4xl' : 'text-xl'}`}>{nomeCorto(t.nome)}</span>
                  <span className={`text-sm font-semibold text-right ${stato.testo}`}>
                    {t.status === 'OCCUPATO' ? (mins !== null ? durataBreve(mins) : 'Aperto') : prenotazione ? prenotazione.ora?.slice(0, 5) : stato.label}
                  </span>
                </span>
                <span>
                  {t.allergie && <span className="inline-block max-w-full truncate mb-1 px-2 py-0.5 rounded-md bg-red-700 text-white text-[13px] font-semibold">{t.allergie}</span>}
                  <span className="flex justify-between gap-2 text-[15px] font-medium text-gray-300">
                    <span className="truncate">{t.status === 'OCCUPATO' ? `${t.clienti} coperti` : prenotazione ? `${prenotazione.nome}, ${prenotazione.persone}` : ''}</span>
                    {ordine && <span className="font-bold text-white tabular-nums">{euro(daPagare(ordine))}</span>}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 relative rounded-[24px] bg-surface/50 border border-surface-light overflow-hidden">
      {tavoli.map(v => {
        const { tavolo: t, mins, prenotazione } = v;
        const stato = STATO_TAVOLO[statoTavolo(t, mins)];
        const corto = nomeCorto(t.nome);
        return (
          <button key={t.id} onClick={() => onTocca(t)} disabled={spento(t)} aria-label={voce(v)} aria-pressed={t.id === scelto}
            // left/top arrivano a 85% (vedi TableMapView): in basso si toglie l'altezza che un tavolo può occupare
            style={{ left: `${t.x}%`, top: `min(${t.y}%, calc(100% - 100px))` }}
            className={`absolute ${t.shape === 'RECTANGLE' ? 'w-[17.4%] max-w-48 aspect-[2/1]' : 'w-[8.7%] max-w-24 aspect-square'} min-h-[54px] ${t.shape === 'ROUND' ? 'rounded-full' : 'rounded-2xl'}
              border-2 px-0.5 flex flex-col items-center justify-center active:scale-95 transition disabled:opacity-30 ${stato.box} ${anello(t)}`}>
            <span className={`max-w-full truncate font-bold text-white leading-none ${corto.length <= 3 ? 'text-[28px]' : 'text-sm'}`}>{corto}</span>
            <span className={`mt-1 flex items-center gap-1 text-[12px] xl:text-[13px] font-semibold leading-none tabular-nums whitespace-nowrap ${stato.testo}`}>
              {t.status === 'OCCUPATO'
                ? <><Users size={12} className="max-xl:hidden" />{t.clienti}{mins !== null && ` · ${durataBreve(mins)}`}</>
                : prenotazione ? prenotazione.ora?.slice(0, 5) : 'Libero'}
            </span>
            {t.allergie && (
              <span className="absolute -top-2 -left-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center"><AlertTriangle size={13} /></span>
            )}
          </button>
        );
      })}
    </div>
  );
}
