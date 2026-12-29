import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRightLeft, Clock, DoorOpen, Minus, Plus, Printer, Receipt, SquareSplitHorizontal, Trash2, Users } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';
import { SALE, salaDi } from '../../lib/salas';
import { nomeCorto } from '../../lib/tableStatus';
import { btnOro } from '../sala/ui';
import Foglio from './Foglio';

function Voce({ icona, nome, info, stile = 'bg-surface-light text-white', onClick }: { icona: ReactNode; nome: string; info?: string; stile?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`shrink-0 min-h-[58px] px-3.5 py-2 rounded-[18px] flex items-center gap-3.5 text-left active:scale-[0.98] transition ${stile}`}>
      {icona}
      <span className="min-w-0 text-lg font-bold leading-tight">{nome}{info && <span className="block text-sm font-medium text-gray-200 break-words">{info}</span>}</span>
    </button>
  );
}

export type AzioneTavolo = 'preconto' | 'ristampa' | 'sposta' | 'coperti' | 'allergie' | 'storico' | 'chiudi' | 'libera';

export function AzioniTavolo({ tavolo, sotto, onAzione, onChiudi }: { tavolo: Tavolo; sotto: string; onAzione: (a: AzioneTavolo) => void; onChiudi: () => void }) {
  return (
    <Foglio titolo={tavolo.nome} sotto={sotto} onChiudi={onChiudi}>
      <Voce icona={<Receipt size={24} />} nome="Stampa pre-conto" onClick={() => onAzione('preconto')} />
      <Voce icona={<Printer size={24} />} nome="Ristampa la comanda" onClick={() => onAzione('ristampa')} />
      <Voce icona={<ArrowRightLeft size={24} />} nome="Sposta su un altro tavolo" onClick={() => onAzione('sposta')} />
      <Voce icona={<Users size={24} />} nome="Cambia coperti" onClick={() => onAzione('coperti')} />
      <Voce icona={<AlertTriangle size={24} />} nome="Allergie e avvisi" info={tavolo.allergie || undefined} onClick={() => onAzione('allergie')} />
      <Voce icona={<Clock size={24} />} nome="Conti di questo tavolo" onClick={() => onAzione('storico')} />
      <Voce icona={<DoorOpen size={24} />} nome="Chiudi tavolo" info="Registra il conto nei report" stile="bg-[#43330D] text-[#FCD34D]" onClick={() => onAzione('chiudi')} />
      <Voce icona={<Trash2 size={24} />} nome="Libera tavolo" info="Cancella tutto, niente nei report. Con PIN" stile="bg-[#4A1717] text-[#FCA5A5]" onClick={() => onAzione('libera')} />
    </Foglio>
  );
}

const VELOCI = Array.from({ length: 12 }, (_, i) => i + 1);

/** Numero di coperti: apre un tavolo oppure corregge un tavolo già aperto. */
export function FoglioCoperti({ tavolo, iniziali, apertura, prenotazione, divisione, onConferma, onPrenotazione, onChiudi }: {
  tavolo: Tavolo; iniziali: number; apertura: boolean; prenotazione?: Reservation;
  /** Dividi in due un tavolo grande, o riunisci le due metà. Assente = non si può */
  divisione?: { nome: string; onCambia: () => void; inCorso: boolean };
  onConferma: (n: number) => void; onPrenotazione?: () => void; onChiudi: () => void;
}) {
  const [n, setN] = useState(iniziali);
  return (
    <Foglio
      titolo={tavolo.nome}
      sotto={!apertura ? 'Il coperto sul conto si aggiorna da solo' : prenotazione ? `${prenotazione.nome}, ${prenotazione.persone} persone alle ${prenotazione.ora.slice(0, 5)}` : 'Quanti coperti?'}
      onChiudi={onChiudi}
      piede={<button onClick={() => onConferma(n)} className={`${btnOro} flex-1 h-16 text-[19px]`}>{apertura ? 'Apri e prendi la comanda' : n === 0 ? 'Salva senza coperti' : `Salva ${n} ${n === 1 ? 'coperto' : 'coperti'}`}</button>}
    >
      <div className="grid grid-cols-4 gap-2.5">
        {VELOCI.map(v => (
          <button key={v} onClick={() => setN(v)} aria-pressed={n === v} className={`h-16 rounded-[18px] text-2xl font-bold active:scale-95 ${n === v ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>{v}</button>
        ))}
        <button onClick={() => setN(0)} aria-pressed={n === 0} className={`col-span-4 h-14 rounded-[18px] text-[17px] font-bold active:scale-[0.98] ${n === 0 ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>0, senza coperto</button>
      </div>
      <div className="flex items-center gap-3">
        <span className="flex-1 text-[17px] font-semibold">Coperti</span>
        <button onClick={() => setN(v => Math.max(0, v - 1))} aria-label="Riduci coperti" className="w-14 h-12 rounded-2xl bg-surface-light flex items-center justify-center active:scale-90"><Minus size={22} /></button>
        <span className="w-10 text-center text-[26px] font-bold text-amber-400 tabular-nums">{n}</span>
        <button onClick={() => setN(v => v + 1)} aria-label="Aumenta coperti" className="w-14 h-12 rounded-2xl bg-gold text-black flex items-center justify-center active:scale-90"><Plus size={22} strokeWidth={2.6} /></button>
      </div>
      {divisione && <button onClick={divisione.onCambia} disabled={divisione.inCorso} className="shrink-0 h-14 rounded-2xl bg-surface-light text-white text-[17px] font-bold flex items-center justify-center gap-2.5 active:scale-[0.98] disabled:opacity-40"><SquareSplitHorizontal size={20} /> {divisione.nome}</button>}
      {onPrenotazione && <button onClick={onPrenotazione} className="shrink-0 h-14 rounded-2xl bg-[#123449] text-sky-300 text-[17px] font-bold active:scale-[0.98]">{prenotazione ? 'Vedi la prenotazione' : 'Prenota questo tavolo'}</button>}
    </Foglio>
  );
}

const ALLERGIE = ['Noci', 'Glutine', 'Lattosio', 'Crostacei', 'Uova', 'Pesce'];
const pezzi = (testo: string) => testo.split(',').map(s => s.trim()).filter(Boolean);

export function FoglioAllergie({ tavolo, onSalva, onChiudi }: { tavolo: Tavolo; onSalva: (testo: string) => void; onChiudi: () => void }) {
  const [testo, setTesto] = useState(tavolo.allergie || '');
  const scelte = pezzi(testo);
  const c = (a: string) => scelte.some(s => s.toLowerCase() === a.toLowerCase());
  const tocca = (a: string) => setTesto((c(a) ? scelte.filter(s => s.toLowerCase() !== a.toLowerCase()) : [...scelte, a]).join(', '));
  return (
    <Foglio
      titolo={`Allergie, ${tavolo.nome}`}
      sotto="Esce sui fogli di cucina e di sala del tavolo"
      onChiudi={onChiudi}
      piede={<>
        {tavolo.allergie && <button onClick={() => onSalva('')} className="h-16 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] text-[17px] font-bold active:scale-[0.97]">Togli</button>}
        <button onClick={() => onSalva(testo.trim())} className={`${btnOro} flex-1 h-16 text-[19px]`}>Salva</button>
      </>}
    >
      <div className="grid grid-cols-3 gap-2">
        {ALLERGIE.map(a => <button key={a} onClick={() => tocca(a)} aria-pressed={c(a)} className={`h-[52px] rounded-2xl text-base font-bold active:scale-95 ${c(a) ? 'bg-red-600 text-white' : 'bg-surface-light text-white'}`}>{a}</button>)}
      </div>
      <label className="flex flex-col gap-1.5 text-base font-semibold text-gray-300">Scrivi
        <input type="text" value={testo} onChange={e => setTesto(e.target.value)} placeholder="es. noci, glutine" className="h-14 px-3.5 rounded-2xl bg-charcoal border border-white/20 text-lg font-medium text-white placeholder-gray-500 outline-none focus:border-gold" />
      </label>
    </Foglio>
  );
}

export function FoglioSposta({ tavolo, tavoli, occupato, onScegli, onChiudi }: { tavolo: Tavolo; tavoli: Tavolo[]; occupato: boolean; onScegli: (t: Tavolo) => void; onChiudi: () => void }) {
  const liberi = tavoli.filter(t => t.status === 'LIBERO' && t.id !== tavolo.id);
  return (
    <Foglio titolo={`Sposta ${tavolo.nome}`} sotto={occupato ? 'Sposto il conto…' : 'Scegli un tavolo libero'} onChiudi={onChiudi}>
      {SALE.map(s => {
        const qui = liberi.filter(t => salaDi(t).toUpperCase() === s.toUpperCase()).sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));
        return qui.length > 0 && (
          <section key={s} className="flex flex-col gap-2">
            <h3 className="text-base font-semibold text-gray-300">{s}</h3>
            <div className="grid grid-cols-5 gap-2">
              {qui.map(t => {
                const nome = nomeCorto(t.nome);
                return <button key={t.id} disabled={occupato} onClick={() => onScegli(t)} aria-label={`Sposta su ${t.nome}`} className={`min-w-0 h-14 px-1 rounded-2xl bg-[#17392D] text-emerald-300 font-bold truncate active:scale-95 disabled:opacity-40 ${nome.length > 3 ? 'text-sm' : 'text-[22px]'}`}>{nome}</button>;
              })}
            </div>
          </section>
        );
      })}
      {liberi.length === 0 && <p className="py-8 text-center text-gray-300">Nessun tavolo libero.</p>}
    </Foglio>
  );
}
