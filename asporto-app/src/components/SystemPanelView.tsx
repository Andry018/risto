import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { staffAuthHeaders } from '../lib/supabase';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import { Testata } from './gestione/Pezzi';
import { btnTesta, campo, scelta } from './gestione/stile';
import { btn, btnOro, btnRosso } from './sala/ui';

interface StatusResponse {
  nginx: boolean;
  /** Aggiornamento automatico (su Linux: risto-autopull.timer) */
  webhook: boolean;
  adminServer: boolean;
  printAgent: boolean;
  ecrAgent?: boolean;
  waAgent?: boolean;
}

interface LogResponse {
  lines: string[];
  total: number;
}

const API_BASE = '/admin/api';

const SCHEDA = 'p-4 rounded-[20px] bg-surface flex flex-col gap-3';
const SERVIZI: { campo: keyof StatusResponse; nome: string }[] = [
  { campo: 'nginx', nome: 'Sito' },
  { campo: 'printAgent', nome: 'Stampante' },
  { campo: 'ecrAgent', nome: 'POS e cassa fiscale' },
  { campo: 'waAgent', nome: 'WhatsApp' },
  { campo: 'webhook', nome: 'Aggiornamenti automatici' },
  { campo: 'adminServer', nome: 'Questo pannello' },
];
const AZIONI = [
  { id: 'git', endpoint: 'autopull', nome: 'Cerca aggiornamenti', conferma: false },
  { id: 'print', endpoint: 'restart-print', nome: 'Riavvia stampante', conferma: false },
  { id: 'nginx', endpoint: 'restart-nginx', nome: 'Riavvia sito', conferma: true },
  { id: 'webhook', endpoint: 'restart-webhook', nome: 'Riavvia aggiornamenti', conferma: false },
  { id: 'admin', endpoint: 'restart-admin', nome: 'Riavvia pannello', conferma: false },
];
const FILE_OPTIONS = [
  { key: 'app-env', label: 'App' },
  { key: 'print-env', label: 'Stampante' },
  { key: 'ecr-env', label: 'POS e cassa' },
  { key: 'wa-env', label: 'WhatsApp' },
  { key: 'ai-env', label: 'Foto lavagnetta' },
];

export default function SystemPanelView() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const { confirm } = useConfirm();
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loadingLog, setLoadingLog] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);

  /** File aperto: si imposta solo quando il contenuto è arrivato, così non se ne salva uno vuoto o quello di un altro. */
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileSaving, setFileSaving] = useState(false);

  // Il pannello accetta il token del PIN di un amministratore (niente secret da incollare)
  const authHeaders = useCallback((): Record<string, string> => staffAuthHeaders(), []);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch(`${API_BASE}/status`, { headers: authHeaders() });
      if (res.status === 401) { setAuthError(true); setStatus(null); return; }
      setAuthError(false);
      const data: StatusResponse = await res.json();
      setStatus(data);
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile contattare il pannello sistema.' });
    } finally {
      setLoadingStatus(false);
    }
  }, [authHeaders, addToast]);

  const fetchLog = useCallback(async () => {
    setLoadingLog(true);
    try {
      const res = await fetch(`${API_BASE}/log`, { headers: authHeaders() });
      if (res.status === 401) { setAuthError(true); return; }
      setAuthError(false);
      const data: LogResponse = await res.json();
      setLog(data.lines);
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile caricare il log.' });
    } finally {
      setLoadingLog(false);
    }
  }, [authHeaders, addToast]);

  useEffect(() => {
    fetchStatus();
    fetchLog();
    const interval = setInterval(fetchStatus, 20000);
    return () => clearInterval(interval);
  }, [fetchStatus, fetchLog]);

  const runAction = async (action: string, endpoint: string, label: string, destructive = false) => {
    if (destructive) {
      const ok = await confirm({ title: `${label}?`, message: 'Si ferma per qualche secondo: meglio non farlo durante il servizio.', confirmLabel: 'Riavvia', destructive: true });
      if (!ok) return;
    }
    setBusyAction(action);
    try {
      const res = await fetch(`${API_BASE}/${endpoint}`, { method: 'POST', headers: authHeaders() });
      if (res.status === 401) { setAuthError(true); return; }
      const data = await res.json();
      if (data.ok) {
        addToast({ type: 'success', title: label, message: data.message || 'Operazione completata.' });
      } else {
        addToast({ type: 'error', title: label, message: data.error || data.stderr || 'Operazione fallita.' });
      }
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile contattare il pannello sistema.' });
    } finally {
      setBusyAction(null);
      setTimeout(fetchStatus, 1500);
    }
  };

  const loadFile = async (name: string) => {
    setFileLoading(true);
    try {
      const res = await fetch(`${API_BASE}/file?name=${name}`, { headers: authHeaders() });
      if (res.status === 401) { setAuthError(true); return; }
      const data = await res.json();
      if (data.ok) { setFileContent(data.content); setSelectedFile(name); }
      else addToast({ type: 'error', title: 'Errore', message: data.error || 'Impossibile leggere il file.' });
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile contattare il pannello sistema.' });
    } finally {
      setFileLoading(false);
    }
  };

  const saveFile = async () => {
    if (!selectedFile) return;
    setFileSaving(true);
    try {
      const res = await fetch(`${API_BASE}/file?name=${selectedFile}`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: fileContent }),
      });
      if (res.status === 401) { setAuthError(true); return; }
      const data = await res.json();
      if (data.ok) addToast({ type: 'success', title: 'Salvato', message: 'File aggiornato. Riavvia i servizi se necessario.' });
      else addToast({ type: 'error', title: 'Errore', message: data.error || 'Salvataggio fallito.' });
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile contattare il pannello sistema.' });
    } finally {
      setFileSaving(false);
    }
  };

  return (
    <div className="h-dvh flex flex-col gap-3 bg-charcoal text-white overflow-hidden px-4 pt-4 md:px-8 md:pt-6">
      <Testata titolo="Servizi" sotto="Cosa gira sul server del locale" onIndietro={() => navigate('/settings')}>
        <button onClick={() => void fetchStatus()} disabled={loadingStatus} aria-label="Aggiorna" className={btnTesta}><RefreshCw size={19} className={loadingStatus ? 'animate-spin' : ''} /></button>
      </Testata>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-8 flex flex-col gap-3">
        {authError && <p role="alert" className="p-4 rounded-[20px] bg-[#4A1717] text-[#FCA5A5] text-base font-semibold">Serve il PIN di un amministratore: esci e rientra col tuo. Se non basta, controlla che admin-server sia acceso.</p>}

        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SERVIZI.map(({ campo: c, nome }) => {
            const acceso = status ? !!status[c] : null;
            return (
              <li key={c} className="min-h-[60px] px-4 py-2.5 rounded-[20px] bg-surface flex items-center gap-3 text-base font-semibold">
                <span className="flex-1 min-w-0">{nome}</span>
                <span className={`px-3 py-1 rounded-xl text-[15px] ${acceso === null ? 'bg-surface-light text-gray-300' : acceso ? 'bg-[#123B2E] text-[#6EE7B7]' : 'bg-[#4A1717] text-[#FCA5A5]'}`}>{acceso === null ? 'Controllo…' : acceso ? 'Acceso' : 'Spento'}</span>
              </li>
            );
          })}
        </ul>

        <section className={SCHEDA}>
          <h2 className="text-xl font-bold">Riavvia o aggiorna</h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
            {AZIONI.map(a => (
              <button key={a.id} onClick={() => void runAction(a.id, a.endpoint, a.nome, a.conferma)} disabled={busyAction !== null} className={`${btn} min-h-14 px-3 py-2 leading-tight`}>{busyAction === a.id ? 'Attendi…' : a.nome}</button>
            ))}
            <button onClick={() => void runAction('all', 'restart-all', 'Riavvia tutto', true)} disabled={busyAction !== null} className={`${btnRosso} min-h-14 px-3 py-2`}>{busyAction === 'all' ? 'Attendi…' : 'Riavvia tutto'}</button>
          </div>
        </section>

        <section className={SCHEDA}>
          <h2 className="text-xl font-bold">File di configurazione</h2>
          <div className="flex flex-wrap gap-2">
            {FILE_OPTIONS.map(f => <button key={f.key} onClick={() => void loadFile(f.key)} disabled={fileLoading} aria-pressed={selectedFile === f.key} className={scelta(selectedFile === f.key)}>{f.label}</button>)}
          </div>
          {selectedFile && <>
            <textarea value={fileContent} onChange={e => setFileContent(e.target.value)} rows={12} spellCheck={false} aria-label="Contenuto del file" className={`${campo} font-mono !text-[15px]`} />
            <button onClick={() => void saveFile()} disabled={fileSaving || fileLoading} className={`${btnOro} h-14 text-lg`}>{fileSaving ? 'Salvo…' : 'Salva'}</button>
          </>}
        </section>

        <section className={SCHEDA}>
          <div className="flex items-center gap-3">
            <h2 className="flex-1 text-xl font-bold">Ultimi aggiornamenti</h2>
            <button onClick={() => void fetchLog()} disabled={loadingLog} className={`${btn} h-12 px-4 text-[15px]`}>Aggiorna</button>
          </div>
          <pre className="max-h-96 overflow-y-auto custom-scrollbar p-4 rounded-2xl bg-charcoal font-mono text-[15px] text-gray-300 whitespace-pre-wrap break-all">{log.length === 0 ? 'Niente da mostrare.' : log.join('\n')}</pre>
        </section>
      </div>
    </div>
  );
}
