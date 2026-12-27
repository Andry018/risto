import { useRegisterSW } from 'virtual:pwa-register/react';
import { btnOro } from './sala/ui';

export function PwaUpdatePrompt() {
  const { needRefresh, updateServiceWorker } = useRegisterSW();
  const [needsUpdate] = needRefresh;

  if (!needsUpdate) return null;

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[300] w-[calc(100%-2rem)] max-w-md rounded-[20px] border border-surface-light bg-surface text-white shadow-2xl p-3 pl-4 flex items-center gap-3">
      <p className="flex-1 min-w-0 text-base font-semibold leading-tight">C'è una versione nuova dell'app</p>
      <button onClick={() => updateServiceWorker(true)} className={`${btnOro} h-12 px-5 shrink-0`}>Aggiorna</button>
    </div>
  );
}
