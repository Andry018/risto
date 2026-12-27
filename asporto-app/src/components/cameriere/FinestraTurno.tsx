import { X } from 'lucide-react';
import { toLocalISODate } from '../../lib/dateUtils';
import { hasTurno, toggleTurno } from '../../lib/turni';
import Dialog from '../Dialog';
import { useToast } from '../Toast';

const TURNI = [['pranzo', 'Pranzo'], ['sera', 'Sera']] as const;

/** Ognuno segna da sé i turni di oggi. `onCambiato`: i turni stanno fuori da React, chi li mostra va ridisegnato. */
export default function FinestraTurno({ user, onCambiato, onChiudi }: { user: { id: string; name: string }; onCambiato: () => void; onChiudi: () => void }) {
  const toast = useToast();
  const segna = async (turno: 'pranzo' | 'sera') => {
    const ok = await toggleTurno(user.id, toLocalISODate(), turno);
    if (!ok) toast.addToast({ type: 'error', title: 'Sync fallito', message: 'Impossibile salvare il turno sul server. Riprova.' });
    onCambiato();
  };
  return (
    <Dialog
      open
      onClose={onChiudi}
      label="Il tuo turno"
      closeOnOverlay={false}
      overlayClassName="z-[140] items-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
      panelClassName="bg-surface border border-surface-light w-full max-w-sm rounded-[32px] shadow-2xl p-8"
    >
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-black italic uppercase text-white">Il tuo <span className="text-gold">Turno</span></h2>
          <button onClick={onChiudi} aria-label="Chiudi" className="p-2 bg-charcoal rounded-xl text-gray-400 hover:text-white border border-surface-light">
            <X size={18} />
          </button>
        </div>
        <p className="text-[12px] font-black text-gray-400 uppercase tracking-widest mb-5">
          {user.name} · {new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {TURNI.map(([turno, nome]) => (
            <button
              key={turno}
              onClick={() => void segna(turno)}
              className={`py-6 rounded-2xl border-2 font-black text-sm uppercase tracking-widest transition-all active:scale-95 ${
                hasTurno(user.id, toLocalISODate(), turno) ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-400'
              }`}
            >
              {nome}
            </button>
          ))}
        </div>
    </Dialog>
  );
}
