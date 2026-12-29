import { useState } from 'react';
import { ArrowRightLeft, BookOpen, Plus, SquareSplitHorizontal, Trash2 } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';
import Foglio from '../cameriere/Foglio';
import { Campo, Contatore, Vuoto } from '../gestione/Pezzi';
import { btnElimina, campo } from '../gestione/stile';
import { btn, btnOro } from '../sala/ui';

/** Un tavolo libero o prenotato toccato sulla mappa. */
export function ApriTavolo({ tavolo, prenotazione, divisione, onDividi, onApri, onPrenotazione, onChiudi }: {
  tavolo: Tavolo; prenotazione?: Reservation;
  /** "Dividi in 6A e 6B" o "Riunisci il tavolo 6". Assente = non si può */
  divisione?: string; onDividi: () => void;
  onApri: (coperti: number, arrivati: boolean) => void; onPrenotazione: () => void; onChiudi: () => void;
}) {
  const [coperti, setCoperti] = useState(tavolo.clienti || 2);
  const prenotato = tavolo.status === 'PRENOTATO';
  return (
    <Foglio
      titolo={tavolo.nome}
      sotto={prenotazione ? `${prenotazione.nome}, ${prenotazione.persone} ${prenotazione.persone === 1 ? 'persona' : 'persone'} alle ${prenotazione.ora?.slice(0, 5)}` : 'Libero'}
      onChiudi={onChiudi} centrato
      piede={<>
        {prenotato && <button onClick={() => onApri(coperti, false)} className={`${btn} flex-1 h-16 px-2 leading-tight`}>Apri senza segnare l'arrivo</button>}
        <button onClick={() => onApri(coperti, prenotato)} className={`${btnOro} flex-1 h-16 text-lg`}>{prenotato ? 'Arrivati, apri' : 'Apri tavolo'}</button>
      </>}
    >
      <Campo nome="Coperti" gruppo><Contatore valore={coperti} nome="coperti" minimo={0} onCambia={setCoperti} /></Campo>
      <button onClick={onPrenotazione} className="shrink-0 h-14 rounded-2xl bg-[#123449] text-[#7DD3FC] text-[17px] font-semibold flex items-center justify-center gap-2.5 active:scale-[0.98]"><BookOpen size={20} /> {prenotazione ? 'Vedi la prenotazione' : 'Prenota questo tavolo'}</button>
      {divisione && <button onClick={onDividi} className={`${btn} shrink-0 h-14 text-[17px] flex items-center justify-center gap-2.5`}><SquareSplitHorizontal size={20} /> {divisione}</button>}
    </Foglio>
  );
}

const FORME: { id: Tavolo['shape']; nome: string; disegno: string }[] = [
  { id: 'SQUARE', nome: 'Quadrato', disegno: 'w-8 h-8 rounded-md' },
  { id: 'ROUND', nome: 'Rotondo', disegno: 'w-8 h-8 rounded-full' },
  { id: 'RECTANGLE', nome: 'Lungo', disegno: 'w-14 h-8 rounded-md' },
];

export function ConfiguraTavolo({ tavolo, onSalva, onSposta, onElimina, onChiudi }: {
  tavolo: Tavolo; onSalva: (t: Tavolo) => void; onSposta: () => void; onElimina: () => void; onChiudi: () => void;
}) {
  const [t, setT] = useState(tavolo);
  return (
    <Foglio titolo={tavolo.nome} sotto="Nome e forma sulla mappa" onChiudi={onChiudi} centrato fermo piede={<button onClick={() => onSalva(t)} className={`${btnOro} flex-1 h-14 text-lg`}>Salva</button>}>
      <Campo nome="Nome"><input type="text" value={t.nome} onChange={e => setT({ ...t, nome: e.target.value })} className={campo} /></Campo>
      <Campo nome="Forma" gruppo>
        <div className="grid grid-cols-3 gap-2">
          {FORME.map(f => (
            <button key={f.id} onClick={() => setT({ ...t, shape: f.id })} aria-pressed={t.shape === f.id} className={`h-24 rounded-2xl flex flex-col items-center justify-center gap-2.5 text-[15px] font-semibold active:scale-95 transition ${t.shape === f.id ? 'bg-white text-black' : 'bg-surface-light text-gray-200'}`}>
              <span className={`${f.disegno} border-2 border-current`} />{f.nome}
            </button>
          ))}
        </div>
      </Campo>
      <button onClick={onSposta} className={`${btn} shrink-0 h-14 text-[17px] flex items-center justify-center gap-2.5`}><ArrowRightLeft size={20} /> Sposta il conto su un altro tavolo</button>
      <button onClick={onElimina} className="shrink-0 h-14 rounded-2xl bg-[#4A1717] text-[#FCA5A5] text-[17px] font-semibold flex items-center justify-center gap-2.5 active:scale-[0.98]"><Trash2 size={20} /> Elimina tavolo</button>
    </Foglio>
  );
}

/** Le prenotazioni di oggi, viste dalla mappa. */
export function ElencoPrenotazioni({ prenotazioni, tavoli, onNuova, onArrivati, onElimina, onChiudi }: {
  prenotazioni: Reservation[]; tavoli: Tavolo[];
  onNuova: () => void; onArrivati: (r: Reservation) => void; onElimina: (r: Reservation) => void; onChiudi: () => void;
}) {
  return (
    <Foglio titolo="Prenotazioni di oggi" onChiudi={onChiudi} centrato largo piede={<button onClick={onNuova} className={`${btnOro} flex-1 h-14 text-lg flex items-center justify-center gap-2`}><Plus size={20} strokeWidth={2.8} /> Nuova prenotazione</button>}>
      {prenotazioni.length === 0 && <Vuoto icona={<BookOpen size={40} />} titolo="Nessuna prenotazione" testo="Per oggi il libro è vuoto." />}
      {prenotazioni.map(r => {
        const arrivati = r.status === 'ARRIVATA';
        const tavolo = tavoli.find(t => t.id === r.tavolo_id)?.nome;
        return (
          <div key={r.id} className={`shrink-0 rounded-[20px] p-2.5 flex flex-wrap items-center gap-3 ${arrivati ? 'bg-[#123B2E]' : 'bg-charcoal'}`}>
            <span className={`w-[72px] h-14 shrink-0 rounded-2xl flex items-center justify-center text-xl font-bold tabular-nums ${arrivati ? 'bg-emerald-400 text-[#06281B]' : 'bg-sky-400 text-[#0B1A24]'}`}>{r.ora?.slice(0, 5)}</span>
            <span className="flex-1 min-w-[140px]">
              <span className="block text-lg font-bold leading-tight break-words">{r.nome}</span>
              <span className="block text-[15px] font-medium text-gray-200">{r.persone} {r.persone === 1 ? 'persona' : 'persone'}, {tavolo ?? <span className="text-amber-300">senza tavolo</span>}{arrivati && ', arrivati'}</span>
              {r.note && <span className="block text-[15px] font-medium text-amber-300 break-words">{r.note}</span>}
            </span>
            {!arrivati && <button onClick={() => onArrivati(r)} className="h-12 px-5 rounded-2xl bg-emerald-400 text-[#06281B] font-bold active:scale-95">Arrivati</button>}
            <button onClick={() => onElimina(r)} aria-label={`Elimina ${r.nome}`} className={btnElimina}><Trash2 size={19} /></button>
          </div>
        );
      })}
    </Foglio>
  );
}
