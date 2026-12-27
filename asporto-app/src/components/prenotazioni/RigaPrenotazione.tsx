import type { ReactNode } from 'react';
import { BellRing, Check, MessageCircle, Pencil, Phone } from 'lucide-react';
import type { Reservation } from '../../types/entities';
import { btnTesta } from '../gestione/stile';
import { btn } from '../sala/ui';

const PILLOLA = 'min-h-11 px-3.5 rounded-2xl inline-flex items-center gap-2 text-[15px] font-semibold';

/** Messaggio WhatsApp: già mandato, oppure il pulsante per mandarlo. */
function Messaggio({ icona, nome, fatto, inviato, fermo, inCorso, onInvia }: {
  icona: ReactNode; nome: string; fatto: string; inviato: boolean; fermo: boolean; inCorso: boolean; onInvia: () => void;
}) {
  if (inviato) return <span className="min-h-11 inline-flex items-center gap-1.5 text-[15px] font-medium text-emerald-300"><Check size={18} /> {fatto}</span>;
  return <button onClick={onInvia} disabled={fermo} className={`${PILLOLA} bg-[#123B2E] text-[#6EE7B7] active:scale-[0.97] disabled:opacity-40`}>{icona} {inCorso ? 'Invio…' : nome}</button>;
}

/** Una prenotazione del libro. `conferma` / `promemoria`: si possono mandare su WhatsApp. */
export default function RigaPrenotazione({ res, tavolo, conferma, promemoria, invio, onArrivati, onDisdetta, onModifica, onConferma, onPromemoria }: {
  res: Reservation; tavolo?: string; conferma: boolean; promemoria: boolean;
  /** Prenotazione a cui si sta scrivendo, o 'all' */
  invio: string | null;
  onArrivati: () => void; onDisdetta: () => void; onModifica: () => void; onConferma: () => void; onPromemoria: () => void;
}) {
  const arrivati = res.status === 'ARRIVATA';
  const annullata = res.status === 'ANNULLATA';
  return (
    <li className={`rounded-[20px] p-3 flex flex-wrap items-center gap-x-4 gap-y-3 ${arrivati ? 'bg-[#123B2E]' : annullata ? 'bg-surface opacity-60' : 'bg-surface'}`}>
      <span className={`w-[76px] h-16 shrink-0 rounded-2xl flex items-center justify-center text-[22px] font-bold tabular-nums ${arrivati ? 'bg-emerald-400 text-[#06281B]' : annullata ? 'bg-surface-light text-gray-300' : 'bg-sky-400 text-[#0B1A24]'}`}>{res.ora?.slice(0, 5)}</span>
      <div className="flex-1 min-w-[180px]">
        <h3 className={`text-xl font-bold leading-tight break-words ${annullata ? 'line-through' : ''}`}>{res.nome}</h3>
        <p className="text-[15px] font-medium text-gray-200">
          {res.persone} {res.persone === 1 ? 'persona' : 'persone'}, {tavolo ?? <span className="text-amber-300">senza tavolo</span>}
          {arrivati && ', arrivati'}{annullata && ', disdetta'}
        </p>
        {res.note && <p className="text-[15px] font-medium text-amber-300 break-words">{res.note}</p>}
      </div>
      <div className="flex items-center gap-2 max-sm:w-full">
        {!arrivati && !annullata && <>
          <button onClick={onArrivati} className="h-12 px-5 rounded-2xl bg-emerald-400 text-[#06281B] text-base font-bold active:scale-95 max-sm:flex-1">Arrivati</button>
          <button onClick={onDisdetta} className={`${btn} h-12 px-4`}>Disdetta</button>
        </>}
        <button onClick={onModifica} aria-label={`Modifica ${res.nome}`} className={btnTesta}><Pencil size={19} /></button>
      </div>
      {(res.telefono || conferma || promemoria) && (
        <div className="basis-full flex flex-wrap items-center gap-2">
          {res.telefono && <a href={`tel:${res.telefono}`} className={`${PILLOLA} bg-surface-light text-white active:scale-[0.97]`}><Phone size={17} /> {res.telefono}</a>}
          {conferma && <Messaggio icona={<MessageCircle size={17} />} nome="Manda conferma" fatto="Conferma mandata" inviato={!!res.wa_conferma_at} fermo={invio !== null} inCorso={invio === res.id} onInvia={onConferma} />}
          {promemoria && <Messaggio icona={<BellRing size={17} />} nome="Manda promemoria" fatto="Promemoria mandato" inviato={!!res.wa_promemoria_at} fermo={invio !== null} inCorso={invio === res.id} onInvia={onPromemoria} />}
        </div>
      )}
    </li>
  );
}
