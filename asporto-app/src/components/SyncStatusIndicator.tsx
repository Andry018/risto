import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { syncManager } from '../lib/OfflineSync';

/** Simbolo della rete: verde a posto, giallo se sta mandando le modifiche, rosso senza rete. */
export default function SyncStatusIndicator() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(syncManager.getIsSyncing());
  const [pendingCount, setPendingCount] = useState(syncManager.getPendingCount());

  useEffect(() => {
    const handleStatusChange = () => {
      setIsOnline(navigator.onLine);
      setIsSyncing(syncManager.getIsSyncing());
      setPendingCount(syncManager.getPendingCount());
    };

    window.addEventListener('online', handleStatusChange);
    window.addEventListener('offline', handleStatusChange);
    window.addEventListener('sync-status-changed', handleStatusChange);

    return () => {
      window.removeEventListener('online', handleStatusChange);
      window.removeEventListener('offline', handleStatusChange);
      window.removeEventListener('sync-status-changed', handleStatusChange);
    };
  }, []);

  const inCoda = isSyncing || pendingCount > 0;
  const testo = !isOnline ? `Senza rete, ${pendingCount} da mandare` : inCoda ? `Sto mandando, ne restano ${pendingCount}` : 'In rete';
  const Icona = isOnline ? Wifi : WifiOff;
  return <span role="img" aria-label={testo} title={testo} className={`inline-flex ${!isOnline ? 'text-red-400 animate-pulse' : inCoda ? 'text-amber-300 animate-pulse' : 'text-emerald-400'}`}><Icona size={18} /></span>;
}
