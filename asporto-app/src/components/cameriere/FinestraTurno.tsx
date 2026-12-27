import { toLocalISODate } from '../../lib/dateUtils';
import { hasTurno, toggleTurno } from '../../lib/turni';
import { useToast } from '../Toast';
import Foglio from './Foglio';

const TURNI = [['pranzo', 'Pranzo'], ['sera', 'Sera']] as const;

/** Ognuno segna da sé i turni di oggi. `onCambiato`: i turni stanno fuori da React, chi li mostra va ridisegnato. */
export default function FinestraTurno({ user, onCambiato, onChiudi }: { user: { id: string; name: string }; onCambiato: () => void; onChiudi: () => void }) {
  const toast = useToast();
  const segna = async (turno: 'pranzo' | 'sera') => {
    const ok = await toggleTurno(user.id, toLocalISODate(), turno);
    if (!ok) toast.addToast({ type: 'error', title: 'Sync fallito', message: 'Impossibile salvare il turno sul server. Riprova.' });
    onCambiato();
  };
  const oggi = toLocalISODate();
  return (
    <Foglio titolo="Il tuo turno" sotto={`${user.name}, ${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}`} onChiudi={onChiudi} centrato>
      <p className="mb-3 text-base text-gray-300">Tocca i turni che fai oggi.</p>
      <div className="grid grid-cols-2 gap-3">
        {TURNI.map(([turno, nome]) => {
          const segnato = hasTurno(user.id, oggi, turno);
          return (
            <button key={turno} onClick={() => void segna(turno)} aria-pressed={segnato} className={`h-20 rounded-2xl text-lg font-bold active:scale-[0.97] transition ${segnato ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>
              {nome}<span className="block text-[15px] font-medium">{segnato ? 'Segnato' : 'Non segnato'}</span>
            </button>
          );
        })}
      </div>
    </Foglio>
  );
}
