import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { toLocalISODate } from '../../lib/dateUtils';
import { euro } from '../sala/ui';
import { useToast } from '../Toast';

interface Voce {
  id: number;
  created_at: string;
  ordine_id: string;
  nome: string;
  azione: string;
  dettaglio: string;
  importo: number | null;
  operatore: string;
}

const AZIONI: Record<string, { label: string; cls: string }> = {
  aperto:     { label: 'Conto aperto', cls: 'text-sky-300' },
  venduto:    { label: 'Vendita', cls: 'text-emerald-400' },
  piatti:     { label: 'Piatti', cls: 'text-gray-200' },
  spostato:   { label: 'Spostato', cls: 'text-gray-200' },
  sconto:     { label: 'Sconto', cls: 'text-amber-300' },
  pagamento:  { label: 'Pagamento', cls: 'text-emerald-400' },
  chiuso:     { label: 'Conto chiuso', cls: 'text-emerald-400' },
  riaperto:   { label: 'Conto riaperto', cls: 'text-amber-300' },
  cancellato: { label: 'Comanda cancellata', cls: 'text-rose-400' },
};
const FILTRI = [
  { id: 'tutto', label: 'Tutto', azioni: null },
  { id: 'cancellati', label: 'Cancellate', azioni: ['cancellato'] },
  { id: 'sconti', label: 'Sconti', azioni: ['sconto'] },
  { id: 'soldi', label: 'Incassi', azioni: ['pagamento', 'chiuso', 'venduto'] },
] as const;
const MAX = 500;
const PASSO = 'w-12 h-12 rounded-2xl border border-surface-light bg-surface text-gray-300 flex items-center justify-center disabled:opacity-30 active:scale-95';

const giorno = (day: string, delta = 0) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + delta); };

/** Registro dei conti: chi ha aperto, cambiato, scontato, chiuso o cancellato. Lo scrive il database. */
export default function RegistroSection() {
  const { addToast } = useToast();
  const [day, setDay] = useState(() => toLocalISODate());
  const [filtro, setFiltro] = useState<(typeof FILTRI)[number]['id']>('tutto');
  const [chi, setChi] = useState('');
  const [voci, setVoci] = useState<Voce[]>([]);
  const [caricamento, setCaricamento] = useState(true);

  const carica = useCallback(async () => {
    if (!supabase) { setCaricamento(false); return; }
    setCaricamento(true);
    const { data, error } = await supabase.from('ordini_registro').select('*')
      .gte('created_at', giorno(day).toISOString()).lt('created_at', giorno(day, 1).toISOString())
      .order('id', { ascending: false }).limit(MAX);
    setCaricamento(false);
    if (error) { addToast({ type: 'error', title: 'Registro non letto', message: 'Controlla la connessione e riprova.' }); return; }
    setVoci(data as Voce[]);
  }, [day, addToast]);
  useEffect(() => { void carica(); }, [carica]);

  const oggi = day === toLocalISODate();
  const azioni: readonly string[] | null = FILTRI.find(f => f.id === filtro)!.azioni;
  const persone = [...new Set(voci.map(v => v.operatore))].sort();
  const righe = voci.filter(v => (!azioni || azioni.includes(v.azione)) && (!chi || v.operatore === chi));

  return (
    <section className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={() => setDay(toLocalISODate(giorno(day, -1)))} aria-label="Giorno precedente" className={PASSO}><ChevronLeft size={20} /></button>
        <p className="flex-1 text-center text-lg font-semibold text-white">{oggi ? 'Oggi' : giorno(day).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <button onClick={() => setDay(toLocalISODate(giorno(day, 1)))} disabled={oggi} aria-label="Giorno successivo" className={PASSO}><ChevronRight size={20} /></button>
        <button onClick={() => void carica()} aria-label="Aggiorna" className={PASSO}><RefreshCw size={18} className={caricamento ? 'animate-spin' : ''} /></button>
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTRI.map(f => (
          <button key={f.id} onClick={() => setFiltro(f.id)} aria-pressed={filtro === f.id}
            className={`h-11 px-4 rounded-2xl border font-semibold text-[15px] active:scale-95 ${filtro === f.id ? 'bg-white border-white text-black' : 'bg-surface border-surface-light text-gray-300'}`}>{f.label}</button>
        ))}
        {persone.length > 1 && (
          <select value={persone.includes(chi) ? chi : ''} onChange={e => setChi(e.target.value)} aria-label="Operatore"
            className="h-11 px-3 rounded-2xl border border-surface-light bg-surface text-gray-200 text-[15px]">
            <option value="">Tutti</option>
            {persone.map(p => <option key={p}>{p}</option>)}
          </select>
        )}
      </div>
      <ul className="rounded-2xl border border-surface-light bg-surface divide-y divide-surface-light">
        {righe.length === 0 && <li className="p-6 text-center text-gray-400">{caricamento ? 'Carico…' : 'Niente da mostrare.'}</li>}
        {righe.map(v => (
          <li key={v.id} className="px-4 py-3 flex gap-3">
            <span className="w-12 shrink-0 text-gray-400 tabular-nums">{new Date(v.created_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-white font-semibold">{v.nome} <span className={`font-medium ${AZIONI[v.azione]?.cls ?? ''}`}>{AZIONI[v.azione]?.label ?? v.azione}</span></span>
              {v.dettaglio && <span className="block text-[15px] text-gray-300 break-words">{v.dettaglio}</span>}
              <span className="block text-sm text-gray-400">{v.operatore}</span>
            </span>
            {v.importo !== null && <span className="shrink-0 text-gray-200 tabular-nums">{euro(Number(v.importo))}</span>}
          </li>
        ))}
      </ul>
      {voci.length === MAX && <p className="text-center text-sm text-gray-400">Si vedono le ultime {MAX} voci del giorno.</p>}
    </section>
  );
}
