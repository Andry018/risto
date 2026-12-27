import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { X, CheckCircle, AlertCircle, Bell, type LucideIcon } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextValue {
  toasts: ToastMessage[];
  addToast: (t: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

const COLORI: Record<ToastType, string> = {
  success: 'bg-[#123B2E] text-[#6EE7B7]',
  error: 'bg-[#4A1717] text-[#FCA5A5]',
  warning: 'bg-[#43330D] text-[#FCD34D]',
  info: 'bg-surface-light text-white',
};
const ICONE: Record<ToastType, LucideIcon> = { success: CheckCircle, error: AlertCircle, warning: AlertCircle, info: Bell };

let toastCounter = 0;
function nextId() { return `toast-${++toastCounter}`; }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback((t: Omit<ToastMessage, 'id'>) => {
    const id = nextId();
    setToasts(prev => [...prev, { ...t, id }]);
    const ms = t.duration ?? 4000;
    if (ms > 0) {
      setTimeout(() => removeToast(id), ms);
    }
  }, [removeToast]);

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast }}>
      {children}
      <div className="fixed top-[max(1rem,env(safe-area-inset-top))] inset-x-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[420px] z-[200] flex flex-col gap-2.5 pointer-events-none">
        {toasts.map(toast => {
          const Icona = ICONE[toast.type];
          return (
            <div key={toast.id} role={toast.type === 'error' ? 'alert' : 'status'} className={`pointer-events-auto animate-in slide-in-from-top-2 fade-in duration-200 rounded-[20px] border border-white/10 shadow-2xl p-1.5 pl-4 flex items-center gap-3 ${COLORI[toast.type]}`}>
              <Icona size={22} className="shrink-0" />
              <div className="flex-1 min-w-0 py-2">
                <p className="text-[17px] font-bold leading-tight break-words">{toast.title}</p>
                {toast.message && <p className="mt-0.5 text-[15px] leading-snug text-white break-words">{toast.message}</p>}
              </div>
              <button onClick={() => removeToast(toast.id)} aria-label="Chiudi avviso" className="w-12 h-12 shrink-0 flex items-center justify-center active:scale-90"><X size={19} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
