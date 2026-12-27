import { describe, it, expect } from 'vitest';
import type { CustomizedItem } from '../../types/entities';
import { nonInviati, riallinea, sottrai } from '../comanda';
import { qtyByKey } from '../orderPending';

const riga = (nome: string, quantity: number, notes = ''): CustomizedItem => ({
  id: nome, nome, prezzo: 5, categoria: nome === 'COPERTO' ? 'Servizio' : 'Pizze Rosse', disponibile: true, ingredienti: [],
  quantity, notes, addedIngredients: [], removedIngredients: [], uniqueId: `${nome}${notes}`, portata: nome === 'COPERTO' ? undefined : '1',
});
const come = (c: CustomizedItem[]) => c.map(i => `${i.nome}${i.notes}x${i.quantity}`).join(' ');

describe('riallinea', () => {
  const salvato = [riga('COPERTO', 2), riga('Margherita', 1)];

  it('fa entrare i piatti dell\'altro dispositivo e tiene quelli da inviare', () => {
    const mio = [...salvato, riga('Birra', 1)];
    const server = [...salvato, riga('Acqua', 2)];
    expect(come(riallinea(mio, qtyByKey(salvato), server))).toBe('COPERTOx2 Margheritax1 Birrax1 Acquax2');
  });
  it('somma se tutti e due aggiungono lo stesso piatto', () => {
    const due = [riga('COPERTO', 2), riga('Margherita', 2)];
    expect(come(riallinea(due, qtyByKey(salvato), due))).toBe('COPERTOx2 Margheritax3');
  });
  it('toglie quello che ha tolto l\'altro, senza andare sotto zero', () => {
    const mio = [riga('COPERTO', 2), riga('Birra', 1)];
    expect(come(riallinea(mio, qtyByKey(salvato), [riga('COPERTO', 2)]))).toBe('COPERTOx2 Birrax1');
  });
  it('tavolo appena aperto da entrambi: il coperto non raddoppia', () => {
    const mio = [riga('COPERTO', 4), riga('Birra', 1)];
    const server = [riga('COPERTO', 4), riga('Margherita', 1)];
    expect(come(riallinea(mio, new Map(), server))).toBe('COPERTOx4 Birrax1 Margheritax1');
    expect(come(riallinea(mio, qtyByKey([riga('COPERTO', 4)]), server))).toBe('COPERTOx4 Birrax1 Margheritax1');
  });
  it('note diverse sono righe diverse', () => {
    const server = [...salvato, riga('Margherita', 1, 'ben cotta')];
    expect(come(riallinea(salvato, qtyByKey(salvato), server))).toBe('COPERTOx2 Margheritax1 Margheritaben cottax1');
  });
});

it('sottrai toglie dal fondo e spezza le righe', () => {
  expect(come(sottrai([riga('A', 1), riga('B', 1), riga('A', 3)], new Map(qtyByKey([riga('A', 2)]))))).toBe('Ax1 Bx1 Ax1');
});
it('nonInviati tiene il coperto', () => {
  const inviati = qtyByKey([riga('COPERTO', 2), riga('A', 1)]);
  expect(come(nonInviati([riga('COPERTO', 2), riga('A', 3)], inviati))).toBe('COPERTOx2 Ax2');
});
