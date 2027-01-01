import { CircleHelp } from 'lucide-react';
import { GUIDA } from '../lib/guida';

/** Il tondo col punto interrogativo in alto, su telefono e tablet. La guida si apre a parte, così non si perde la comanda. */
export default function PulsanteGuida() {
  return (
    <a href={GUIDA} target="_blank" rel="noopener noreferrer" aria-label="Apri la guida" title="Guida" className="w-12 h-12 shrink-0 rounded-full bg-surface-light border border-white/10 text-gold flex items-center justify-center active:scale-90 transition">
      <CircleHelp size={24} />
    </a>
  );
}
