import type { CustomizedItem } from '../../types/entities';

/** "senza mozzarella, + funghi, ben cotta" */
export function dettagliPiatto(i: CustomizedItem): string {
  return [
    ...i.removedIngredients.map(r => `senza ${r.toLowerCase()}`),
    ...i.addedIngredients.map(a => `+ ${a.nome.toLowerCase()}`),
    ...(i.notes ? [i.notes] : []),
  ].join(', ');
}
