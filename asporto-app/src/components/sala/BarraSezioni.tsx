import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, CircleHelp, FileText, Info, LogOut, Map as MapIcon, MessageCircle, Package, Receipt, Settings, ShieldCheck, Sun, Users, type LucideIcon } from 'lucide-react';
import PrinterStatusBadge from '../PrinterStatusBadge';
import SyncStatusIndicator from '../SyncStatusIndicator';
import ChangelogModal from '../ChangelogModal';
import { useConfirm } from '../ConfirmModal';
import { useWaUnread } from '../../lib/whatsapp';
import { staffLogout } from '../../lib/staffAuth';
import { toLocalISODate } from '../../lib/dateUtils';
import PulsanteGuida from '../PulsanteGuida';
import { GUIDA } from '../../lib/guida';

const SEZIONI = [
  { nome: 'Cassa', path: '/pos' },
  { nome: 'Asporto', path: '/takeaway' },
  { nome: 'Prenotazioni', path: '/reservations' },
  { nome: 'Cucina', path: '/kitchen?tab=menu' },
];

const ALTRO: { nome: string; path: string; icona: LucideIcon }[] = [
  { nome: 'WhatsApp', path: '/whatsapp', icona: MessageCircle },
  { nome: 'Magazzino', path: '/magazzino', icona: Package },
  { nome: 'HACCP', path: '/haccp', icona: ShieldCheck },
  { nome: 'Cassa fiscale', path: '/cassa', icona: Receipt },
  { nome: 'Report', path: '/reports', icona: BarChart3 },
  { nome: 'Fatture', path: '/fatture', icona: FileText },
  { nome: 'Personale', path: '/settings?section=personale', icona: Users },
  { nome: 'Modifica mappa', path: '/map', icona: MapIcon },
  { nome: 'Impostazioni', path: '/settings', icona: Settings },
];

/** Chiusura Z di oggi non ancora segnata in Cassa fiscale */
function mancaChiusuraZ(): boolean {
  try {
    const log = JSON.parse(localStorage.getItem('risto_z_log') || '[]') as { date: string }[];
    return !log.some(e => e.date === toLocalISODate());
  } catch { return false; }
}

export default function BarraSezioni({ now }: { now: Date }) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const [aperto, setAperto] = useState(false);
  const [novita, setNovita] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const daLeggere = useWaUnread();
  const senzaZ = mancaChiusuraZ();

  useEffect(() => {
    if (!aperto) return;
    const chiudi = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setAperto(false); };
    document.addEventListener('pointerdown', chiudi);
    return () => document.removeEventListener('pointerdown', chiudi);
  }, [aperto]);

  const voce = 'h-12 px-3.5 lg:px-4 rounded-2xl font-semibold text-base lg:text-[17px] active:scale-95 transition whitespace-nowrap';

  return (
    <header className="shrink-0 h-[68px] px-4 lg:px-5 flex items-center gap-1 bg-surface border-b border-surface-light">
      <Sun size={28} strokeWidth={1.8} className="text-gold mr-2 lg:mr-3 shrink-0" aria-label="Il Girasole" />
      <nav aria-label="Sezioni" className="flex items-center gap-1">
        <button aria-current="page" className={`${voce} bg-surface-light text-white`}>Sala</button>
        {SEZIONI.map(s => (
          <button key={s.path} onClick={() => navigate(s.path)} className={`${voce} text-gray-400`}>{s.nome}</button>
        ))}
        <div ref={menuRef} className="relative">
          <button onClick={() => setAperto(a => !a)} aria-expanded={aperto} className={`${voce} relative ${aperto ? 'bg-surface-light text-white' : 'text-gray-400'}`}>
            Altro
            {daLeggere > 0 && <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-emerald-500 text-black text-sm font-bold">{daLeggere > 99 ? '99+' : daLeggere}</span>}
          </button>
          {aperto && (
            <div className="absolute top-full right-0 lg:right-auto lg:left-0 mt-2 z-50 w-[340px] p-2 grid grid-cols-2 gap-1 rounded-3xl bg-surface border border-surface-light shadow-2xl">
              {ALTRO.map(({ nome, path, icona: Icona }) => (
                <button key={path} onClick={() => navigate(path)} className="min-h-12 px-3 rounded-2xl flex items-center gap-2.5 text-left text-[15px] font-semibold text-gray-200 active:bg-surface-light">
                  <Icona size={18} className="text-gray-400 shrink-0" /> <span className="flex-1">{nome}</span>
                  {path === '/whatsapp' && daLeggere > 0 && <span className="text-[13px] font-bold text-emerald-400">{daLeggere}</span>}
                  {path === '/cassa' && senzaZ && <span className="w-2.5 h-2.5 rounded-full bg-red-500" title="Chiusura Z di oggi non segnata" />}
                </button>
              ))}
              <button onClick={() => { setAperto(false); setNovita(true); }} className="min-h-12 px-3 rounded-2xl flex items-center gap-2.5 text-left text-[15px] font-semibold text-gray-200 active:bg-surface-light">
                <Info size={18} className="text-gray-400" /> Novità
              </button>
              <a href={GUIDA} target="_blank" rel="noopener noreferrer" onClick={() => setAperto(false)} className="min-h-12 px-3 rounded-2xl flex items-center gap-2.5 text-left text-[15px] font-semibold text-gray-200 active:bg-surface-light">
                <CircleHelp size={18} className="text-gray-400" /> Guida
              </a>
              <button
                onClick={async () => { setAperto(false); if (await confirm({ title: 'Uscita', message: 'Uscire? Dovrai reinserire il PIN.' })) staffLogout(); }}
                className="min-h-12 px-3 rounded-2xl flex items-center gap-2.5 text-left text-[15px] font-semibold text-rose-300 active:bg-surface-light"
              >
                <LogOut size={18} /> Esci
              </button>
            </div>
          )}
        </div>
      </nav>
      <div className="ml-auto flex items-center gap-3 shrink-0">
        {/* In verticale non c'è spazio: resta la voce in Altro */}
        <span className="hidden lg:block"><PulsanteGuida /></span>
        <PrinterStatusBadge />
        <SyncStatusIndicator />
        <span className="text-xl lg:text-2xl font-bold text-white tabular-nums">{now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <ChangelogModal isOpen={novita} onClose={() => setNovita(false)} />
    </header>
  );
}
