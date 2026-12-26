import type { Order } from '../types/entities';
import { roundCents } from './priceUtils';

export interface Sconto {
  tipo: 'percentuale' | 'fisso' | null;
  valore: number;
}

export const NESSUNO_SCONTO: Sconto = { tipo: null, valore: 0 };

export function applySconto(total: number, sconto: Sconto): number {
  if (sconto.tipo === 'percentuale') return roundCents(total * (1 - sconto.valore / 100));
  if (sconto.tipo === 'fisso') return roundCents(Math.max(0, total - sconto.valore));
  return roundCents(total);
}

export function scontoFromOrder(order: Pick<Order, 'sconto_tipo' | 'sconto_valore'>): Sconto {
  const valore = Number(order.sconto_valore || 0);
  return order.sconto_tipo && valore > 0 ? { tipo: order.sconto_tipo, valore } : NESSUNO_SCONTO;
}

/** Campi da salvare sull'ordine: sempre presenti, così togliere lo sconto lo toglie anche dal DB. */
export function scontoToOrder(sconto: Sconto): { sconto_tipo: Sconto['tipo']; sconto_valore: number | null } {
  return { sconto_tipo: sconto.tipo, sconto_valore: sconto.tipo ? sconto.valore : null };
}

export function sameSconto(a: Sconto, b: Sconto): boolean {
  return a.tipo === b.tipo && (a.tipo === null || a.valore === b.valore);
}

/** "10%" oppure "-€5.00" (per ricevuta e pre-conto) */
export function scontoLabel(sconto: Sconto): string | undefined {
  if (sconto.tipo === 'percentuale') return `${sconto.valore}%`;
  if (sconto.tipo === 'fisso') return `-€${sconto.valore.toFixed(2)}`;
  return undefined;
}
