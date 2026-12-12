import { describe, it, expect } from 'vitest';
import { applyGlutenFreePrice, glutenFreeBasePrice } from '../glutenFree';
import { calculateItemPrice } from '../priceUtils';
import { addedIngredientsFromStoredOrderLine, calculateRemovalsPrice } from '../orderCarrelloMap';
import type { Ingredient } from '../../types/entities';

const ing = (nome: string, prezzo: number, prezzo_rimozione = 0): Ingredient =>
  ({ id: nome, nome, prezzo, prezzo_rimozione, disponibile: true });

const ingredients = [
  ing('Pomodoro', 0), ing('Mozzarella', 0.5, 1), ing('Salame Piccante', 1.5),
  ing('Funghi', 1), ing('Carciofi', 1), ing('Prosciutto Cotto', 1.5), ing('Rucola', 1),
];

const pizza = (nome: string, prezzo: number, ingredienti: string[], extra: Partial<{ added: { nome: string; prezzo: number }[]; removed: string[] }> = {}) => ({
  nome, prezzo, categoria: 'Pizze Rosse', ingredienti, quantity: 1,
  addedIngredients: [{ nome: 'Senza Glutine', prezzo: 5 }, ...(extra.added ?? [])],
  removedIngredients: extra.removed ?? [],
});

const totale = (item: Parameters<typeof applyGlutenFreePrice>[0] & { quantity: number }) =>
  calculateItemPrice(applyGlutenFreePrice(item, ingredients, 5), ingredients);

describe('pizza senza glutine = base 5 € + ingredienti sopra', () => {
  it('Margherita: solo la base (pomodoro e mozzarella sono compresi)', () => {
    expect(totale(pizza('Margherita', 4, ['Pomodoro', 'Mozzarella']))).toBe(5);
  });

  it('Diavola: base + salame piccante', () => {
    expect(totale(pizza('Diavola', 5.5, ['Pomodoro', 'Mozzarella', 'Salame Piccante']))).toBe(6.5);
  });

  it('Capricciosa: base + cotto + funghi + carciofi', () => {
    expect(totale(pizza('Capricciosa', 6.5, ['Pomodoro', 'Mozzarella', 'Prosciutto Cotto', 'Funghi', 'Carciofi']))).toBe(8.5);
  });

  it('ingrediente tolto: non si paga', () => {
    expect(totale(pizza('Diavola', 5.5, ['Pomodoro', 'Mozzarella', 'Salame Piccante'], { removed: ['Salame Piccante'] }))).toBe(5);
  });

  it('mozzarella tolta: la base resta 5 € (niente sconto rimozione)', () => {
    expect(totale(pizza('Margherita', 4, ['Pomodoro', 'Mozzarella'], { removed: ['Mozzarella'] }))).toBe(5);
  });

  it('aggiunta in più: si somma al suo prezzo', () => {
    expect(totale(pizza('Margherita', 4, ['Pomodoro', 'Mozzarella'], { added: [{ nome: 'Rucola', prezzo: 1 }] }))).toBe(6);
  });

  it('pizza cara con ingredienti economici: la differenza può essere negativa', () => {
    const item = applyGlutenFreePrice(pizza('Speciale', 9, ['Pomodoro', 'Mozzarella', 'Funghi']), ingredients, 5);
    expect(item.addedIngredients[0].prezzo).toBe(-3);
    expect(calculateItemPrice(item, ingredients)).toBe(6);
  });

  it('quantità 2', () => {
    expect(totale({ ...pizza('Diavola', 5.5, ['Pomodoro', 'Mozzarella', 'Salame Piccante']), quantity: 2 })).toBe(13);
  });

  it('non tocca le pizze normali né le altre categorie', () => {
    const normale = { ...pizza('Margherita', 4, ['Pomodoro', 'Mozzarella']), addedIngredients: [] };
    expect(applyGlutenFreePrice(normale, ingredients, 5)).toBe(normale);
    const primo = { ...pizza('Carbonara', 9, []), categoria: 'Primi', addedIngredients: [{ nome: 'Senza Glutine', prezzo: 2 }] };
    expect(applyGlutenFreePrice(primo, ingredients, 5)).toBe(primo);
  });

  it('la base si prende dalla variante "Senza Glutine" delle pizze', () => {
    const variants = [{ id: 'x', label: 'Senza Glutine', price: 6, categories: 'Pizze Rosse,Pizze Bianche', section: 'S', style: 'gold' as const, stackable: false, order: 1 }];
    expect(glutenFreeBasePrice('Pizze Rosse', variants)).toBe(6);
    expect(glutenFreeBasePrice('Pizze Speciali', variants)).toBe(5);
  });
});

describe('riapertura ordine salvato con pizza senza glutine', () => {
  it('la riga Senza Glutine riprende il valore dal prezzo salvato', () => {
    // Diavola SG salvata a 6,50 (5,50 + 1,00)
    const rows = addedIngredientsFromStoredOrderLine(
      { nome: 'Diavola', quantity: 1, prezzo_unitario: 6.5, modifiche: { aggiunte: ['Senza Glutine'] } },
      ingredients, 5.5, 0);
    expect(rows).toEqual([{ nome: 'Senza Glutine', prezzo: 1 }]);
  });

  it('con differenza negativa e altre aggiunte', () => {
    // Speciale 9 € SG = 6 € + rucola 1 € = 7 €
    const rows = addedIngredientsFromStoredOrderLine(
      { nome: 'Speciale', quantity: 1, prezzo_unitario: 7, modifiche: { aggiunte: ['Senza Glutine', 'Rucola'] } },
      ingredients, 9, 0);
    expect(rows).toEqual([{ nome: 'Senza Glutine', prezzo: -3 }, { nome: 'Rucola', prezzo: 1 }]);
  });

  it('con rimozione', () => {
    // Margherita SG senza mozzarella: salvata a 5 €; rimozione vale 1 €
    const removals = calculateRemovalsPrice(['Mozzarella'], ingredients);
    const rows = addedIngredientsFromStoredOrderLine(
      { nome: 'Margherita', quantity: 1, prezzo_unitario: 5, modifiche: { aggiunte: ['Senza Glutine'], rimozioni: ['Mozzarella'] } },
      ingredients, 4, removals);
    expect(4 + rows[0].prezzo - removals).toBe(5);
  });
});
