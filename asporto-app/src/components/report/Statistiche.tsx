import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { Order } from '../../types/entities';
import { riquadro } from '../gestione/stile';
import { euro } from '../sala/ui';
import type { Statistiche as Numeri, WeekComparison } from './calcolo';

function Riquadro({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <section className={`${riquadro} p-4 sm:p-5 min-w-0`}>
      <h2 className="mb-3 text-lg font-bold">{titolo}</h2>
      {children}
    </section>
  );
}

function Numero({ nome, valore, tono = 'text-white' }: { nome: string; valore: string; tono?: string }) {
  return (
    <div className={`${riquadro} px-4 py-3.5`}>
      <p className="text-[15px] font-medium text-gray-300">{nome}</p>
      <p className={`mt-0.5 text-[26px] sm:text-3xl font-bold tabular-nums ${tono}`}>{valore}</p>
    </div>
  );
}

/** Quanto è cambiato rispetto a prima. Senza un "prima" non si mostra. */
function Differenza({ ora, prima }: { ora: number; prima: number }) {
  if (prima <= 0) return null;
  const delta = ((ora - prima) / prima) * 100;
  const [Icona, tono, verso] = delta > 0.5 ? [ArrowUpRight, 'bg-[#123B2E] text-[#6EE7B7]', 'in più'] as const
    : delta < -0.5 ? [ArrowDownRight, 'bg-[#4A1717] text-[#FCA5A5]', 'in meno'] as const
    : [Minus, 'bg-surface-light text-gray-200', ''] as const;
  return (
    <span className={`h-8 px-2.5 rounded-xl inline-flex items-center gap-1 text-[15px] font-semibold tabular-nums ${tono}`}>
      <Icona size={17} aria-hidden /> {Math.abs(delta).toFixed(0)}%<span className="sr-only"> {verso}</span>
    </span>
  );
}

function Confronto({ nome, ora, prima, testo }: { nome: string; ora: number; prima: number; testo: (n: number) => string }) {
  return (
    <div>
      <p className="text-[15px] font-medium text-gray-300">{nome}</p>
      <p className="mt-0.5 flex items-center gap-2.5 text-2xl font-bold tabular-nums">{testo(ora)} <Differenza ora={ora} prima={prima} /></p>
      <p className="text-[15px] text-gray-400">{testo(prima)} nei 7 giorni prima</p>
    </div>
  );
}

/** Una riga del grafico: nome, barra lunga quanto `parte` (0-1), importo. */
function Barra({ nome, parte, importo, nota }: { nome: string; parte: number; importo: number; nota: string }) {
  return (
    <li>
      <div className="flex items-baseline gap-3 text-base">
        <span className="flex-1 min-w-0 truncate font-semibold">{nome}</span>
        <span className="shrink-0 text-[15px] text-gray-400">{nota}</span>
        <span className="w-24 shrink-0 text-right font-bold tabular-nums">{euro(importo)}</span>
      </div>
      <div className="mt-1.5 h-2.5 rounded-full bg-charcoal overflow-hidden"><div className="h-full rounded-full bg-gold" style={{ width: `${parte * 100}%` }} /></div>
    </li>
  );
}

const VUOTO = <p className="py-4 text-gray-400">Ancora nessuna vendita.</p>;
const quanti = (n: number, uno: string, tanti: string) => `${n} ${n === 1 ? uno : tanti}`;

export default function Statistiche({ stats, orders, settimane, conGiorno, onChiudiGiornata }: {
  stats: Numeri; orders: Order[]; settimane: WeekComparison | null;
  /** Gli ordini recenti sono di più giorni: accanto all'ora serve la data */
  conGiorno: boolean;
  onChiudiGiornata?: () => void;
}) {
  const oraMigliore = Math.max(...stats.hourlyStats.map(h => h.revenue), 1);
  const categoriaMigliore = stats.categoryStats[0]?.revenue || 1;
  const quando = (o: Order) => new Date(o.created_at).toLocaleString('it-IT', { ...(conGiorno ? { day: 'numeric', month: 'short' } : {}), hour: '2-digit', minute: '2-digit' });
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Numero nome="Incasso" valore={euro(stats.totalRevenue)} tono="text-gold" />
        <Numero nome="Ordini completati" valore={String(stats.totalOrders)} />
        <Numero nome="In media a ordine" valore={euro(stats.avgOrder)} />
        <Numero nome="Ordini in attesa" valore={String(stats.pendingCount)} tono={stats.pendingCount ? 'text-amber-300' : undefined} />
      </div>

      {settimane && (settimane.thisWeek.count > 0 || settimane.lastWeek.count > 0) && (
        <Riquadro titolo="Ultimi 7 giorni">
          <div className="grid sm:grid-cols-2 gap-4">
            <Confronto nome="Incasso" ora={settimane.thisWeek.revenue} prima={settimane.lastWeek.revenue} testo={euro} />
            <Confronto nome="Ordini" ora={settimane.thisWeek.count} prima={settimane.lastWeek.count} testo={String} />
          </div>
        </Riquadro>
      )}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Riquadro titolo="Per ora">
          {stats.hourlyStats.length === 0 ? VUOTO : (
            <ul className="flex flex-col gap-3">
              {stats.hourlyStats.map(h => <Barra key={h.hour} nome={`${String(h.hour).padStart(2, '0')}:00`} parte={h.revenue / oraMigliore} importo={h.revenue} nota={quanti(h.count, 'ordine', 'ordini')} />)}
            </ul>
          )}
        </Riquadro>
        <Riquadro titolo="Per categoria">
          {stats.categoryStats.length === 0 ? VUOTO : (
            <ul className="flex flex-col gap-3">
              {stats.categoryStats.map(c => <Barra key={c.name} nome={c.name} parte={c.revenue / categoriaMigliore} importo={c.revenue} nota={quanti(c.count, 'pezzo', 'pezzi')} />)}
            </ul>
          )}
        </Riquadro>
        <Riquadro titolo="Piatti che incassano di più">
          {stats.topProducts.length === 0 ? VUOTO : (
            <ol className="divide-y divide-surface-light">
              {stats.topProducts.map((p, i) => (
                <li key={p.name} className="py-2.5 flex items-center gap-3">
                  <span className="w-7 shrink-0 text-lg font-bold text-gold tabular-nums">{i + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-base font-semibold break-words">{p.name}</span>
                    <span className="block text-[15px] text-gray-400">{quanti(p.count, 'venduto', 'venduti')}</span>
                  </span>
                  <span className="shrink-0 text-base font-bold tabular-nums">{euro(p.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Riquadro>
        <Riquadro titolo="Ultimi ordini">
          {orders.length === 0 ? VUOTO : (
            <ul className="divide-y divide-surface-light">
              {orders.slice(0, 20).map(o => (
                <li key={o.id} className="py-2.5 flex items-center gap-3">
                  <span className="flex-1 min-w-0">
                    <span className="block text-base font-semibold break-words">{o.nome_cliente}</span>
                    <span className="block text-[15px] text-gray-400">{quando(o)}, {quanti(o.carrello?.reduce((s, i) => s + i.quantity, 0) || 0, 'pezzo', 'pezzi')}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-bold tabular-nums">{euro(o.totale)}</span>
                    <span className={`block text-[15px] font-medium ${o.status === 'COMPLETATO' ? 'text-emerald-300' : 'text-amber-300'}`}>{o.status === 'COMPLETATO' ? 'Completato' : 'In attesa'}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Riquadro>
      </div>

      {onChiudiGiornata && (
        <section className={`${riquadro} p-4 sm:p-5 flex flex-wrap items-center gap-4`}>
          <div className="flex-1 min-w-[220px]">
            <h2 className="text-lg font-bold">Chiusura della giornata</h2>
            <p className="text-[15px] text-gray-300">Completa gli ordini in attesa e libera tutti i tavoli occupati.</p>
          </div>
          <button onClick={onChiudiGiornata} className="h-[52px] px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97] max-sm:w-full">Chiudi giornata</button>
        </section>
      )}
    </>
  );
}
