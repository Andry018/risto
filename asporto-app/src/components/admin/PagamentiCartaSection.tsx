import { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, CreditCard } from 'lucide-react';
import { useConfirm } from '../ConfirmModal';
import { useToast } from '../Toast';
import { SceltaGiorno, Vuoto } from '../gestione/Pezzi';
import { euro } from '../sala/ui';
import { toLocalISODate } from '../../lib/dateUtils';
import { reverseCardPayment } from '../../lib/ecrAgent';
import {
  fetchCardPayments, markReversed, resolveUnknown,
  type CardPayment, type CardPaymentOutcome,
} from '../../lib/cardPayments';

const OUTCOME_STYLE: Record<CardPaymentOutcome, { label: string; cls: string }> = {
  APPROVATO:    { label: 'Passato',       cls: 'bg-[#123B2E] text-[#6EE7B7]' },
  RIFIUTATO:    { label: 'Rifiutato',     cls: 'bg-[#4A1717] text-[#FCA5A5]' },
  NON_ESEGUITO: { label: 'Non passato',   cls: 'bg-surface-light text-white' },
  SCONOSCIUTO:  { label: 'Da verificare', cls: 'bg-[#43330D] text-[#FCD34D]' },
};
const AZIONE = 'h-12 px-5 rounded-2xl text-base font-semibold active:scale-[0.97] transition disabled:opacity-40';

const time = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

export default function PagamentiCartaSection() {
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  const [day, setDay] = useState(() => toLocalISODate());
  const [rows, setRows] = useState<CardPayment[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await fetchCardPayments(day));
    } catch (e) {
      addToast({ type: 'error', title: 'Registro carte', message: e instanceof Error ? e.message : 'Caricamento fallito' });
    } finally {
      setLoading(false);
    }
  }, [day, addToast]);

  useEffect(() => { void load(); }, [load]);

  const isToday = day === toLocalISODate();
  const approved = rows.filter(r => r.esito === 'APPROVATO' && !r.stornato_at);
  const total = approved.reduce((s, r) => s + r.importo, 0);
  const unknown = rows.filter(r => r.esito === 'SCONOSCIUTO');
  const reversedCount = rows.filter(r => r.stornato_at).length;

  // Lo storno ECR ('S') vale per l'ULTIMA transazione del terminale: solo la riga più recente
  // con STAN, se approvata, non stornata e di oggi
  const lastWithStan = rows.find(r => r.stan);
  const reversibleId = isToday && lastWithStan?.esito === 'APPROVATO' && !lastWithStan.stornato_at ? lastWithStan.id : null;

  async function run(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    try { await fn(); await load(); }
    catch (e) { addToast({ type: 'error', title: 'Errore', message: e instanceof Error ? e.message : 'Operazione fallita' }); }
    finally { setBusyId(null); }
  }

  async function handleEcrReversal(r: CardPayment) {
    const ok = await confirm({
      title: 'Stornare il pagamento?',
      message: `${euro(r.importo)}, ${r.riferimento}, delle ${time(r.created_at)}. I soldi tornano sulla carta del cliente.`,
      confirmLabel: 'Storna',
      destructive: true,
    });
    if (!ok) return;
    await run(r.id, async () => {
      const res = await reverseCardPayment(r.stan!);
      if (!res.ok) throw new Error(`${res.error || 'Storno rifiutato'}. Se serve, stornalo dal POS e poi tocca "Segna stornato".`);
      await markReversed(r.id, 'ECR');
      addToast({ type: 'success', title: 'Stornato', message: `${euro(r.importo)} restituiti` });
    });
  }

  async function handleManualReversal(r: CardPayment) {
    const ok = await confirm({
      title: 'Segnare come stornato?',
      message: `Fallo solo dopo aver stornato ${euro(r.importo)} (${r.riferimento}, ${time(r.created_at)}) sul POS: qui viene solo registrato.`,
      confirmLabel: 'Segna stornato',
    });
    if (ok) await run(r.id, () => markReversed(r.id, 'MANUALE', 'Stornato dal terminale'));
  }

  async function handleResolve(r: CardPayment, esito: 'APPROVATO' | 'NON_ESEGUITO') {
    const ok = await confirm({
      title: esito === 'APPROVATO' ? 'Il pagamento era passato?' : 'Il pagamento non era passato?',
      message: `${euro(r.importo)}, ${r.riferimento}, delle ${time(r.created_at)}. Controlla sul POS prima di confermare.`,
      confirmLabel: 'Conferma',
    });
    if (ok) await run(r.id, () => resolveUnknown(r.id, esito));
  }

  return (
    <section className="w-full max-w-3xl mx-auto flex flex-col gap-3">
      <h2 className="text-2xl font-bold">Pagamenti con carta</h2>
      <SceltaGiorno giorno={day} carica={loading} onCambia={setDay} onAggiorna={() => void load()} />

      {/* Da confrontare con il rapporto totali del POS */}
      <div className="p-4 rounded-[20px] bg-surface flex items-end justify-between gap-3">
        <p><span className="block text-[15px] text-gray-300">Incassato con carta</span><span className="text-4xl font-bold leading-none tabular-nums">{euro(total)}</span></p>
        <p className="text-base text-gray-300 text-right">{approved.length} {approved.length === 1 ? 'pagamento' : 'pagamenti'}{reversedCount > 0 && <span className="block">{reversedCount} {reversedCount === 1 ? 'stornato' : 'stornati'}</span>}</p>
      </div>

      {unknown.length > 0 && (
        <p className="p-4 rounded-[20px] bg-[#43330D] text-[#FCD34D] text-base font-semibold flex items-start gap-3">
          <AlertTriangle size={22} className="shrink-0" />
          {unknown.length === 1 ? 'Un pagamento è da verificare' : `${unknown.length} pagamenti sono da verificare`}: guarda sul rapporto del POS se {unknown.length === 1 ? 'è passato' : 'sono passati'} e segnalo qui sotto.
        </p>
      )}

      {rows.length === 0 && <Vuoto icona={<CreditCard size={36} />} titolo={loading ? 'Carico…' : 'Nessun pagamento con carta'} />}
      <ul className="flex flex-col gap-2.5">
        {rows.map(r => {
          const esito = r.stornato_at ? { label: 'Stornato', cls: 'bg-surface-light text-white' } : OUTCOME_STYLE[r.esito];
          const busy = busyId === r.id;
          return (
            <li key={r.id} className="p-4 rounded-[20px] bg-surface flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold leading-tight break-words">{r.riferimento}{r.quota ? `, quota ${r.quota}` : ''}</h3>
                  <p className="text-[15px] text-gray-300">{time(r.created_at)}{r.operatore && `, ${r.operatore}`}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-xl font-bold tabular-nums leading-tight ${r.stornato_at ? 'line-through text-gray-400' : ''}`}>{euro(r.importo)}</p>
                  <span className={`mt-1 inline-block px-2.5 py-0.5 rounded-lg text-[15px] font-semibold ${esito.cls}`}>{esito.label}</span>
                </div>
              </div>
              <div className="text-[15px] text-gray-400 break-words">
                {(r.stan || r.auth_code) && <p>{r.stan && `STAN ${r.stan}`}{r.stan && r.auth_code && ', '}{r.auth_code && `autorizzazione ${r.auth_code}`}</p>}
                {r.recuperato && <p>Esito recuperato dal POS dopo una risposta persa.</p>}
                {r.errore && <p>{r.errore}</p>}
                {r.stornato_at && <p>Stornato {r.storno_tipo === 'ECR' ? 'da qui' : 'dal POS'} alle {time(r.stornato_at)}{r.storno_operatore && `, ${r.storno_operatore}`}</p>}
              </div>
              {!r.stornato_at && (r.esito === 'APPROVATO' || r.esito === 'SCONOSCIUTO') && (
                <div className="flex flex-wrap gap-2">
                  {r.id === reversibleId && <button onClick={() => void handleEcrReversal(r)} disabled={busy} className={`${AZIONE} bg-[#4A1717] text-[#FCA5A5]`}>{busy ? 'Attendi…' : 'Storna'}</button>}
                  {r.esito === 'APPROVATO' && <button onClick={() => void handleManualReversal(r)} disabled={busy} className={`${AZIONE} bg-surface-light`}>Segna stornato</button>}
                  {r.esito === 'SCONOSCIUTO' && <>
                    <button onClick={() => void handleResolve(r, 'APPROVATO')} disabled={busy} className={`${AZIONE} bg-[#123B2E] text-[#6EE7B7]`}>Era passato</button>
                    <button onClick={() => void handleResolve(r, 'NON_ESEGUITO')} disabled={busy} className={`${AZIONE} bg-surface-light`}>Non era passato</button>
                  </>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[15px] text-gray-400">Da qui si storna solo l'ultimo pagamento del POS. Per gli altri: storno dal POS, poi "Segna stornato".</p>
    </section>
  );
}
