import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import Dialog from '../Dialog';

/** Foglio che sale dal basso: titolo, contenuto che scorre e pulsanti sempre visibili. `centrato`: sul tablet sta al centro (`largo`: e occupa più schermo).
 *  Senza `onChiudi` non si può chiudere: serve mentre si aspetta il POS.
 *  `sopra`: conferme e PIN, che si aprono anche da dentro un'altra finestra.
 *  `fermo`: toccando fuori non si chiude, per non perdere quello che si sta scrivendo. */
export default function Foglio({ titolo, sotto, onChiudi, children, piede, centrato, largo, fermo, sopra }: {
  titolo: string; sotto?: string; onChiudi?: () => void; children: ReactNode; piede?: ReactNode; centrato?: boolean; largo?: boolean | 'molto'; fermo?: boolean; sopra?: boolean;
}) {
  return (
    <Dialog
      open
      onClose={() => onChiudi?.()}
      label={titolo}
      closeOnOverlay={!fermo}
      overlayClassName={`${sopra ? 'z-[300]' : 'z-[120]'} items-end justify-center p-0 bg-black/70 animate-in fade-in duration-150 ${centrato ? 'sm:items-center sm:p-6' : ''}`}
      panelClassName={`w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden bg-surface rounded-t-[26px] text-white animate-in slide-in-from-bottom-4 duration-200 ${centrato ? `${largo === 'molto' ? 'sm:max-w-5xl' : largo ? 'sm:max-w-3xl' : 'sm:max-w-lg'} sm:rounded-[26px]` : ''}`}
    >
      <div className="shrink-0 px-4 pt-4 pb-3 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-2xl font-bold leading-tight">{titolo}</h2>
          {sotto && <p className="text-[15px] font-medium text-gray-300">{sotto}</p>}
        </div>
        {onChiudi && <button onClick={onChiudi} aria-label="Chiudi" className="w-12 h-12 shrink-0 rounded-2xl bg-surface-light flex items-center justify-center active:scale-90"><X size={22} /></button>}
      </div>
      <div className={`flex-1 min-h-0 overflow-y-auto px-4 flex flex-col gap-3 ${piede ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'}`}>{children}</div>
      {piede && <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] flex gap-2.5 bg-black/20">{piede}</div>}
    </Dialog>
  );
}
