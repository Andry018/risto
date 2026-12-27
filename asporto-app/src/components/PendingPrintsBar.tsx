import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Printer } from 'lucide-react';
import Foglio from './cameriere/Foglio';
import { btn, btnOro } from './sala/ui';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import { getPrintAgentUrl } from '../lib/printConfig';
import {
  fetchPendingPrints, retryPendingPrint, deletePendingPrint, printErrorMessage,
  PENDING_PRINTS_EVENT, type PendingPrint,
} from '../lib/lanPrint';

const POLL_MS = 15_000;
/** Pagine pubbliche o senza stampa: niente richieste al print agent. */
const HIDDEN_PREFIXES = ['/menu', '/qr-menu', '/etichetta', '/rear'];

function minutiFa(iso: string, now: number): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'adesso';
  if (mins < 60) return `${mins} min fa`;
  return `${Math.floor(mins / 60)} h fa`;
}

/**
 * Avviso "Comande non stampate": le comande che il print agent non è riuscito a stampare (stampante
 * spenta, carta finita, coperchio aperto). Quelle con ristampa automatica escono da sole appena la
 * stampante è pronta; qui si possono ristampare subito o eliminare (se già ribattute a mano).
 */
export default function PendingPrintsBar() {
  const location = useLocation();
  const hidden = HIDDEN_PREFIXES.some(p => location.pathname.startsWith(p));
  const [jobs, setJobs] = useState<PendingPrint[]>([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { confirm } = useConfirm();
  const { addToast } = useToast();

  const load = useCallback(async () => {
    try {
      setJobs(await fetchPendingPrints(getPrintAgentUrl()));
      setNow(Date.now());
    } catch {
      // print agent non raggiungibile: lo segnala già il pallino stampante, qui non si mostra nulla di nuovo
    }
  }, []);

  useEffect(() => {
    if (hidden) return;
    void load();
    const tick = () => { if (document.visibilityState === 'visible') void load(); };
    const id = setInterval(tick, POLL_MS);
    window.addEventListener(PENDING_PRINTS_EVENT, tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      window.removeEventListener(PENDING_PRINTS_EVENT, tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [hidden, load]);

  useEffect(() => { if (jobs.length === 0) setOpen(false); }, [jobs.length]);

  if (hidden || jobs.length === 0) return null;

  const retry = async (job: PendingPrint) => {
    setBusyId(job.id);
    try {
      await retryPendingPrint(getPrintAgentUrl(), job.id);
      addToast({ type: 'success', title: 'Comanda stampata', message: job.label, duration: 2500 });
    } catch (e) {
      addToast({ type: 'error', title: 'Ancora non stampata', message: printErrorMessage(e), duration: 5000 });
    } finally {
      setBusyId(null);
      void load();
    }
  };

  const remove = async (job: PendingPrint) => {
    const ok = await confirm({
      title: 'Eliminare la comanda in attesa?',
      message: `"${job.label}" non verrà più stampata. Fallo solo se l'hai già ribattuta o data a voce in cucina.`,
      confirmLabel: 'Elimina',
      cancelLabel: 'Annulla',
      destructive: true,
    });
    if (!ok) return;
    setBusyId(job.id);
    try { await deletePendingPrint(getPrintAgentUrl(), job.id); }
    catch (e) { addToast({ type: 'error', title: 'Errore', message: printErrorMessage(e), duration: 4000 }); }
    finally { setBusyId(null); void load(); }
  };

  const lastReason = jobs[jobs.length - 1].reason;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed left-1/2 -translate-x-1/2 top-[max(0.5rem,env(safe-area-inset-top))] z-[95] max-w-[calc(100vw-2rem)] h-12 px-4 flex items-center gap-2.5 rounded-2xl bg-red-600 text-white shadow-2xl active:scale-95"
      >
        <Printer size={20} className="shrink-0" />
        <span className="text-base font-bold whitespace-nowrap">{jobs.length === 1 ? '1 comanda non stampata' : `${jobs.length} comande non stampate`}</span>
        <span className="hidden sm:inline text-[15px] font-medium truncate">{printErrorMessage(lastReason)}</span>
      </button>

      {open && (
        <Foglio titolo="Comande non stampate" sotto="Escono da sole appena la stampante è pronta" onChiudi={() => setOpen(false)} centrato>
          {jobs.map(job => (
            <article key={job.id} className="rounded-[20px] bg-charcoal p-4 flex flex-col gap-2">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold leading-tight break-words">{job.label || 'Comanda'}</h3>
                  <p className="text-[15px] text-gray-300">{job.kind === 'sala' ? 'Sala' : 'Cucina'}, {minutiFa(job.createdAt, now)}</p>
                </div>
                <span className={`shrink-0 px-2.5 py-1 rounded-xl text-[15px] font-semibold ${job.auto ? 'bg-[#43330D] text-[#FCD34D]' : 'bg-[#4A1717] text-[#FCA5A5]'}`}>{job.auto ? 'Riprova da sola' : 'Da ristampare'}</span>
              </div>
              {job.items.length > 0 && <p className="text-base">{job.items.slice(0, 6).join(', ')}{job.items.length > 6 && ` e altri ${job.items.length - 6}`}</p>}
              <p className="text-[15px] font-semibold text-[#FCA5A5]">{printErrorMessage(job.reason)}</p>
              {!job.auto && <p className="text-[15px] text-gray-300">La stampa si è interrotta a metà: prima di ristamparla controlla se in cucina è uscito qualcosa.</p>}
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button onClick={() => void remove(job)} disabled={busyId === job.id} className={`${btn} h-14`}>Elimina</button>
                <button onClick={() => void retry(job)} disabled={busyId === job.id} className={`${btnOro} h-14`}>{busyId === job.id ? 'Stampo…' : 'Ristampa ora'}</button>
              </div>
            </article>
          ))}
        </Foglio>
      )}
    </>
  );
}
