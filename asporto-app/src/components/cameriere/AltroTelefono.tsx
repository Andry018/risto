import type { ReactNode } from 'react';
import { BarChart3, CalendarClock, ChefHat, Info, LogOut, Package, Receipt, Settings, ShieldCheck, ShoppingBag } from 'lucide-react';
import type { StaffUser } from '../../lib/staffAuth';
import PulsanteGuida from '../PulsanteGuida';

interface Riquadro { nome: string; info: string; icona: ReactNode; stile: string; vai: () => void }

export default function AltroTelefono({ user, turno, inCoda, onTurno, onConti, onAsporto, onNovita, onEsci, onVai }: {
  user: StaffUser | null; turno: string; inCoda: number;
  onTurno: () => void; onConti: () => void; onAsporto?: () => void; onNovita: () => void; onEsci: () => void; onVai: (path: string) => void;
}) {
  const admin = !user || user.role === 'admin';
  const cucina = admin || user?.role === 'kitchen';
  const riquadri: Riquadro[] = [
    ...(user ? [{ nome: 'Il mio turno', info: turno, icona: <CalendarClock size={28} />, stile: 'bg-[#123B2E] text-[#6EE7B7]', vai: onTurno }] : []),
    ...(onAsporto ? [{ nome: 'Nuovo asporto', info: 'Ordine da ritirare', icona: <ShoppingBag size={28} />, stile: 'bg-[#42260F] text-[#FDBA74]', vai: onAsporto }] : []),
    { nome: 'Conti di oggi', info: 'Aperti e chiusi', icona: <Receipt size={28} />, stile: 'bg-[#43330D] text-[#FCD34D]', vai: onConti },
    ...(cucina ? [
      { nome: 'Cucina', info: 'Piatti esauriti', icona: <ChefHat size={28} />, stile: 'bg-[#123449] text-[#7DD3FC]', vai: () => onVai('/kitchen') },
      { nome: 'Magazzino', info: 'Scorte e carichi', icona: <Package size={28} />, stile: 'bg-[#42260F] text-[#FDBA74]', vai: () => onVai('/magazzino') },
      { nome: 'HACCP', info: 'Etichette', icona: <ShieldCheck size={28} />, stile: 'bg-[#16351F] text-[#86EFAC]', vai: () => onVai('/haccp') },
    ] : []),
    ...(admin ? [
      { nome: 'Report', info: 'Incassi', icona: <BarChart3 size={28} />, stile: 'bg-[#3F1A47] text-[#F0ABFC]', vai: () => onVai('/reports') },
      { nome: 'Impostazioni', info: 'Solo admin', icona: <Settings size={28} />, stile: 'bg-surface-light text-gray-300', vai: () => onVai('/settings') },
    ] : []),
    { nome: 'Novità', info: 'Cosa è cambiato', icona: <Info size={28} />, stile: 'bg-surface-light text-gray-300', vai: onNovita },
    { nome: 'Esci', info: 'Cambia operatore', icona: <LogOut size={28} />, stile: 'bg-[#4A1717] text-[#FCA5A5]', vai: onEsci },
  ];
  return (
    <>
      <header className="shrink-0 px-4 pt-4 pb-3.5 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <h1 className="text-[26px] font-bold leading-tight">{user ? `Ciao, ${user.name}` : 'Altro'}</h1>
          <p className="text-[15px] font-medium text-gold">Turno: {turno.toLowerCase()}{inCoda > 0 ? `, ${inCoda} ${inCoda === 1 ? 'modifica' : 'modifiche'} in attesa di rete` : ''}</p>
        </div>
        <PulsanteGuida />
      </header>
      <main data-scorre className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
        <div className="grid grid-cols-2 gap-2.5">
          {riquadri.map(r => (
            <button key={r.nome} onClick={r.vai} className={`min-h-[104px] p-3.5 rounded-[20px] flex flex-col justify-between gap-2 text-left active:scale-[0.97] transition ${r.stile}`}>
              {r.icona}
              <span className="text-[17px] font-bold leading-tight text-white">{r.nome}<span className="block text-sm font-medium text-gray-300">{r.info}</span></span>
            </button>
          ))}
        </div>
      </main>
    </>
  );
}
