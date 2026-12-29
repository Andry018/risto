import type { Order } from '../types/entities';
import { totalePieno } from './conto';
import { applySconto, scontoFromOrder } from './sconto';

export const COPERTO = 'COPERTO';

/** Comanda con il numero di coperti cambiato: riga COPERTO e totale (sconto compreso) aggiornati insieme. Con 0 la riga sparisce. */
export function conCoperti(
  ordine: Pick<Order, 'carrello' | 'sconto_tipo' | 'sconto_valore'>, coperti: number, prezzoCoperto: number,
): Pick<Order, 'carrello' | 'totale'> {
  const altre = (ordine.carrello || []).filter(i => i.nome !== COPERTO);
  const riga = (ordine.carrello || []).find(i => i.nome === COPERTO);
  const carrello = [
    ...(coperti > 0 ? [{ ...(riga ?? { nome: COPERTO, prezzo_unitario: prezzoCoperto, modifiche: { aggiunte: [], rimozioni: [], note: '' } }), quantity: coperti }] : []),
    ...altre,
  ];
  return { carrello, totale: applySconto(totalePieno({ carrello }), scontoFromOrder(ordine)) };
}
