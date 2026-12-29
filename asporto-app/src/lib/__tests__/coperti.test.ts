import { describe, expect, it } from 'vitest';
import { cambiaCoperti, carrelloCoperti } from '../comandaCassa';
import { conCoperti } from '../coperti';
import type { CustomizedItem, Product } from '../../types/entities';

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
  it('con 0 coperti toglie la riga', () => {
    const r = conCoperti({ carrello }, 0, 2);
    expect(r.carrello).toEqual([carrello[1]]);
    expect(r.totale).toBe(12);
  });
});

describe('cambiaCoperti', () => {
  const coperto = { id: 'c', nome: 'COPERTO', prezzo: 2, categoria: 'Servizio' } as Product;
  const pizza = { id: 'p', uniqueId: 'p', nome: 'Margherita', quantity: 1 } as CustomizedItem;
  it('un tavolo aperto con 0 coperti parte vuoto', () => {
    expect(carrelloCoperti(coperto, 0)).toEqual([]);
  });
  it('aggiorna, toglie con 0 e rimette la riga', () => {
    const con2 = [...carrelloCoperti(coperto, 2), pizza];
    expect(cambiaCoperti(con2, 5, coperto)[0].quantity).toBe(5);
    expect(cambiaCoperti(con2, 0, coperto)).toEqual([pizza]);
    expect(cambiaCoperti([pizza], 3, coperto).map(i => [i.nome, i.quantity])).toEqual([['COPERTO', 3], ['Margherita', 1]]);
  });
});
