import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle, CheckCircle2, WifiOff, X } from 'lucide-react';
import { supabase, IS_DEMO_MODE, toggleDemoMode } from '../lib/supabase';

const BARRA = 'fixed top-0 inset-x-0 z-[200] px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] flex items-center gap-3 text-base shadow-2xl';

interface Props {
  children: React.ReactNode;
}

export default function DatabaseStatusGuard({ children }: Props) {
  const [dbIssue, setDbIssue] = useState<'none' | 'not_configured' | 'unreachable'>('none');
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    function handleOffline() {
      setIsOffline(true);
      setJustReconnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
    }
    function handleOnline() {
      setIsOffline(false);
      setJustReconnected(true);
      reconnectTimer = setTimeout(() => setJustReconnected(false), 3500);
    }
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, []);

  const checkConnection = useCallback(async () => {
    if (IS_DEMO_MODE) {
      setDbIssue('none');
      return;
    }
    if (!supabase) {
      setDbIssue('not_configured');
      return;
    }
    try {
      const { error } = await supabase.from('prodotti').select('id').limit(1);
      if (error && error.code === 'PGRST301') {
        setDbIssue('none');
      } else if (error) {
        setDbIssue('unreachable');
      } else {
        setDbIssue('none');
      }
    } catch {
      setDbIssue('unreachable');
    }
  }, []);

  useEffect(() => {
    void checkConnection();
  }, [checkConnection]);

  const showBanner =
    !bannerDismissed &&
    !IS_DEMO_MODE &&
    (dbIssue === 'not_configured' || dbIssue === 'unreachable');

  return (
    <>
      {/* Non prende i tocchi: sotto c'è il pulsante per tornare indietro */}
      {(isOffline || justReconnected) && (
        <p role="status" className={`fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[210] w-max max-w-[calc(100vw-1.5rem)] pointer-events-none px-4 py-2.5 rounded-2xl shadow-2xl text-base font-bold flex items-center gap-2.5 ${isOffline ? 'bg-[#FCD34D] text-black' : 'bg-emerald-400 text-[#06281B]'}`}>
          {isOffline ? <><WifiOff size={19} className="shrink-0" /> Senza rete: le modifiche partono appena torna</> : <><CheckCircle2 size={19} className="shrink-0" /> La rete è tornata</>}
        </p>
      )}
      {IS_DEMO_MODE && (
        <div className={`${BARRA} bg-[#FCD34D] text-black`}>
          <p className="flex-1 min-w-0 font-semibold">Modalità demo: i dati sono finti</p>
          <button type="button" onClick={() => toggleDemoMode(false)} className="h-12 px-4 shrink-0 rounded-2xl bg-black text-white font-bold active:scale-[0.97]">Torna ai dati veri</button>
        </div>
      )}
      {showBanner && (
        <div role="alert" className={`${BARRA} flex-wrap bg-[#4A1717] text-white`}>
          <AlertCircle size={22} className="shrink-0 text-[#FCA5A5]" />
          <p className="flex-1 min-w-[200px]">
            {dbIssue === 'not_configured' ? (
              <>Database non configurato: mancano <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> nella build.</>
            ) : 'Il server non risponde. Puoi continuare, ma i dati potrebbero non essere aggiornati.'}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void checkConnection()} className="h-12 px-4 rounded-2xl bg-white text-black font-bold active:scale-[0.97]">Riprova</button>
            <button type="button" onClick={() => toggleDemoMode(true)} className="h-12 px-4 rounded-2xl bg-white/15 font-semibold active:scale-[0.97]">Demo</button>
            <button type="button" onClick={() => setBannerDismissed(true)} aria-label="Chiudi" className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center active:scale-90"><X size={20} /></button>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
