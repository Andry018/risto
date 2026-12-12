import type { Ingredient } from '../types/entities';
import { getProductVariants, type ProductVariant } from './productVariants';
import { roundCents } from './priceUtils';

/**
 * Pizza senza glutine: NON è "prezzo della pizza + supplemento".
 * Si parte dalla base senza glutine (già condita con pomodoro e mozzarella, default 5 €)
 * e si aggiungono gli altri ingredienti della pizza al loro prezzo "aggiunta".
 *   Margherita SG = 5 €      Diavola SG = 5 + Salame Piccante
 *
 * Per non toccare tutti i punti che sommano le aggiunte (POS, cameriere, asporto, stampa),
 * la riga "Senza Glutine" in `addedIngredients` porta la DIFFERENZA tra il prezzo SG e il
 * prezzo normale della pizza: così `prezzo + aggiunte − rimozioni` dà già il prezzo giusto.
 * La differenza può essere negativa (pizza cara con ingredienti che costano poco).
 */

export const SENZA_GLUTINE = 'Senza Glutine';
export const BASE_SG_DEFAULT = 5;

/** Ingredienti già compresi nella base senza glutine */
const INCLUSI_NELLA_BASE = ['pomodoro', 'mozzarella'];

const norm = (s: string) => s.trim().toLowerCase();

export const isGlutenFreeRow = (nome: string) => norm(nome) === norm(SENZA_GLUTINE);
export const isPizzaCategory = (categoria?: string) => !!categoria && categoria.startsWith('Pizze');

/** Prezzo della base SG: è il prezzo della variante "Senza Glutine" per le pizze (modificabile in Impostazioni). */
export function glutenFreeBasePrice(categoria: string, variants: ProductVariant[] = getProductVariants()): number {
  const v = variants.find(x =>
    isGlutenFreeRow(x.label) && x.categories.split(',').map(c => c.trim()).includes(categoria));
  return v ? v.price : BASE_SG_DEFAULT;
}

interface PizzaLike {
  prezzo: number;
  categoria: string;
  ingredienti?: string[];
  addedIngredients: { nome: string; prezzo: number }[];
  removedIngredients: string[];
}

/** Valore della riga "Senza Glutine" perché il totale unitario sia base + ingredienti sopra + aggiunte. */
export function glutenFreeRowPrice(item: PizzaLike, ingredients: Ingredient[], basePrice: number): number {
  const find = (n: string) => ingredients.find(i => norm(i.nome) === norm(n));
  const removed = new Set(item.removedIngredients.map(norm));
  const condimenti = (item.ingredienti ?? [])
    .filter(n => !INCLUSI_NELLA_BASE.includes(norm(n)) && !removed.has(norm(n)))
    .reduce((s, n) => s + (find(n)?.prezzo ?? 0), 0);
  // Le rimozioni vengono sottratte dal totale: qui le ridiamo indietro, perché sulla SG
  // togliere un ingrediente significa solo non pagarlo (o, se è nella base, niente).
  const rimozioni = item.removedIngredients.reduce((s, n) => s + (find(n)?.prezzo_rimozione ?? 0), 0);
  return roundCents(basePrice + condimenti - item.prezzo + rimozioni);
}

/** Ricalcola la riga "Senza Glutine" di una pizza; ogni altro articolo torna invariato. */
export function applyGlutenFreePrice<T extends PizzaLike>(item: T, ingredients: Ingredient[], basePrice?: number): T {
  if (!isPizzaCategory(item.categoria) || !item.addedIngredients.some(a => isGlutenFreeRow(a.nome))) return item;
  const prezzo = glutenFreeRowPrice(item, ingredients, basePrice ?? glutenFreeBasePrice(item.categoria));
  return {
    ...item,
    addedIngredients: item.addedIngredients.map(a => (isGlutenFreeRow(a.nome) ? { ...a, prezzo } : a)),
  };
}
