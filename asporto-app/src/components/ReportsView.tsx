import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCurrentUser, getDefaultRouteForRole } from '../lib/staffAuth';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Order } from '../types/entities';
import { MOCK_ORDERS } from '../lib/MockData';
import { BarChart3, FileText, ScrollText, Users } from 'lucide-react';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import RegistroSection from './admin/RegistroSection';
import { Schede, Testata } from './gestione/Pezzi';
import { btnTesta, scelta } from './gestione/stile';
import { calcola, type WeekComparison } from './report/calcolo';
import Statistiche from './report/Statistiche';
import TurniMensili from './report/TurniMensili';
import { euro } from './sala/ui';

type Period = 'today' | 'week' | 'month';
const PERIODI: { id: Period; nome: string }[] = [
  { id: 'today', nome: 'Oggi' },
  { id: 'week', nome: 'Ultimi 7 giorni' },
  { id: 'month', nome: 'Ultimi 30 giorni' },
];
const SCHEDE = [
  { id: 'stats' as const, nome: 'Vendite', icona: <BarChart3 size={18} /> },
  { id: 'turni' as const, nome: 'Turni', icona: <Users size={18} /> },
  { id: 'registro' as const, nome: 'Registro', icona: <ScrollText size={18} /> },
];

export default function ReportsView({ onNavigateHome }: { onNavigateHome?: () => void } = {}) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  useEffect(() => {
    const user = getCurrentUser();
    if (user && user.role !== 'admin') {
      navigate(getDefaultRouteForRole(user.role), { replace: true });
    }
  }, []);
  const [orders, setOrders] = useState<Order[]>([]);
  const [period, setPeriod] = useState<Period>('today');
  const [loading, setLoading] = useState(true);
  const [weekComparison, setWeekComparison] = useState<WeekComparison | null>(null);
  const [categorie, setCategorie] = useState<ReadonlyMap<string, string>>(new Map());
  const [view, setView] = useState<'stats' | 'turni' | 'registro'>('stats');

  async function fetchOrders() {
    if (IS_DEMO_MODE) {
      setOrders(MOCK_ORDERS);
      setLoading(false);
      return;
    }
    if (!supabase) { setLoading(false); return; }
    const now = new Date();
    let startDate: string;
    if (period === 'today') {
      const localMidnight = new Date(now);
      localMidnight.setHours(0, 0, 0, 0);
      startDate = localMidnight.toISOString();
    } else if (period === 'week') {
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      startDate = weekAgo.toISOString();
    } else {
      const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      startDate = monthAgo.toISOString();
    }
    const { data } = await supabase.from('ordini').select('*').gte('created_at', startDate).order('created_at', { ascending: false });
    if (data) setOrders(data);
    setLoading(false);
  }

  useEffect(() => {
    setLoading(true);
    void fetchOrders();
  }, [period]);

  async function fetchWeekComparison() {
    if (IS_DEMO_MODE || !supabase) return;
    const now = new Date();
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const { data } = await supabase.from('ordini').select('created_at, totale, status').gte('created_at', twoWeeksAgo.toISOString());
    if (!data) return;
    const oneWeekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const acc: WeekComparison = { thisWeek: { revenue: 0, count: 0 }, lastWeek: { revenue: 0, count: 0 } };
    data.forEach((o: { created_at: string; totale: number; status: string }) => {
      if (o.status !== 'COMPLETATO') return;
      const t = new Date(o.created_at).getTime();
      const bucket = t >= oneWeekAgo ? acc.thisWeek : acc.lastWeek;
      bucket.revenue += o.totale;
      bucket.count += 1;
    });
    setWeekComparison(acc);
  }

  async function fetchCategorie() {
    if (IS_DEMO_MODE || !supabase) return;
    const { data } = await supabase.from('prodotti').select('nome, categoria');
    if (data) setCategorie(new Map((data as { nome: string; categoria: string }[]).map(p => [p.nome, p.categoria])));
  }

  useEffect(() => { void fetchWeekComparison(); void fetchCategorie(); }, []);

  const stats = useMemo(() => calcola(orders, categorie), [orders, categorie]);

  async function chiudiGiornata() {
    const pronto = await confirm({ title: 'Hai fatto il backup?', message: 'Prima di chiudere la giornata conviene farlo, da Impostazioni.', confirmLabel: 'Continua', cancelLabel: 'Annulla' });
    if (!pronto) return;
    const ok = await confirm({
      title: 'Chiudere la giornata?',
      message: `${stats.totalOrders} ordini completati, ${euro(stats.totalRevenue)} di incasso.\n\nGli ordini in attesa diventano completati e tutti i tavoli occupati si liberano.`,
      confirmLabel: 'Chiudi giornata', destructive: true,
    });
    if (!ok) return;
    if (!supabase) { addToast({ type: 'warning', title: 'Modalità demo', message: 'Nessuna azione eseguita' }); return; }
    await supabase.from('ordini').update({ status: 'COMPLETATO' }).eq('status', 'IN_ATTESA');
    const { error } = await supabase.from('tavoli').update({ status: 'LIBERO' }).eq('status', 'OCCUPATO');
    if (error) { addToast({ type: 'error', title: 'Errore', message: error.message }); return; }
    addToast({ type: 'success', title: 'Giornata chiusa', message: `${euro(stats.totalRevenue)} di incasso, ${stats.totalOrders} ordini. Tavoli liberati.` });
    void fetchOrders();
  }

  return (
    <div className="h-dvh bg-charcoal text-white p-4 sm:p-5 flex flex-col gap-4">
      <Testata titolo="Report" onIndietro={() => (onNavigateHome ? onNavigateHome() : navigate('/'))}>
        {!IS_DEMO_MODE && <button onClick={() => navigate('/fatture')} aria-label="Fatture" className={`${btnTesta} sm:w-auto sm:px-4 gap-2 font-semibold`}><FileText size={20} /><span className="hidden sm:inline">Fatture</span></button>}
      </Testata>
      <Schede voci={SCHEDE} attiva={view} onScegli={setView} />
      <main className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {view === 'registro' && <RegistroSection />}
        {view === 'turni' && <TurniMensili />}
        {view === 'stats' && (
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex gap-2 overflow-x-auto hide-scrollbar">
              {PERIODI.map(p => <button key={p.id} onClick={() => setPeriod(p.id)} aria-pressed={period === p.id} className={scelta(period === p.id)}>{p.nome}</button>)}
            </div>
            {loading ? (
              <div className="py-20 flex justify-center"><div className="w-12 h-12 border-2 border-gold/30 border-t-gold rounded-full animate-spin" /></div>
            ) : (
              <Statistiche stats={stats} orders={orders} settimane={weekComparison} conGiorno={period !== 'today'} onChiudiGiornata={period === 'today' ? () => void chiudiGiornata() : undefined} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
