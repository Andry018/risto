import type { CustomizedItem, Order, Pagamento } from '../types/entities';
import { COPERTO } from './coperti';
import { getItemKey, qtyByKey } from './orderPending';

/** Il conto da cui si è partiti per fare le modifiche: il server applica solo la differenza
 *  (vedi `salva_comanda` nelle migrazioni), così due dispositivi sullo stesso tavolo non si cancellano i piatti. */
export type BaseComanda = Pick<Order, 'carrello' | 'nome_cliente' | 'sconto_tipo' | 'sconto_valore' | 'status'>;

/** Soldi presi adesso. `solo_se_aperto`: da scrivere solo se il conto non si può più chiudere (è cresciuto). */
export type Incasso = Pagamento & { solo_se_aperto?: boolean };

export function baseDa(o: Partial<Order>): BaseComanda {
  return {
    carrello: o.carrello || [], nome_cliente: o.nome_cliente || '', status: o.status || 'IN_ATTESA',
    sconto_tipo: o.sconto_tipo ?? null, sconto_valore: o.sconto_valore ?? null,
  };
}

/** Toglie dal carrello le quantità indicate, dal fondo. */
export function sottrai(cart: CustomizedItem[], quantita: Map<string, number>): CustomizedItem[] {
  const resta = new Map(quantita);
  const out: CustomizedItem[] = [];
  for (const item of [...cart].reverse()) {
    const k = getItemKey(item);
    const via = Math.min(item.quantity, resta.get(k) || 0);
    resta.set(k, (resta.get(k) || 0) - via);
    if (item.quantity > via) out.unshift(via ? { ...item, quantity: item.quantity - via } : item);
  }
  return out;
}

/**
 * Porta nel carrello a schermo quello che è cambiato sul server, lasciando le modifiche non ancora inviate.
 * `salvato` = quantità dell'ultimo conto noto. Il COPERTO non si somma: se è cambiato sul server vale quel numero.
 */
export function riallinea(cart: CustomizedItem[], salvato: Map<string, number>, server: CustomizedItem[]): CustomizedItem[] {
  const nuove = qtyByKey(server);
  const mie = qtyByKey(cart);
  const via = new Map<string, number>();
  const aggiungi = new Map<string, number>();
  for (const k of new Set([...salvato.keys(), ...nuove.keys()])) {
    const n = nuove.get(k) || 0;
    if (n === (salvato.get(k) || 0)) continue;
    const d = n - (k.startsWith(`${COPERTO}|`) ? mie.get(k) || 0 : salvato.get(k) || 0);
    if (d > 0) aggiungi.set(k, d);
    else if (d < 0) via.set(k, -d);
  }
  const out = sottrai(cart, via);
  for (const [k, d] of aggiungi) {
    const i = out.findIndex(r => getItemKey(r) === k);
    if (i >= 0) out[i] = { ...out[i], quantity: out[i].quantity + d };
    else out.push({ ...server.find(r => getItemKey(r) === k)!, quantity: d });
  }
  return out;
}

/** Piatti non ancora inviati. Il COPERTO resta com'è: serve per aprire il conto nuovo. */
export function nonInviati(cart: CustomizedItem[], inviati: Map<string, number>): CustomizedItem[] {
  return sottrai(cart, new Map([...inviati].filter(([k]) => !k.startsWith(`${COPERTO}|`))));
}
