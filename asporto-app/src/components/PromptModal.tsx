import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import Foglio from './cameriere/Foglio';
import { campo } from './gestione/stile';
import { btn, btnOro } from './sala/ui';

interface PromptOptions {
  title: string;
  message: string;
  defaultValue?: string;
  placeholder?: string;
}

interface PromptContextValue {
  prompt: (opts: PromptOptions) => Promise<string | null>;
}

const PromptContext = createContext<PromptContextValue | null>(null);

export function usePrompt() {
  const ctx = useContext(PromptContext);
  if (!ctx) throw new Error('usePrompt must be used within PromptProvider');
  return ctx;
}

export function PromptProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    options: PromptOptions;
    resolve: (val: string | null) => void;
  } | null>(null);
  const [value, setValue] = useState('');

  const prompt = useCallback((opts: PromptOptions): Promise<string | null> => {
    return new Promise(resolve => {
      setState({ options: opts, resolve });
      setValue(opts.defaultValue || '');
    });
  }, []);

  const handleConfirm = useCallback(() => {
    state?.resolve(value.trim() || null);
    setState(null);
  }, [state, value]);

  const handleCancel = useCallback(() => {
    state?.resolve(null);
    setState(null);
  }, [state]);

  return (
    <PromptContext.Provider value={{ prompt }}>
      {children}
      {state && (
        <Foglio
          titolo={state.options.title} onChiudi={handleCancel} centrato fermo sopra
          piede={<>
            <button onClick={handleCancel} className={`${btn} flex-1 h-14 text-[17px]`}>Annulla</button>
            <button onClick={handleConfirm} className={`${btnOro} flex-1 h-14 text-[17px]`}>Conferma</button>
          </>}
        >
          <label className="block pb-1">
            <span className="block mb-2 text-[17px] text-gray-200 whitespace-pre-line">{state.options.message}</span>
            <input
              type="text"
              value={value}
              onChange={e => setValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleConfirm(); }}
              className={campo}
              placeholder={state.options.placeholder || ''}
              autoFocus
              onFocus={e => e.target.select()}
            />
          </label>
        </Foglio>
      )}
    </PromptContext.Provider>
  );
}
