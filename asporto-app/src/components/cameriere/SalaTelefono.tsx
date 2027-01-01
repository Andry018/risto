import type { ReactNode } from 'react';
import { AlertTriangle, Clock, MoreVertical, Users, UtensilsCrossed } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';
import { SALE, salaDi } from '../../lib/salas';
import { ATTENTION_MINUTES, durataBreve, minutiDa, nomeCorto } from '../../lib/tableStatus';
import { confirmedFor, pickReservation } from '../../lib/tableReservations';
import SyncStatusIndicator from '../SyncStatusIndicator';
import { euro } from '../sala/ui';
import PulsanteGuida from '../PulsanteGuida';

/** Quello che serve sapere del conto aperto senza entrare nel tavolo */
export interface ContoTavolo { piatti: number; totale: number; pagato: number }

const stessaSala = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
const ordina = (a: Tavolo, b: Tavolo) => a.nome.localeCompare(b.nome, 'it', { numeric: true });

function SchedaTavolo({ tavolo, conto, mins, daInviare, onApri, onAzioni }: {
  tavolo: Tavolo; conto?: ContoTavolo; mins: number | null; daInviare: boolean; onApri: () => void; onAzioni: () => void;
}) {
  const rosso = mins !== null && mins >= ATTENTION_MINUTES;
  const nome = nomeCorto(tavolo.nome);
  return (
    <div className={`shrink-0 min-h-24 rounded-[22px] flex items-stretch ${rosso ? 'bg-[#3D1719]' : 'bg-[#33280F]'}`}>
      <button onClick={onApri} aria-label={tavolo.nome} className="flex-1 min-w-0 p-2.5 pr-0 flex items-stretch gap-3 text-left active:opacity-80">
        <span className={`w-[68px] min-h-[76px] shrink-0 rounded-2xl px-1 flex items-center justify-center font-bold leading-none text-[#17120A] text-center break-words overflow-hidden ${nome.length > 3 ? 'text-base' : 'text-[38px]'} ${rosso ? 'bg-red-500' : 'bg-amber-400'}`}>{nome}</span>
        <span className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
          <span className="flex items-center justify-between gap-2">
            <span className="text-[21px] font-bold leading-none tabular-nums">{conto ? euro(conto.totale) : 'Aperto'}</span>
            {mins !== null && <span className={`flex items-center gap-1 text-[17px] font-bold leading-none tabular-nums ${rosso ? 'text-red-300' : 'text-amber-400'}`}><Clock size={16} strokeWidth={2.4} />{durataBreve(mins)}</span>}
          </span>
          <span className="flex items-center gap-3 text-[15px] font-medium leading-none text-gray-200 whitespace-nowrap">
            <span className="flex items-center gap-1"><Users size={16} />{tavolo.clienti || 0}</span>
            <span className={`flex items-center gap-1 ${daInviare ? 'text-amber-300 font-bold' : ''}`}><UtensilsCrossed size={15} />{daInviare ? 'da inviare' : conto?.piatti ? `${conto.piatti} ${conto.piatti === 1 ? 'piatto' : 'piatti'}` : 'da prendere'}</span>
          </span>
          {tavolo.allergie && <span className="self-start max-w-full flex items-start gap-1 px-2 py-1 rounded-lg bg-red-600 text-white text-sm font-bold leading-tight break-words"><AlertTriangle size={15} strokeWidth={2.4} className="shrink-0 mt-px" />{tavolo.allergie}</span>}
          <span className="block h-1.5 rounded-full bg-white/15 overflow-hidden"><span className={`block h-full rounded-full ${rosso ? 'bg-red-500' : 'bg-amber-400'}`} style={{ width: `${Math.min(100, Math.round((mins ?? 0) / ATTENTION_MINUTES * 100))}%` }} /></span>
        </span>
      </button>
      <button onClick={onAzioni} aria-label={`Azioni ${tavolo.nome}`} className="w-12 shrink-0 flex items-center justify-center active:bg-white/10 rounded-r-[22px]"><MoreVertical size={24} /></button>
    </div>
  );
}

export default function SalaTelefono({ tavoli, sala, conti, bozze, apertura, prenotazioni, now, stampante, onSala, onTavolo, onAzioni, onArrivi }: {
  tavoli: Tavolo[]; sala: string; conti: Record<string, ContoTavolo>; bozze: ReadonlySet<string>; apertura: Record<string, string>;
  prenotazioni: Reservation[]; now: number; stampante: ReactNode;
  onSala: (s: string) => void; onTavolo: (t: Tavolo) => void; onAzioni: (t: Tavolo) => void; onArrivi: () => void;
}) {
  const occupati = tavoli.filter(t => t.status === 'OCCUPATO');
  const adesso = new Date(now);
  const attesi = prenotazioni.filter(r => r.status === 'CONFERMATA');
  const prossimo = pickReservation(attesi, adesso);
  const mins = (t: Tavolo) => minutiDa(apertura[t.id], now);
  const rosso = (t: Tavolo) => ((mins(t) ?? 0) >= ATTENTION_MINUTES ? 1 : 0);
  const qui = tavoli.filter(t => stessaSala(salaDi(t), sala));
  const aperti = qui.filter(t => t.status === 'OCCUPATO').sort((a, b) => rosso(b) - rosso(a) || ordina(a, b));
  const prenotato = (t: Tavolo) => (t.status === 'PRENOTATO' ? 1 : 0);
  const altri = qui.filter(t => t.status !== 'OCCUPATO').sort((a, b) => prenotato(b) - prenotato(a) || ordina(a, b));

  return (
    <>
      <header className="shrink-0 px-4 pt-3.5 pb-3 flex items-center gap-3">
        <h1 className="text-[26px] font-bold leading-tight">Sala<span className="block text-sm font-medium text-gold">Il Girasole</span></h1>
        <PulsanteGuida />
        <div className="ml-auto text-right">
          <span className="block text-2xl font-bold leading-tight tabular-nums">{adesso.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
          <span className="flex items-center justify-end gap-2 text-sm text-gray-300"><SyncStatusIndicator />{stampante}</span>
        </div>
      </header>
      <div className="shrink-0 mx-4 mb-3 rounded-[20px] bg-[#2A2113] grid grid-cols-[1fr_1fr_1.5fr]">
        <div className="px-3.5 py-3"><span className="block text-[28px] font-bold leading-none text-amber-400 tabular-nums">{occupati.length}</span><span className="text-sm text-[#E5D3A3]">in servizio</span></div>
        <div className="py-3"><span className="block text-[28px] font-bold leading-none tabular-nums">{occupati.reduce((s, t) => s + (t.clienti || 0), 0)}</span><span className="text-sm text-[#E5D3A3]">coperti</span></div>
        <button onClick={onArrivi} className="min-w-0 px-3.5 py-3 rounded-[20px] bg-[#123449] text-left active:opacity-80">
          <span className="block text-lg font-bold leading-7 text-sky-300 truncate">{prossimo ? `${prossimo.ora.slice(0, 5)} ${prossimo.nome}` : 'Nessuno'}</span>
          <span className="text-sm text-[#C3E3F5]">{prossimo ? `${prossimo.persone === 1 ? 'arriva 1' : `arrivano in ${prossimo.persone}`}` : 'in arrivo'}</span>
        </button>
      </div>
      <div className="shrink-0 px-4 pb-3 flex gap-2">
        {SALE.map(s => (
          <button key={s} onClick={() => onSala(s)} aria-pressed={stessaSala(s, sala)}
            className={`flex-1 min-w-0 h-11 rounded-2xl border text-sm font-semibold active:scale-95 transition ${stessaSala(s, sala) ? 'bg-white border-white text-black' : 'bg-surface border-surface-light text-gray-300'}`}>{s}</button>
        ))}
      </div>
      <main data-scorre className="flex-1 min-h-0 overflow-y-auto px-4 pt-1 pb-4 flex flex-col gap-2.5">
        {aperti.map(t => (
          <SchedaTavolo key={t.id} tavolo={t} conto={conti[t.nome]} mins={mins(t)} daInviare={bozze.has(t.id)} onApri={() => onTavolo(t)} onAzioni={() => onAzioni(t)} />
        ))}
        {altri.length > 0 && <h2 className="mt-1 text-base font-semibold text-gray-300">{altri.some(prenotato) ? 'Prenotati e liberi' : 'Liberi'}</h2>}
        <div className="shrink-0 grid grid-cols-4 gap-2.5">
          {altri.map(t => {
            const r = prenotato(t) ? pickReservation(confirmedFor(prenotazioni, t.id), adesso) : undefined;
            const nome = nomeCorto(t.nome);
            return (
              <button key={t.id} onClick={() => onTavolo(t)} aria-label={t.nome}
                className={`min-w-0 h-[72px] px-1 rounded-[18px] flex flex-col items-center justify-center gap-1 active:scale-95 transition ${prenotato(t) ? 'bg-[#0F4C6E]' : 'bg-[#17392D]'}`}>
                <span className={`max-w-full truncate font-bold leading-none ${nome.length > 3 ? 'text-base' : 'text-[26px]'}`}>{nome}</span>
                <span className={`text-[13px] font-semibold ${prenotato(t) ? 'text-sky-300' : 'text-emerald-400'}`}>{prenotato(t) ? r?.ora.slice(0, 5) ?? 'Prenotato' : 'Libero'}</span>
              </button>
            );
          })}
        </div>
        {qui.length === 0 && <p className="py-16 text-center text-gray-300">Nessun tavolo in questa sala.</p>}
      </main>
    </>
  );
}
