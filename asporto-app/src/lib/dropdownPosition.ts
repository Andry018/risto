/** Distanza tra pulsante e menu, e margine minimo dal bordo dello schermo. */
const GAP = 6;
const MARGIN = 8;

interface Size { width: number; height: number }

/**
 * Posizione (fixed) di un menu a tendina allineato al bordo destro del pulsante: si apre sotto,
 * oppure sopra se sotto non ci sta, e resta sempre tutto dentro lo schermo.
 */
export function dropdownPosition(
  trigger: { top: number; bottom: number; right: number },
  panel: Size,
  viewport: Size,
): { top: number; left: number } {
  const below = trigger.bottom + GAP;
  const fitsBelow = below + panel.height <= viewport.height - MARGIN;
  const top = fitsBelow ? below : trigger.top - GAP - panel.height;
  const clamp = (v: number, size: number, max: number) => Math.max(MARGIN, Math.min(v, max - size - MARGIN));
  return {
    top: clamp(top, panel.height, viewport.height),
    left: clamp(trigger.right - panel.width, panel.width, viewport.width),
  };
}
