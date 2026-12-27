import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import { verifyManagerPin, setPinPromptHandler } from '../lib/staffAuth';
import Foglio from './cameriere/Foglio';
import CampoPin from './CampoPin';
import { btn, btnOro } from './sala/ui';

interface PinContextValue {
  requestPin: (actionLabel: string) => Promise<boolean>;
}

const PinContext = createContext<PinContextValue | null>(null);

export function usePinModal() {
  const ctx = useContext(PinContext);
  if (!ctx) throw new Error('usePinModal must be used within PinProvider');
  return ctx;
}

export function PinProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    actionLabel: string;
    resolve: (pin: string | null) => void;
  } | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  /** Risolve con il PIN (già verificato sul server) o null se annullato */
  const requestPinValue = useCallback((actionLabel: string): Promise<string | null> => {
    return new Promise(resolve => {
      setState({ actionLabel, resolve });
      setPinValue('');
      setPinError(null);
    });
  }, []);

  const requestPin = useCallback(
    (actionLabel: string) => requestPinValue(actionLabel).then(pin => pin !== null),
    [requestPinValue],
  );

  const handleConfirm = useCallback(async () => {
    if (!state || checking || !pinValue.trim()) return;
    setChecking(true);
    const check = await verifyManagerPin(pinValue);
    setChecking(false);
    if (check.ok) {
      state.resolve(pinValue.trim());
      setState(null);
    } else {
      setPinError(check.error || 'PIN non valido');
      setPinValue('');
    }
  }, [state, pinValue, checking]);

  const handleCancel = useCallback(() => {
    state?.resolve(null);
    setState(null);
  }, [state]);

  useEffect(() => {
    setPinPromptHandler(requestPinValue);
  }, [requestPinValue]);

  return (
    <PinContext.Provider value={{ requestPin }}>
      {children}
      {state && (
        <Foglio
          titolo="PIN responsabile" onChiudi={handleCancel} centrato fermo sopra
          piede={<>
            <button onClick={handleCancel} className={`${btn} flex-1 h-14 text-[17px]`}>Annulla</button>
            <button onClick={() => void handleConfirm()} disabled={checking} className={`${btnOro} flex-1 h-14 text-[17px]`}>{checking ? 'Verifico…' : 'Conferma'}</button>
          </>}
        >
          <label className="block pb-1">
            <span className="block mb-2 text-[17px] text-gray-200">Serve il PIN di un amministratore per {state.actionLabel}</span>
            <CampoPin valore={pinValue} errore={pinError} onCambia={v => { setPinValue(v); setPinError(null); }} onInvio={() => void handleConfirm()} />
          </label>
        </Foglio>
      )}
    </PinContext.Provider>
  );
}
