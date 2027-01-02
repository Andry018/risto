import type { CustomizedItem, Ingredient, Product } from '../types/entities';
import { cercaPerNome } from './cerca';
import { piattoDisponibile } from './comandaCassa';
import { chiediLettura } from './fotoAi';
import { applyGlutenFreePrice } from './glutenFree';
import { newUniqueId } from './id';
import { piattiDelMenu } from './lavagnetta';
import { getProductVariants } from './productVariants';

/** Una riga di un bigliettino, come la manda il server (admin-server/biglietti.js). */
export interface RigaLetta {
  letto: string; quantita: number; nomeMenu: string; aggiunte: string[]; rimozioni: string[]; note: string; sicuro: boolean;
  /** sembra tirata via con un tratto: non si toglie da soli, si chiede */
  cancellata?: boolean;
}
export interface BigliettoLetto {
  nome: string; ora: string;
  /** scritto sul bigliettino: serve solo da confronto, i prezzi sono quelli del menu */
  totale: number | null;
  allergie: string; sicuro: boolean; righe: RigaLetta[];
}
/** Cosa c'era scritto per un piatto dell'ordine, e perché va guardato. Senza `dubbi` va bene così. */
export interface Controllo { riga: RigaLetta; dubbi: string[] }

const chiave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Il nome identico, oppure l'unico che lo contiene. Se sono di più non si indovina. */
function trova<T extends { nome: string }>(voci: T[], nome: string): T | undefined {
  const uguale = voci.find(v => chiave(v.nome) === chiave(nome));
  if (uguale || chiave(nome).length < 4) return uguale;
  const { trovate, simili } = cercaPerNome(voci, nome);
  return !simili && trovate.length === 1 ? trovate[0] : undefined;
}

/** Il piatto del menu con le modifiche del bigliettino. Quello che non ha un prezzo finisce nelle note, e si chiede di guardarlo. */
export function piattoDaRiga(prodotto: Product, riga: RigaLetta, ingredienti: Ingredient[]): { item: CustomizedItem; dubbi: string[] } {
  const dubbi: string[] = [], note: string[] = [], tolti: string[] = [], aggiunti: CustomizedItem['addedIngredients'] = [];
  const varianti = getProductVariants().filter(v => v.categories.split(',').some(c => c.trim() === prodotto.categoria)).map(v => ({ ...v, nome: v.label }));
  for (const nome of riga.aggiunte) {
    const variante = varianti.find(v => chiave(v.nome) === chiave(nome));
    // Le varianti che cambiano la pizza o il prezzo sono aggiunte, le altre note: come nella finestra del piatto
    if (variante && (variante.price || ['Bianca', 'Rossa', 'Rosè', 'Rose'].includes(variante.label))) { aggiunti.push({ nome: variante.label, prezzo: variante.price }); continue; }
    if (variante) { note.push(variante.label); continue; }
    const ing = trova(ingredienti, nome);
    if (!ing) { note.push(`con ${nome}`); dubbi.push(`"${nome}" non è tra le aggiunte: è nelle note, senza prezzo`); continue; }
    aggiunti.push({ nome: ing.nome, prezzo: ing.prezzo ?? 0 });
    if (!ing.disponibile) dubbi.push(`${ing.nome} è segnato finito`);
  }
  for (const nome of riga.rimozioni) {
    const ing = trova((prodotto.ingredienti ?? []).map(n => ({ nome: n })), nome);
    if (ing) { if (!tolti.includes(ing.nome)) tolti.push(ing.nome); continue; }
    note.push(`senza ${nome}`);
    dubbi.push(`"${nome}" non è tra gli ingredienti di ${prodotto.nome.trim()}: è nelle note`);
  }
  if (riga.note) note.push(riga.note);
  if (!piattoDisponibile(prodotto, ingredienti)) dubbi.push('È segnato finito');
  if (!(prodotto.prezzo > 0)) dubbi.push('Nel menu non ha un prezzo');
  const item: CustomizedItem = { ...prodotto, quantity: riga.quantita, addedIngredients: aggiunti, removedIngredients: tolti, notes: note.join(', '), uniqueId: newUniqueId() };
  return { item: applyGlutenFreePrice(item, ingredienti), dubbi };
}

/** Un bigliettino diventa un ordine: i piatti riconosciuti nel carrello, gli altri in `sciolte`, da scegliere a mano. */
export function ordineDaBiglietto(b: BigliettoLetto, prodotti: Product[], ingredienti: Ingredient[]) {
  const menu = piattiDelMenu(prodotti);
  const cart: CustomizedItem[] = [], controlli: Record<string, Controllo> = {}, sciolte: { id: string; riga: RigaLetta }[] = [];
  for (const riga of b.righe) {
    const prodotto = riga.nomeMenu ? menu.find(p => chiave(p.nome) === chiave(riga.nomeMenu)) : undefined;
    if (!prodotto) { sciolte.push({ id: newUniqueId(), riga }); continue; }
    const { item, dubbi } = piattoDaRiga(prodotto, riga, ingredienti);
    cart.push(item);
    if (!riga.sicuro) dubbi.unshift('Si legge male o può essere più di un piatto');
    if (riga.cancellata) dubbi.unshift('Sembra cancellata: se è così toglila con il cestino');
    controlli[item.uniqueId] = { riga, dubbi };
  }
  return { cart, controlli, sciolte };
}

/** Il carrello con le allergie scritte sul primo piatto: così restano nell'ordine salvato, che non ha un posto suo per loro. */
export const conAllergie = (cart: CustomizedItem[], allergie: string): CustomizedItem[] => {
  const scritta = allergie.trim();
  return scritta ? cart.map((i, n) => (n ? i : { ...i, notes: [i.notes, `ALLERGIE: ${scritta}`].filter(Boolean).join(', ') })) : cart;
};

export async function leggiBiglietti(foto: string, prodotti: Product[], ingredienti: Ingredient[]): Promise<BigliettoLetto[]> {
  const pizze = getProductVariants().filter(v => v.categories.includes('Pizze')).map(v => v.label);
  const dati = await chiediLettura<{ biglietti?: BigliettoLetto[] }>('biglietti', {
    foto, menu: piattiDelMenu(prodotti).map(p => p.nome.trim()), aggiunte: [...new Set([...ingredienti.map(i => i.nome.trim()), ...pizze])],
  });
  return dati.biglietti ?? [];
}
