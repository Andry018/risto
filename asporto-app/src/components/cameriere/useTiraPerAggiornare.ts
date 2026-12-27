import { useRef, useState } from 'react';

/** Tirando giù la lista dalla cima si rileggono i dati. `gesti` va messo sul contenitore. */
export function useTiraPerAggiornare(attivo: boolean, onAggiorna: () => Promise<void>) {
  const [distanza, setDistanza] = useState(0);
  const [inCorso, setInCorso] = useState(false);
  const partenza = useRef(0);

  const aggiorna = async () => {
    setInCorso(true);
    await onAggiorna();
    setInCorso(false);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (!attivo) return;
    // Solo dalla cima di una lista: scorrendo in su da metà elenco non si ricarica
    const lista = e.target instanceof Element ? e.target.closest('[data-scorre]') : null;
    partenza.current = lista && lista.scrollTop === 0 ? e.touches[0].clientY : 0;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!partenza.current || !attivo) return;
    const diff = e.touches[0].clientY - partenza.current;
    if (diff > 0) {
      setDistanza(Math.min(diff * 0.4, 100));
    }
  };

  const onTouchEnd = () => {
    if (distanza >= 70 && attivo) {
      void aggiorna();
    }
    partenza.current = 0;
    setDistanza(0);
  };

  return { distanza, inCorso, gesti: { onTouchStart, onTouchMove, onTouchEnd } };
}
