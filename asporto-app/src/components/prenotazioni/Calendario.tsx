import { ChevronLeft, ChevronRight } from 'lucide-react';
import { btnTesta, riquadro } from '../gestione/stile';

const GIORNI = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/** Mese a griglia: un punto sotto i giorni che hanno prenotazioni. `mese` = "AAAA-MM". */
export default function Calendario({ mese, scelto, oggi, quante, onMese, onGiorno }: {
  mese: string; scelto: string; oggi: string;
  /** Prenotazioni per giorno */
  quante: Record<string, number>;
  onMese: (delta: number) => void; onGiorno: (giorno: string) => void;
}) {
  const [y, m] = mese.split('-').map(Number);
  const primo = new Date(y, m - 1, 1).getDay(); // 0 = domenica
  const vuoti = primo === 0 ? 6 : primo - 1;
  const giorni = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${mese}-${String(i + 1).padStart(2, '0')}`);
  return (
    <section className={`${riquadro} p-3`}>
      <div className="flex items-center gap-2 mb-2">
        <button onClick={() => onMese(-1)} aria-label="Mese prima" className={btnTesta}><ChevronLeft size={20} /></button>
        <h2 className="flex-1 text-center text-[17px] font-semibold first-letter:uppercase">{new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</h2>
        <button onClick={() => onMese(1)} aria-label="Mese dopo" className={btnTesta}><ChevronRight size={20} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {GIORNI.map((g, i) => <span key={i} className="py-1 text-sm font-medium text-gray-400">{g}</span>)}
        {Array.from({ length: vuoti }, (_, i) => <span key={`v${i}`} />)}
        {giorni.map(g => {
          const n = quante[g] || 0;
          return (
            <button
              key={g}
              onClick={() => onGiorno(g)}
              aria-pressed={g === scelto}
              aria-label={`${Number(g.slice(-2))}${n ? `, ${n} ${n === 1 ? 'prenotazione' : 'prenotazioni'}` : ''}`}
              className={`relative h-11 rounded-xl text-base font-semibold tabular-nums active:scale-95 transition ${g === scelto ? 'bg-white text-black' : g === oggi ? 'bg-surface-light text-gold' : 'text-gray-200'}`}
            >
              {Number(g.slice(-2))}
              {n > 0 && <span className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${g === scelto ? 'bg-black' : 'bg-sky-400'}`} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
