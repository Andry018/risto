import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { getPrintAgentUrl } from '../lib/printConfig';

type Status = 'checking' | 'online' | 'offline' | 'error';

const STATI: Record<Status, { testo: string; colore: string }> = {
  checking: { testo: 'Controllo la stampante', colore: 'text-amber-300 animate-pulse' },
  online: { testo: 'Stampante a posto', colore: 'text-emerald-400' },
  offline: { testo: 'Stampante, aspetto la rete', colore: 'text-amber-300 animate-pulse' },
  error: { testo: 'Stampante non raggiungibile', colore: 'text-red-400 animate-pulse' },
};

/** Simbolo della stampante: verde a posto, rosso se non risponde. */
export default function PrinterStatusBadge() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (!navigator.onLine) { if (!cancelled) setStatus('offline'); return; }
      try {
        const res = await fetch(`${getPrintAgentUrl()}/health`, { method: 'GET', signal: AbortSignal.timeout(3000) });
        if (!cancelled) setStatus(res.ok ? 'online' : 'error');
      } catch { if (!cancelled) setStatus('error'); }
    };
    check();
    const id = setInterval(check, 30000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const { testo, colore } = STATI[status];
  return <span role="img" aria-label={testo} title={testo} className={`inline-flex ${colore}`}><Printer size={18} /></span>;
}
