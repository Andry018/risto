import { useRef } from 'react';
import { X } from 'lucide-react';

/** La ricerca in fondo allo schermo del telefono, vicino al pollice: la X prima svuota e poi chiude. */
export default function BarraRicerca({ testo, onTesto, onChiudi }: { testo: string; onTesto: (t: string) => void; onChiudi: () => void }) {
  const campo = useRef<HTMLInputElement>(null);
  return (
    <div className="flex gap-2">
      <input ref={campo} type="search" autoFocus aria-label="Cerca un piatto" placeholder="Nome del piatto" value={testo} onChange={e => onTesto(e.target.value)} className="flex-1 min-w-0 h-14 px-4 rounded-2xl bg-charcoal border-2 border-gold text-lg text-white outline-none [&::-webkit-search-cancel-button]:hidden" />
      <button
        onPointerDown={e => e.preventDefault()}
        onClick={() => { if (testo) { onTesto(''); campo.current?.focus(); } else onChiudi(); }}
        aria-label={testo ? 'Cancella ricerca' : 'Chiudi ricerca'}
        className="w-14 h-14 shrink-0 rounded-2xl bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"
      ><X size={24} /></button>
    </div>
  );
}
