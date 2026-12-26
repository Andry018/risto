import type { Order, Pagamento } from '../types/entities';
import { roundCents } from './priceUtils';

/** Sotto questa soglia una riga è pagata tutta (le quote tipo 1/3 lasciano residui di virgola). */
const EPS = 1e-6;

export interface RigaConto {
  /** stessa ricetta, stessa uscita, stesso prezzo = stessa riga */
  k: string;
  nome: string;
  dettagli: string[];
  quantity: number;
  /** prezzo di un pezzo, aggiunte comprese */
  prezzo: number;
  /** pezzi ancora da pagare: può essere una frazione se il piatto si paga in più persone */
  restano: number;
  /** quanti pezzi vale un tocco su "+": 1 di norma, meno se il piatto è diviso */
  quota: number;
  /** quanti tocchi servono per pagare tutta la riga */
  passi: number;
}

/** riga → passi scelti da chi paga adesso */
export type Scelta = Record<string, number>;

type OrdineConto = Pick<Order, 'carrello' | 'totale' | 'pagamenti'>;

export function giaPagato(ordine: Pick<Order, 'pagamenti'>): number {
  return roundCents((ordine.pagamenti || []).reduce((s, p) => s + p.importo, 0));
}

export function daPagare(ordine: Pick<Order, 'totale' | 'pagamenti'>): number {
  return Math.max(0, roundCents(Number(ordine.totale) - giaPagato(ordine)));
}

/** Totale prima dello sconto */
export function totalePieno(ordine: Pick<Order, 'carrello'>): number {
  return roundCents((ordine.carrello || []).reduce((s, i) => s + (i.prezzo_unitario ?? 0) * i.quantity, 0));
}

/**
 * Righe del conto con quanto resta da pagare. `divisi`: piatti che si sta scegliendo di pagare in N persone.
 * Una divisione già iniziata (qualcuno ha pagato la sua quota) continua con le stesse quote.
 */
export function righeConto(ordine: OrdineConto, divisi: Record<string, number> = {}): RigaConto[] {
  const righe = new Map<string, RigaConto>();
  for (const i of ordine.carrello || []) {
    const prezzo = i.prezzo_unitario ?? 0;
    const aggiunte = [...(i.modifiche?.aggiunte || [])].sort();
    const rimozioni = [...(i.modifiche?.rimozioni || [])].sort();
    const note = i.modifiche?.note || '';
    const k = [i.nome, i.portata || '', aggiunte.join(','), rimozioni.join(','), note, prezzo.toFixed(2)].join('|');
    const riga = righe.get(k);
    if (riga) { riga.quantity += i.quantity; continue; }
    righe.set(k, {
      k, nome: i.nome, prezzo, quantity: i.quantity, restano: 0, quota: 1, passi: 0,
      dettagli: [...aggiunte.map(a => `+ ${a}`), ...rimozioni.map(r => `senza ${r}`), ...(note ? [note] : [])],
    });
  }
  const pagate = new Map<string, number>();
  const ultimaQuota = new Map<string, number>();
  for (const p of ordine.pagamenti || []) {
    for (const r of p.righe || []) {
      pagate.set(r.k, (pagate.get(r.k) || 0) + r.unita);
      if (r.quota) ultimaQuota.set(r.k, r.quota);
    }
  }
  for (const riga of righe.values()) {
    const restano = riga.quantity - (pagate.get(riga.k) || 0);
    riga.restano = restano < EPS ? 0 : restano;
    if (riga.restano === 0) continue;
    const iniziata = Math.abs(riga.restano - Math.round(riga.restano)) > EPS;
    if (iniziata) riga.quota = ultimaQuota.get(riga.k) || riga.restano;
    else if (divisi[riga.k] > 0) riga.quota = divisi[riga.k] > 1 ? riga.restano / divisi[riga.k] : 1;
    // Es. 2 bottiglie in 4: pagate due quote ne resta 1 intera, ma chi manca paga ancora mezza
    else if (ultimaQuota.has(riga.k)) riga.quota = ultimaQuota.get(riga.k)!;
    riga.passi = Math.max(1, Math.round(riga.restano / riga.quota));
  }
  return [...righe.values()];
}

/** true se un piatto è già stato pagato in parte: le quote non si possono più cambiare. */
export function divisioneIniziata(riga: RigaConto): boolean {
  return Math.abs(riga.restano - Math.round(riga.restano)) > EPS;
}

function sceltoTutto(righe: RigaConto[], scelta: Scelta): boolean {
  return righe.every(r => r.restano === 0 || (scelta[r.k] || 0) >= r.passi);
}

/**
 * Quanto paga chi ha preso i piatti scelti. Lo sconto vale in proporzione. Chi prende tutto quello che
 * resta paga esattamente il saldo: così i centesimi degli arrotondamenti tornano sempre.
 */
export function importoScelta(ordine: OrdineConto, righe: RigaConto[], scelta: Scelta): number {
  const saldo = daPagare(ordine);
  const scelte = righe.filter(r => (scelta[r.k] || 0) > 0);
  if (scelte.length === 0) return 0;
  if (sceltoTutto(righe, scelta)) return saldo;
  const pieno = totalePieno(ordine);
  const ratio = pieno > 0 ? Number(ordine.totale) / pieno : 1;
  const somma = scelte.reduce((s, r) => s + r.prezzo * Math.min(r.restano, r.quota * scelta[r.k]), 0);
  return Math.min(saldo, roundCents(somma * ratio));
}

/** Cosa scrivere nel pagamento per ricordare quali pezzi sono stati pagati. */
export function righePagate(righe: RigaConto[], scelta: Scelta): NonNullable<Pagamento['righe']> {
  return righe.filter(r => (scelta[r.k] || 0) > 0).map(r => {
    const unita = scelta[r.k] >= r.passi ? r.restano : r.quota * scelta[r.k];
    return r.quota === 1 ? { k: r.k, unita } : { k: r.k, unita, quota: r.quota };
  });
}

/** Quota alla romana: i primi pagano il centesimo in più, l'ultimo salda il resto. */
export function quotaRomana(saldo: number, persone: number): number {
  return persone <= 1 ? saldo : Math.ceil(Math.round(saldo * 100) / persone) / 100;
}

/** Persone che mancano se una divisione alla romana è stata lasciata a metà. */
export function romanaInCorso(ordine: Pick<Order, 'pagamenti'>): number | null {
  const ultimo = (ordine.pagamenti || []).at(-1);
  return ultimo?.restanti ? ultimo.restanti : null;
}
