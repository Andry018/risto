import { describe, it, expect } from 'vitest';
import { righeConto, importoScelta, righePagate, quotaRomana, daPagare, romanaInCorso, divisioneIniziata, type Scelta } from '../conto';
import type { Order, Pagamento } from '../../types/entities';

const r = (nome: string, quantity: number, prezzo_unitario: number) => ({ nome, quantity, prezzo_unitario });
const carrello = [r('COPERTO', 4, 2), r('Tagliere', 1, 14), r('Margherita', 2, 6), r('Diavola', 1, 7.5), r('Pizza Girasole', 1, 12), r('Birra', 4, 5)];
const ordine = (extra: Partial<Order> = {}): Order => ({
  id: 'o', created_at: '', nome_cliente: 'T2', orario_ritiro: '', status: 'IN_ATTESA', totale: 73.5, carrello, pagamenti: [], ...extra,
});
/** Fa pagare la scelta (per nome) come il pannello e restituisce l'ordine aggiornato e l'importo. */
function paga(o: Order, perNome: Record<string, number>, divisiNome: Record<string, number> = {}) {
  const chiave = (nome: string) => righeConto(o).find(x => x.nome === nome)!.k;
  const divisi = Object.fromEntries(Object.entries(divisiNome).map(([n, v]) => [chiave(n), v]));
  const righe = righeConto(o, divisi);
  const scelta: Scelta = Object.fromEntries(Object.entries(perNome).map(([n, v]) => [chiave(n), v]));
  const importo = importoScelta(o, righe, scelta);
  const p: Pagamento = { id: 'x', importo, metodo: 'contanti', at: '', righe: righePagate(righe, scelta) };
  // JSON come nel database: le frazioni devono sopravvivere al salvataggio
  return { importo, ordine: JSON.parse(JSON.stringify({ ...o, pagamenti: [...(o.pagamenti || []), p] })) as Order };
}

describe('divisione per piatto', () => {
  it('1 coperto, 1 margherita e 1 birra: 13 €, restano 60,50 €', () => {
    const { importo, ordine: dopo } = paga(ordine(), { COPERTO: 1, Margherita: 1, Birra: 1 });
    expect(importo).toBe(13);
    expect(daPagare(dopo)).toBe(60.5);
    expect(righeConto(dopo).find(x => x.nome === 'Birra')?.restano).toBe(3);
  });

  it('tagliere diviso in 3: le quote continuano e i centesimi tornano', () => {
    let o = ordine({ totale: 14, carrello: [r('Tagliere', 1, 14)] });
    const importi: number[] = [];
    let passo = paga(o, { Tagliere: 1 }, { Tagliere: 3 });
    importi.push(passo.importo); o = passo.ordine;
    expect(divisioneIniziata(righeConto(o)[0])).toBe(true);
    expect(righeConto(o)[0].passi).toBe(2);
    for (let i = 0; i < 2; i++) { passo = paga(o, { Tagliere: 1 }); importi.push(passo.importo); o = passo.ordine; }
    expect(importi).toEqual([4.67, 4.67, 4.66]);
    expect(daPagare(o)).toBe(0);
    expect(righeConto(o)[0].restano).toBe(0);
  });

  it('sconto in proporzione: la somma dei pagamenti è il totale scontato', () => {
    let o = ordine({ totale: 66.15 });
    let somma = 0;
    for (const s of [{ COPERTO: 1, Diavola: 1 }, { COPERTO: 1, Tagliere: 1, Birra: 2 }, { COPERTO: 2, Margherita: 2, 'Pizza Girasole': 1, Birra: 2 }]) {
      const p = paga(o, s as Record<string, number>); somma += p.importo; o = p.ordine;
    }
    expect(Math.round(somma * 100)).toBe(6615);
    expect(daPagare(o)).toBe(0);
  });

  it('piatti aggiunti dopo un pagamento restano da pagare', () => {
    const { ordine: dopo } = paga(ordine(), { Birra: 4 });
    const con = { ...dopo, totale: 78.5, carrello: [...carrello.slice(0, 5), r('Birra', 5, 5)] };
    expect(righeConto(con).find(x => x.nome === 'Birra')?.restano).toBe(1);
    expect(daPagare(con)).toBe(58.5);
  });
});

describe('alla romana', () => {
  it('60,50 € in 4: 15,13 + 15,13 + 15,12 + 15,12', () => {
    let saldo = 60.5;
    const quote: number[] = [];
    for (let n = 4; n > 0; n--) { const q = quotaRomana(saldo, n); quote.push(q); saldo = Math.round((saldo - q) * 100) / 100; }
    expect(quote).toEqual([15.13, 15.13, 15.12, 15.12]);
    expect(saldo).toBe(0);
  });

  it('dopo una quota alla romana chi paga i piatti non paga mai più del saldo', () => {
    const o = ordine({ pagamenti: [{ id: 'a', importo: 70, metodo: 'carta', at: '', restanti: 1 }] });
    expect(romanaInCorso(o)).toBe(1);
    expect(paga(o, { Tagliere: 1 }).importo).toBe(3.5);
  });
});
