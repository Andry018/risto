/**
 * CassaFiscaleTab — Pannello Chiusura Z e Rapporto X
 *
 * La Chiusura Z è obbligatoria per legge (DM 7 dicembre 2016, art. 6):
 * azzera i contatori giornalieri del Registratore Telematico e trasmette
 * automaticamente i corrispettivi all'Agenzia delle Entrate.
 * Deve essere eseguita ogni giorno lavorativo, al termine del servizio.
 */

import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Wifi, WifiOff } from 'lucide-react';
import { useConfirm } from '../ConfirmModal';
import { useToast } from '../Toast';
import { performZReport, performXReport, pingEcrAgent } from '../../lib/ecrAgent';
import { getCurrentUser } from '../../lib/staffAuth';
import { toLocalISODate } from '../../lib/dateUtils';
import { btn, btnRosso } from '../sala/ui';

const VERDE = 'bg-[#123B2E] text-[#6EE7B7]';
const ROSSO = 'bg-[#4A1717] text-[#FCA5A5]';
const STATO = 'h-14 px-4 rounded-[20px] flex items-center gap-3 text-base font-bold active:scale-[0.98] transition';
const AVVISO = 'p-4 rounded-[20px] flex items-start gap-3';
const SCHEDA = 'p-4 rounded-[20px] bg-surface flex flex-col gap-3';

// ---------------------------------------------------------------------------
// Storico Z — persistito in localStorage
// ---------------------------------------------------------------------------

type ZLogEntry = {
  date: string;     // YYYY-MM-DD
  time: string;     // HH:MM
  operator: string;
};

const Z_LOG_KEY = 'risto_z_log';

function loadZLog(): ZLogEntry[] {
  try { return JSON.parse(localStorage.getItem(Z_LOG_KEY) || '[]'); } catch { return []; }
}

function appendZLog(entry: ZLogEntry) {
  const log = loadZLog();
  // Sostituisce se già presente per la stessa data (ri-esecuzione in caso di errore precedente)
  const filtered = log.filter(e => e.date !== entry.date);
  filtered.unshift(entry);
  localStorage.setItem(Z_LOG_KEY, JSON.stringify(filtered.slice(0, 90))); // ~3 mesi
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

export default function CassaFiscaleTab() {
  const { confirm } = useConfirm();
  const { addToast } = useToast();

  const [zLog, setZLog] = useState<ZLogEntry[]>(() => loadZLog());
  const [xLoading, setXLoading] = useState(false);
  const [zLoading, setZLoading] = useState(false);
  const [agentOnline, setAgentOnline] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);

  const today = toLocalISODate();
  const todayEntry = zLog.find(e => e.date === today);

  // Calcola quanti giorni consecutivi sono stati saltati
  const missedDays = (() => {
    const missed: string[] = [];
    const d = new Date();
    for (let i = 1; i <= 30; i++) {
      d.setDate(d.getDate() - 1);
      const iso = toLocalISODate(new Date(d));
      if (!zLog.find(e => e.date === iso)) missed.push(iso);
      else break;
    }
    return missed;
  })();

  useEffect(() => {
    void checkAgent();
  }, []);

  async function checkAgent() {
    setChecking(true);
    const ok = await pingEcrAgent();
    setAgentOnline(ok);
    setChecking(false);
  }

  async function handleXReport() {
    if (!agentOnline) {
      addToast({ type: 'error', title: 'La cassa non risponde', message: 'Controlla che sia accesa e riprova.' });
      return;
    }
    setXLoading(true);
    try {
      const result = await performXReport();
      if (result.ok) {
        addToast({ type: 'success', title: 'Rapporto X stampato' });
      } else {
        addToast({ type: 'error', title: 'Rapporto X non stampato', message: result.error || 'La cassa non ha risposto.' });
      }
    } finally {
      setXLoading(false);
    }
  }

  async function handleZReport() {
    if (!agentOnline) {
      addToast({ type: 'error', title: 'La cassa non risponde', message: 'Controlla che sia accesa e riprova.' });
      return;
    }

    const ok = await confirm({
      title: 'Fare la chiusura Z?',
      confirmLabel: 'Fai la chiusura',
      message:
        "Azzera i contatori della giornata e manda gli incassi all'Agenzia delle Entrate. Non si può annullare.\n\n" +
        'Prima controlla che tutte le vendite di oggi siano registrate.',
      destructive: true,
    });
    if (!ok) return;

    setZLoading(true);
    try {
      const result = await performZReport();
      if (result.ok) {
        const now = new Date();
        const entry: ZLogEntry = {
          date: today,
          time: now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
          operator: getCurrentUser()?.name || 'Operatore',
        };
        appendZLog(entry);
        setZLog(loadZLog());
        addToast({
          type: 'success',
          title: 'Chiusura Z fatta',
          message: `Incassi trasmessi alle ${entry.time}.`,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Chiusura Z non riuscita',
          message: result.error || 'La cassa non ha risposto. Riprova o chiama il tecnico.',
        });
      }
    } finally {
      setZLoading(false);
    }
  }

  const mancano = missedDays.length;
  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-3">
      <button onClick={() => void checkAgent()} disabled={checking} className={`${STATO} ${checking || agentOnline === null ? 'bg-surface-light text-white' : agentOnline ? VERDE : ROSSO}`}>
        {agentOnline === false ? <WifiOff size={20} /> : <Wifi size={20} />}
        <span className="flex-1 text-left">{checking || agentOnline === null ? 'Cerco la cassa…' : agentOnline ? 'La cassa risponde' : 'La cassa non risponde'}</span>
        <span className="text-[15px] font-medium">Ricontrolla</span>
      </button>

      {todayEntry ? (
        <div className={`${AVVISO} ${VERDE}`}>
          <CheckCircle2 size={24} className="shrink-0" />
          <div>
            <p className="text-lg font-bold leading-tight">Chiusura di oggi fatta</p>
            <p className="mt-0.5 text-[15px] text-white">Alle {todayEntry.time}, da {todayEntry.operator}. Incassi trasmessi all'Agenzia delle Entrate.</p>
          </div>
        </div>
      ) : (
        <div className={`${AVVISO} ${ROSSO}`}>
          <AlertTriangle size={24} className="shrink-0" />
          <div>
            <p className="text-lg font-bold leading-tight">Chiusura di oggi da fare</p>
            <p className="mt-0.5 text-[15px] text-white">
              {mancano > 0
                ? `Su questo dispositivo non risulta nemmeno per ${mancano === 1 ? 'ieri' : `i ${mancano} giorni prima`}. Se la cassa non l'ha fatta, senti il tecnico.`
                : 'Si fa ogni giorno di lavoro, a fine servizio.'}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <section className={SCHEDA}>
          <h2 className="text-xl font-bold">Rapporto X</h2>
          <p className="flex-1 text-base text-gray-300">Stampa gli incassi della giornata fino a ora. Non azzera niente: puoi farlo quando vuoi.</p>
          <button onClick={() => void handleXReport()} disabled={xLoading || agentOnline === false} className={`${btn} h-14 text-[17px]`}>{xLoading ? 'Attendi…' : 'Stampa rapporto X'}</button>
        </section>
        <section className={SCHEDA}>
          <h2 className="text-xl font-bold">Chiusura Z</h2>
          <p className="flex-1 text-base text-gray-300">Chiude la giornata e manda gli incassi all'Agenzia delle Entrate. Una volta al giorno, a fine servizio: non si annulla.</p>
          <button onClick={() => void handleZReport()} disabled={zLoading || agentOnline === false} className={`${btnRosso} h-14 text-[17px]`}>{zLoading ? 'Attendi…' : 'Fai la chiusura Z'}</button>
        </section>
      </div>
      <p className="text-[15px] text-gray-400">La chiusura è obbligatoria per legge (DM 7 dicembre 2016, art. 6). Se la cassa è guasta chiama subito il tecnico abilitato.</p>

      <section className={SCHEDA}>
        <h2 className="text-xl font-bold">Chiusure fatte</h2>
        {zLog.length === 0 && <p className="text-base text-gray-400">Nessuna chiusura registrata su questo dispositivo.</p>}
        <ul className="divide-y divide-surface-light">
          {zLog.slice(0, 30).map(entry => {
            const [y, m, d] = entry.date.split('-').map(Number);
            return (
              <li key={entry.date} className="py-3 flex items-center gap-3 text-base">
                <span className="flex-1 min-w-0 font-semibold first-letter:uppercase">{entry.date === today ? 'Oggi' : new Date(y, m - 1, d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                <span className="text-gray-300 text-right">{entry.time && <span className="tabular-nums">{entry.time}</span>}{entry.operator && `, ${entry.operator}`}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
