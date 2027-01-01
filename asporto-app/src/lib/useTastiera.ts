import { useEffect, useState } from 'react';

/**
 * Quanti pixel in fondo alla pagina sono coperti dalla tastiera: serve a tenerci sopra un campo che sta in basso.
 * Nella Girasole App è 0, perché lì è già la pagina ad accorciarsi.
 */
export function useTastiera(attiva: boolean): number {
  const [coperti, setCoperti] = useState(0);
  useEffect(() => {
    const vista = window.visualViewport;
    if (!attiva || !vista) return;
    // Con lo zoom a due dita la vista è più piccola senza che ci sia la tastiera
    const misura = () => setCoperti(vista.scale > 1.05 ? 0 : Math.max(0, Math.round(window.innerHeight - vista.height - vista.offsetTop)));
    misura();
    vista.addEventListener('resize', misura);
    vista.addEventListener('scroll', misura);
    return () => {
      vista.removeEventListener('resize', misura);
      vista.removeEventListener('scroll', misura);
      setCoperti(0);
    };
  }, [attiva]);
  return coperti;
}
