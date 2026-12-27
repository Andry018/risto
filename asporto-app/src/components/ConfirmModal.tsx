import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import Foglio from './cameriere/Foglio';
import { btn, btnOro, btnRosso } from './sala/ui';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ConfirmContextValue {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    options: ConfirmOptions;
    resolve: (val: boolean) => void;
  } | null>(null);

  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise(resolve => {
      setState({ options: opts, resolve });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    state?.resolve(true);
    setState(null);
  }, [state]);

  const handleCancel = useCallback(() => {
    state?.resolve(false);
    setState(null);
  }, [state]);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {state && (
        <Foglio
          titolo={state.options.title} onChiudi={handleCancel} centrato sopra
          piede={<>
            <button onClick={handleCancel} className={`${btn} flex-1 min-h-14 px-3 text-[17px] leading-tight`}>{state.options.cancelLabel || 'Annulla'}</button>
            <button onClick={handleConfirm} className={`${state.options.destructive ? btnRosso : btnOro} flex-1 min-h-14 px-3 text-[17px] leading-tight`}>{state.options.confirmLabel || 'Conferma'}</button>
          </>}
        >
          <p className="pb-2 text-[17px] text-gray-200 whitespace-pre-line break-words">{state.options.message}</p>
        </Foglio>
      )}
    </ConfirmContext.Provider>
  );
}
