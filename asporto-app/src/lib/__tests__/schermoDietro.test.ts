import { describe, it, expect } from 'vitest';
import { datiSchermo } from '../schermoDietro';
import type { CustomizedItem } from '../../types/entities';

const riga = (p: Partial<CustomizedItem>): CustomizedItem => ({
  id: 'x', uniqueId: 'x', nome: 'Margherita', prezzo: 6, categoria: 'Pizze', quantity: 1,
  addedIngredients: [], removedIngredients: [], notes: '', ...p,
} as CustomizedItem);

const base = { tavolo: '6', coperti: 2, allergie: '', total: 0, ingredients: [], nuovi: new Map<string, number>(), daInviare: 0 };

describe('datiSchermo', () => {
  it('senza tavolo manda solo tavolo null', () => {
    expect(datiSchermo({ ...base, tavolo: null, cart: [] })).toEqual({ tavolo: null });
  });

  it('ordina per uscita, mette il coperto in fondo e riporta modifiche e nuovi', () => {
    const d = datiSchermo({
      ...base,
      nuovi: new Map([['b', 1]]),
      cart: [
        riga({ uniqueId: 'c', nome: 'COPERTO', categoria: 'Servizio', quantity: 2, prezzo: 1.5 }),
        riga({ uniqueId: 'b', nome: 'Tiramisù', portata: '2' }),
        riga({ uniqueId: 'a', portata: '1', addedIngredients: [{ nome: 'bufala', prezzo: 2 }], removedIngredients: ['basilico'], notes: 'ben cotta' }),
      ],
    });
    expect(d.righe?.map(r => r.nome)).toEqual(['Margherita', 'Tiramisù', 'COPERTO']);
    expect(d.righe?.[0].dettagli).toBe('+ bufala · senza basilico · ben cotta');
    expect(d.righe?.map(r => r.nuovo)).toEqual([false, true, false]);
    expect(d.piuUscite).toBe(true);
  });
});
