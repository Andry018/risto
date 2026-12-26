import { describe, expect, it } from 'vitest';
import { conCoperti } from '../coperti';

const mod = { aggiunte: [], rimozioni: [], note: '' };
const carrello = [
  { nome: 'COPERTO', quantity: 4, prezzo_unitario: 2, modifiche: mod },
  { nome: 'Margherita', quantity: 2, prezzo_unitario: 6, portata: '2' as const, modifiche: mod },
];

describe('conCoperti', () => {
  it('aggiorna la riga e il totale senza toccare i piatti', () => {
    const r = conCoperti({ carrello }, 5, 2);
    expect(r.totale).toBe(22);
    expect(r.carrello[0].quantity).toBe(5);
    expect(r.carrello[1]).toEqual(carrello[1]);
  });
  it('mantiene lo sconto della cassa', () => {
    expect(conCoperti({ carrello, sconto_tipo: 'percentuale', sconto_valore: 10 }, 5, 2).totale).toBe(19.8);
  });
  it('aggiunge il coperto se manca', () => {
    const r = conCoperti({ carrello: [carrello[1]] }, 3, 2);
    expect(r.carrello).toHaveLength(2);
    expect(r.totale).toBe(18);
  });
});
