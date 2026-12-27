import { useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Order } from '../types/entities';
import { MOCK_ORDERS } from '../lib/MockData';
import Foglio from './cameriere/Foglio';
import { Vuoto } from './gestione/Pezzi';
import { btnOro, euro } from './sala/ui';

type Props = {
  open: boolean;
  onClose: () => void;
  variant: 'day' | 'table' | 'suspended';
  /** Richiesto se variant === 'table' */
  tableName?: string | null;
  onSelect?: (order: Order) => void;
};

function startOfTodayISO(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export default function BillsHistoryModal({ open, onClose, variant, tableName, onSelect }: Props) {
  const [rows, setRows] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;

    async function load() {
      if (IS_DEMO_MODE) {
        // In demo mode, load suspended bills from MOCK_ORDERS
        const mockPending = MOCK_ORDERS.filter(o => o.status === 'IN_ATTESA');
        setRows(mockPending);
        return;
      }
      if (!supabase) {
        setRows([]);
        return;
      }
      setLoading(true);
      try {
        if (variant === 'suspended') {
          const { data } = await supabase
            .from('ordini')
            .select('*')
            .eq('status', 'IN_ATTESA')
            .order('created_at', { ascending: false });
          setRows((data as Order[]) || []);
        } else if (variant === 'day') {
          const { data } = await supabase
            .from('ordini')
            .select('*')
            .gte('created_at', startOfTodayISO())
            .in('status', ['COMPLETATO', 'IN_ATTESA'])
            .order('created_at', { ascending: false });
          setRows((data as Order[]) || []);
        } else {
          const name = tableName?.trim();
          if (!name) {
            setRows([]);
            return;
          }
          const { data } = await supabase
            .from('ordini')
            .select('*')
            .eq('nome_cliente', name)
            .in('status', ['COMPLETATO', 'IN_ATTESA'])
            .order('created_at', { ascending: false })
            .limit(80);
          setRows((data as Order[]) || []);
        }
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [open, variant, tableName]);

  if (!open) return null;

  const titolo = variant === 'day' ? 'Conti di oggi' : variant === 'table' ? `Conti di ${tableName || 'questo tavolo'}` : 'Conti in sospeso';
  const quando = (o: Order) => new Date(o.created_at).toLocaleString('it-IT', { ...(variant === 'day' ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' });

  return (
    <Foglio titolo={titolo} sotto={loading || rows.length === 0 ? undefined : `${rows.length} ${rows.length === 1 ? 'conto' : 'conti'}`} onChiudi={onClose} centrato largo>
      {loading ? (
        <div className="py-16 flex justify-center"><div className="w-10 h-10 border-4 border-gold border-t-transparent rounded-full animate-spin" /></div>
      ) : rows.length === 0 ? (
        <Vuoto icona={<Receipt size={36} />} titolo="Nessun conto" />
      ) : (
        <ul className="divide-y divide-surface-light">
          {rows.map(o => {
            const aperto = o.status === 'IN_ATTESA';
            const voci = o.carrello?.length ?? 0;
            return (
              <li key={o.id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="flex-1 min-w-[150px]">
                  <span className="block text-[17px] font-semibold leading-tight break-words">{o.nome_cliente}</span>
                  <span className="block text-[15px] text-gray-400">{quando(o)}{o.tipo === 'asporto' && `, ritiro alle ${o.orario_ritiro?.slice(0, 5)}`}, {voci} {voci === 1 ? 'voce' : 'voci'}</span>
                </span>
                <span className="text-right">
                  <span className="block text-xl font-bold tabular-nums">{euro(Number(o.totale))}</span>
                  <span className={`block text-[15px] font-medium ${aperto ? 'text-amber-300' : 'text-emerald-300'}`}>{aperto ? 'In sospeso' : 'Chiuso'}</span>
                </span>
                {aperto && onSelect && <button onClick={() => onSelect(o)} className={`${btnOro} h-12 px-5`}>Riprendi</button>}
              </li>
            );
          })}
        </ul>
      )}
    </Foglio>
  );
}
