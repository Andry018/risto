import { describe, it, expect } from 'vitest';
import { carrelloCoperti, carrelloDaOrdine, carrelloPerOrdine, categorieMenu, dividiPerStampa, filtraProdotti, righeAggiunte } from '../comandaCassa';
import { qtyByKey } from '../orderPending';
import type { CustomizedItem, Ingredient, Product } from '../../types/entities';

const prodotto = (nome: string, categoria: string, over: Partial<Product> = {}): Product =>
  ({ id: nome, nome, prezzo: 8, categoria, disponibile: true, ingredienti: [], ...over } as Product);
const riga = (nome: string, categoria: string, over: Partial<CustomizedItem> = {}): CustomizedItem =>
  ({ ...prodotto(nome, categoria), quantity: 1, addedIngredients: [], removedIngredients: [], notes: '', uniqueId: nome, portata: '1', ...over });
const ingrediente = (nome: string, over: Partial<Ingredient> = {}): Ingredient =>
  ({ id: nome, nome, prezzo: 1.5, prezzo_rimozione: 0, disponibile: true, ...over } as Ingredient);
const nomi = (l: { nome: string }[]) => l.map(x => x.nome);

describe('carrello e ordine', () => {
  const ingredienti = [ingrediente('Bufala', { prezzo: 2 }), ingrediente('Basilico', { prezzo_rimozione: 0.5 })];

  it('salva il prezzo di un pezzo con aggiunte e rimozioni', () => {
    const cart = [riga('MARGHERITA', 'Pizze Rosse', { quantity: 3, addedIngredients: [{ nome: 'Bufala', prezzo: 2 }], removedIngredients: ['basilico'], notes: 'ben cotta', portata: '2' })];
    expect(carrelloPerOrdine(cart, ingredienti)).toEqual([{
      nome: 'MARGHERITA', quantity: 3, prezzo_unitario: 9.5, portata: '2',
      modifiche: { aggiunte: ['Bufala'], rimozioni: ['basilico'], note: 'ben cotta' },
    }]);
  });

  it('non scende mai sotto zero', () => {
    expect(carrelloPerOrdine([riga('X', 'Fritti', { prezzo: 1, removedIngredients: ['Y'] })], [ingrediente('Y', { prezzo_rimozione: 4 })])[0].prezzo_unitario).toBe(0);
  });

  it('andata e ritorno: stesse righe, stessi prezzi', () => {
    const prodotti = [prodotto('MARGHERITA', 'Pizze Rosse')];
    const cart = [riga('MARGHERITA', 'Pizze Rosse', { quantity: 2, addedIngredients: [{ nome: 'Bufala', prezzo: 2 }], removedIngredients: ['Basilico'], notes: 'x' })];
    const salvato = carrelloPerOrdine(cart, ingredienti);
    const riletto = carrelloDaOrdine({ carrello: salvato }, prodotti, ingredienti);
    expect(qtyByKey(riletto)).toEqual(qtyByKey(cart));
    expect(carrelloPerOrdine(riletto, ingredienti)).toEqual(salvato);
  });

  it('un piatto tolto dal menu resta sul conto col prezzo salvato', () => {
    const [r] = carrelloDaOrdine({ carrello: [{ nome: 'TORTA', quantity: 1, prezzo_unitario: 12 }] }, [], []);
    expect(r).toMatchObject({ nome: 'TORTA', prezzo: 12, categoria: 'Generale', notes: '' });
  });
});

describe('stampa', () => {
  it('bevande, dolci e caffè in sala, il resto in cucina, il coperto da nessuna parte', () => {
    const { cucina, sala } = dividiPerStampa([
      ...carrelloCoperti(prodotto('COPERTO', 'Servizio'), 4), riga('NAPOLI', 'Pizze Rosse'), riga('ACQUA', 'Bevande'),
      riga('TIRAMISÙ', 'Dolci'), riga('CAFFÈ', 'Caffè e Liquori'), riga('TORTA', 'EXTRA'),
    ]);
    expect(nomi(cucina)).toEqual(['NAPOLI', 'TORTA']);
    expect(nomi(sala)).toEqual(['ACQUA', 'TIRAMISÙ', 'CAFFÈ']);
  });

  it('stampa solo le righe cresciute, intere o solo i pezzi in più', () => {
    const prima = qtyByKey([riga('NAPOLI', 'Pizze Rosse', { quantity: 2 }), riga('ACQUA', 'Bevande')]);
    const cart = [riga('NAPOLI', 'Pizze Rosse', { quantity: 3 }), riga('ACQUA', 'Bevande'), riga('DIAVOLA', 'Pizze Rosse', { quantity: 2 }), riga('COPERTO', 'Servizio')];
    const quantita = (soloDifferenza: boolean) => righeAggiunte(cart, prima, soloDifferenza).map(r => [r.nome, r.quantity]);
    expect(quantita(false)).toEqual([['NAPOLI', 3], ['DIAVOLA', 2]]);
    expect(quantita(true)).toEqual([['NAPOLI', 1], ['DIAVOLA', 2]]);
  });
});

describe('griglia prodotti', () => {
  const prodotti = [
    prodotto('NAPOLI', 'Pizze Rosse', { ingredienti: ['Acciughe'] }), prodotto('CRUDITA', 'Pizze Bianche'), prodotto('ACQUA', 'Bevande'),
    prodotto('FINITA', 'Pizze Rosse', { disponibile: false }), prodotto('POKE', 'Zuppe'), prodotto('TORTA', 'EXTRA'),
  ];

  it('mostra solo le categorie con prodotti, le non previste in fondo, EXTRA mai', () => {
    expect(categorieMenu(prodotti).map(c => c.label)).toEqual(['Pizze', 'Bevande', 'Zuppe']);
  });

  it('filtra per categoria, testo e disponibilità', () => {
    const filtra = (cat: string | null, cerca = '', ing: Ingredient[] = []) => nomi(filtraProdotti(prodotti, ing, cat, cerca));
    expect(filtra('Pizze')).toEqual(['NAPOLI', 'CRUDITA']);
    expect(filtra('Zuppe')).toEqual(['POKE']);
    expect(filtra(null, 'nap')).toEqual(['NAPOLI']);
    expect(filtra('Pizze', '', [ingrediente('Acciughe', { disponibile: false })])).toEqual(['CRUDITA']);
  });
});
