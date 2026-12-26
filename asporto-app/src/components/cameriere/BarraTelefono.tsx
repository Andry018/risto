import { LayoutGrid, CalendarDays, MessageCircle, Menu } from 'lucide-react';
import { useWaUnread } from '../../lib/whatsapp';

export type SezioneTelefono = 'sala' | 'arrivi' | 'altro';

export default function BarraTelefono({ sezione, arrivi, whatsapp, onSezione, onWhatsApp }: {
  sezione: SezioneTelefono; arrivi: number; whatsapp: boolean; onSezione: (s: SezioneTelefono) => void; onWhatsApp: () => void;
}) {
  const daLeggere = useWaUnread();
  const voci = [
    { k: 'sala', nome: 'Tavoli', Icona: LayoutGrid, n: 0, colore: '', vai: () => onSezione('sala') },
    { k: 'arrivi', nome: 'Arrivi', Icona: CalendarDays, n: arrivi, colore: 'bg-sky-400', vai: () => onSezione('arrivi') },
    ...(whatsapp ? [{ k: 'wa', nome: 'WhatsApp', Icona: MessageCircle, n: daLeggere, colore: 'bg-emerald-400', vai: onWhatsApp }] : []),
    { k: 'altro', nome: 'Altro', Icona: Menu, n: 0, colore: '', vai: () => onSezione('altro') },
  ];
  return (
    <nav aria-label="Sezioni" className="shrink-0 px-2 pt-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] flex gap-1 bg-surface border-t border-surface-light">
      {voci.map(({ k, nome, Icona, n, colore, vai }) => (
        <button key={k} onClick={vai} aria-current={sezione === k ? 'page' : undefined}
          className={`relative flex-1 h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-sm font-semibold active:scale-95 transition ${sezione === k ? 'bg-gold text-black' : 'text-gray-300'}`}>
          <Icona size={23} />{nome}
          {n > 0 && <span className={`absolute top-0.5 left-1/2 ml-2 min-w-5 h-5 px-1 rounded-full text-black text-[13px] font-bold leading-5 text-center tabular-nums ${colore}`}>{n > 99 ? '99+' : n}</span>}
        </button>
      ))}
    </nav>
  );
}
