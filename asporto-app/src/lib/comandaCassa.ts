import { COPERTO } from './coperti';
import type { CustomizedItem, Ingredient, Order, OrderCarrelloItem, Product } from '../types/entities';
import { newUniqueId } from './id';
import { addedIngredientsFromStoredOrderLine, calculateRemovalsPrice, findProductForOrderLine } from './orderCarrelloMap';
import { getItemKey } from './orderPending';
import { calculateItemPrice } from './priceUtils';

/** Categorie che escono sul foglio della sala: tutto il resto va in cucina. */
const CATEGORIE_SALA = ['Bevande', 'Dolce', 'Dolci', 'Caffè e Liquori'];

/** Le righe del carrello come si salvano sull'ordine. */
export function carrelloPerOrdine(cart: CustomizedItem[], ingredients: Ingredient[]): OrderCarrelloItem[] {
  return cart.map(i => ({
    nome: i.nome,
    quantity: i.quantity,
    prezzo_unitario: calculateItemPrice({ ...i, quantity: 1 }, ingredients),
    portata: i.portata,
    modifiche: { aggiunte: i.addedIngredients.map(a => a.nome), rimozioni: i.removedIngredients, note: i.notes },
  }));
}

/** Il carrello a schermo ricostruito da un ordine salvato. */
export function carrelloDaOrdine(order: Pick<Order, 'carrello'>, products: Product[], ingredients: Ingredient[]): CustomizedItem[] {
  return (order.carrello || []).map(item => {
    const product = findProductForOrderLine(products, item.nome);
    const basePrezzo = product?.prezzo ?? item.prezzo_unitario ?? 0;
    const rimozioni = item.modifiche?.rimozioni || [];
    return {
      ...(product || { id: newUniqueId(), nome: item.nome, prezzo: basePrezzo, categoria: 'Generale', disponibile: true, ingredienti: [] }),
      quantity: item.quantity,
      addedIngredients: addedIngredientsFromStoredOrderLine(item, ingredients, basePrezzo, calculateRemovalsPrice(rimozioni, ingredients)),
      removedIngredients: rimozioni,
      notes: item.modifiche?.note || '',
      portata: item.portata,
      uniqueId: newUniqueId(),
    };
  });
}

/** Il carrello di un tavolo appena aperto: solo i coperti. Con 0 persone è vuoto. */
export function carrelloCoperti(coperto: Product, persone: number): CustomizedItem[] {
  if (persone <= 0) return [];
  return [{ ...coperto, quantity: persone, addedIngredients: [], removedIngredients: [], notes: '', uniqueId: 'initial-coperto' }];
}

/** Il carrello con i coperti cambiati: la riga si aggiorna, nasce se mancava, sparisce con 0. */
export function cambiaCoperti(cart: CustomizedItem[], persone: number, coperto?: Product): CustomizedItem[] {
  if (persone <= 0) return cart.filter(i => i.nome !== COPERTO);
  if (cart.some(i => i.nome === COPERTO)) return cart.map(i => (i.nome === COPERTO ? { ...i, quantity: persone } : i));
  return coperto ? [...carrelloCoperti(coperto, persone), ...cart] : cart;
}

/** Le righe da stampare, senza coperto e servizio, divise fra cucina e sala. */
export function dividiPerStampa(items: CustomizedItem[]): { cucina: CustomizedItem[]; sala: CustomizedItem[] } {
  const daStampare = items.filter(i => i.categoria !== 'Servizio');
  return {
    cucina: daStampare.filter(i => !CATEGORIE_SALA.includes(i.categoria)),
    sala: daStampare.filter(i => CATEGORIE_SALA.includes(i.categoria)),
  };
}

/**
 * Le righe aggiunte dall'ultimo invio. `soloDifferenza`: di un piatto già inviato si stampano
 * solo i pezzi in più, altrimenti la riga intera.
 */
export function righeAggiunte(cart: CustomizedItem[], inviate: Map<string, number>, soloDifferenza: boolean): CustomizedItem[] {
  const righe: CustomizedItem[] = [];
  for (const item of cart) {
    if (item.categoria === 'Servizio') continue;
    const prima = inviate.get(getItemKey(item)) || 0;
    if (item.quantity > prima) righe.push({ ...item, quantity: soloDifferenza && prima > 0 ? item.quantity - prima : item.quantity });
  }
  return righe;
}

/** Un piatto si vende solo se è attivo e nessuno dei suoi ingredienti è finito. */
export function piattoDisponibile(product: Product, ingredients: Ingredient[]): boolean {
  return product.disponibile && !product.ingredienti?.some(nome => {
    const ingrediente = ingredients.find(i => i.nome === nome);
    return ingrediente && !ingrediente.disponibile;
  });
}

export interface CategoriaMenu { label: string; match: string[] }

/** Categorie della colonna di sinistra: più categorie del database possono stare sotto lo stesso nome. */
const CATEGORIE: CategoriaMenu[] = [
  { label: 'Antipasto', match: ['Antipasto', 'Antipasti'] },
  { label: 'Primo', match: ['Primo', 'Primi'] },
  { label: 'Secondo', match: ['Secondo', 'Secondi'] },
  { label: 'Contorni', match: ['Contorni'] },
  { label: 'Fritti', match: ['Fritti'] },
  { label: 'Pizze', match: ['Pizze Rosse', 'Pizze Bianche', 'Pizze Speciali'] },
  { label: 'Bevande', match: ['Bevande'] },
  { label: 'Dolce', match: ['Dolce', 'Dolci'] },
  { label: 'Caffè e Liquori', match: ['Caffè e Liquori'] },
  { label: 'Servizio', match: ['Servizio'] },
];

/** Le categorie che hanno almeno un prodotto; quelle non previste vanno in fondo, in ordine alfabetico. */
export function categorieMenu(products: Product[]): CategoriaMenu[] {
  const previste = new Set(CATEGORIE.flatMap(d => d.match));
  const altre = [...new Set(products.map(p => p.categoria))].filter(c => !previste.has(c) && c !== 'EXTRA').sort();
  return [...CATEGORIE, ...altre.map(c => ({ label: c, match: [c] }))].filter(d => d.match.some(c => products.some(p => p.categoria === c)));
}

/** I prodotti da mostrare nella griglia: categoria scelta, testo cercato, solo disponibili. */
export function filtraProdotti(products: Product[], ingredients: Ingredient[], categoria: string | null, cerca: string): Product[] {
  const match = categoria ? CATEGORIE.find(d => d.label === categoria)?.match ?? [categoria] : null;
  return products.filter(p =>
    (!match || match.includes(p.categoria))
    && (!cerca || p.nome.toLowerCase().includes(cerca.toLowerCase()))
    && piattoDisponibile(p, ingredients));
}
