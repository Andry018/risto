import { describe, it, expect } from 'vitest';
import { conAllergie, ordineDaBiglietto, piattoDaRiga, type RigaLetta } from '../biglietti';
import { calculateItemPrice } from '../priceUtils';
import type { Ingredient, Product } from '../../types/entities';

const p = (nome: string, prezzo: number, categoria: string, ingredienti: string[] = [], disponibile = true): Product => ({ id: nome, nome, prezzo, categoria, disponibile, ingredienti });
const ing = (nome: string, prezzo: number, prezzo_rimozione = 0, disponibile = true): Ingredient => ({ id: nome, nome, prezzo, prezzo_rimozione, disponibile });
const MARGHERITA = p('Margherita ', 5, 'Pizze Rosse', ['Pomodoro', 'Mozzarella']);
const DIAVOLA = p('Diavola', 6.5, 'Pizze Rosse', ['Pomodoro', 'Mozzarella', 'Salame Piccante']);
const MIMOSA = p('Mimosa', 8, 'Pizze Speciali', ['Mozzarella', 'Mais']);
const MENU = [MARGHERITA, DIAVOLA, MIMOSA, p('Trancio', 0, 'Secondi'), p('Lasagna', 9, 'Primi', [], false), p('COPERTO', 2, 'Servizio')];
const ING = [ing('Funghi', 1), ing('Mozzarella', 0, 1), ing('Mozzarella di Bufala', 0), ing('Salame Piccante', 1.5), ing('Olive Nere', 1), ing('Olive Verdi', 1), ing('Porcini', 2, 0, false), ing('Pomodoro', 0), ing('Mais', 1)];
const riga = (o: Partial<RigaLetta>): RigaLetta => ({ letto: 'x', quantita: 1, nomeMenu: '', aggiunte: [], rimozioni: [], note: '', sicuro: true, ...o });
const prezzo = (prodotto: Product, o: Partial<RigaLetta>) => calculateItemPrice(piattoDaRiga(prodotto, riga(o), ING).item, ING);

describe('piattoDaRiga', () => {
  it('prezzi del menu con aggiunte, rimozioni e quantità', () => {
    expect(prezzo(MARGHERITA, { quantita: 2 })).toBe(10);
    expect(prezzo(MARGHERITA, { quantita: 2, aggiunte: ['funghi'] })).toBe(12);
    expect(prezzo(MARGHERITA, { rimozioni: ['mozzarella'] })).toBe(4);
    expect(piattoDaRiga(MARGHERITA, riga({ aggiunte: ['Funghi'] }), ING).dubbi).toEqual([]);
  });
  it('senza glutine: base più ingredienti, non un supplemento', () => {
    expect(prezzo(DIAVOLA, { aggiunte: ['Senza Glutine'] })).toBe(6.5);
    expect(prezzo(MARGHERITA, { aggiunte: ['senza glutine'] })).toBe(5);
  });
  it('quello che non ha un prezzo certo va nelle note e si chiede di guardarlo', () => {
    const a = piattoDaRiga(MARGHERITA, riga({ aggiunte: ['olive'], rimozioni: ['cipolla'], note: 'ben cotta' }), ING);
    expect(a.item.addedIngredients).toEqual([]);
    expect(a.item.notes).toBe('con olive, senza cipolla, ben cotta');
    expect(a.dubbi).toHaveLength(2);
    expect(piattoDaRiga(MIMOSA, riga({ aggiunte: ['Senza Glutine'] }), ING).dubbi).toHaveLength(1);
  });
  it('varianti senza prezzo: note, tranne quelle che cambiano la base', () => {
    const { item, dubbi } = piattoDaRiga(MARGHERITA, riga({ aggiunte: ['Cottura ++', 'Bianca'] }), ING);
    expect([item.notes, item.addedIngredients, dubbi]).toEqual(['Cottura ++', [{ nome: 'Bianca', prezzo: 0 }], []]);
  });
  it('finito o senza prezzo: si chiede di guardarlo', () => {
    expect(piattoDaRiga(MENU[4], riga({}), ING).dubbi).toEqual(['È segnato finito']);
    expect(piattoDaRiga(MENU[3], riga({}), ING).dubbi).toEqual(['Nel menu non ha un prezzo']);
    expect(piattoDaRiga(MARGHERITA, riga({ aggiunte: ['Porcini'] }), ING).dubbi).toEqual(['Porcini è segnato finito']);
  });
});

describe('ordineDaBiglietto', () => {
  it('divide riconosciuti e da scegliere; il coperto e le voci inventate non contano', () => {
    const b = { nome: 'Rossi', ora: '20:30', totale: null, allergie: '', sicuro: true, righe: [
      riga({ nomeMenu: 'Margherita' }), riga({ nomeMenu: 'Diavola', sicuro: false }), riga({ nomeMenu: 'Coperto' }), riga({ nomeMenu: 'Inventata' }), riga({}), riga({ nomeMenu: 'Diavola', cancellata: true }),
    ] };
    const { cart, controlli, sciolte } = ordineDaBiglietto(b, MENU, ING);
    expect(cart.map(i => i.id)).toEqual(['Margherita ', 'Diavola', 'Diavola']);
    expect(cart.map(i => controlli[i.uniqueId].dubbi.length)).toEqual([0, 1, 1]);
    expect(sciolte).toHaveLength(3);
  });
});

describe('conAllergie', () => {
  it('le scrive sul primo piatto, solo se ci sono', () => {
    const cart = [piattoDaRiga(MARGHERITA, riga({ note: 'ben cotta' }), ING).item, piattoDaRiga(DIAVOLA, riga({}), ING).item];
    expect(conAllergie(cart, ' noci ').map(i => i.notes)).toEqual(['ben cotta, ALLERGIE: noci', '']);
    expect(conAllergie(cart, '  ')).toBe(cart);
  });
});
