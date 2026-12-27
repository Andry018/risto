import { RefreshCw } from 'lucide-react';

/** La fascia che compare tirando giù la lista. */
export default function TiraPerAggiornare({ distanza, inCorso }: { distanza: number; inCorso: boolean }) {
  return (
    <div
      className="absolute top-0 left-0 right-0 z-50 flex items-center justify-center bg-charcoal/90 backdrop-blur-sm border-b border-surface-light transition-all duration-100"
      style={{ height: distanza, transform: `translateY(0)` }}
    >
      <div className="flex items-center gap-3">
        {inCorso ? (
          <div className="w-5 h-5 border-2 border-gold border-t-transparent rounded-full animate-spin" />
        ) : (
          <RefreshCw
            size={18}
            className="text-gold transition-transform duration-200"
            style={{ transform: `rotate(${distanza * 3}deg)` }}
          />
        )}
        <span className="text-[12px] font-black uppercase tracking-widest text-gold">
          {inCorso ? 'AGGIORNAMENTO...' : 'RILASCIA PER AGGIORNARE'}
        </span>
      </div>
    </div>
  );
}
