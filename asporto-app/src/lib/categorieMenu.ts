import type { Product } from '../types/entities';

/** Ordine delle categorie nel menu: le pizze per prime. Più categorie del database stanno sotto lo stesso nome. */
const CATEGORIE: { nome: string; di: string[] }[] = [
  { nome: 'Pizze', di: ['Pizze', 'Pizze Rosse', 'Pizze Bianche', 'Pizze Speciali'] },
  { nome: 'Antipasti', di: ['Antipasto', 'Antipasti'] },
  { nome: 'Primi', di: ['Primo', 'Primi'] },
  { nome: 'Secondi', di: ['Secondo', 'Secondi'] },
  { nome: 'Contorni', di: ['Contorni'] },
  { nome: 'Fritti', di: ['Fritti'] },
  { nome: 'Bevande', di: ['Bevande'] },
  { nome: 'Dolci', di: ['Dolce', 'Dolci'] },
  { nome: 'Caffè e Liquori', di: ['Caffè e Liquori'] },
];
const nomeCategoria = (c: string) => CATEGORIE.find(d => d.di.includes(c))?.nome ?? c;
const posto = (n: string) => { const i = CATEGORIE.findIndex(c => c.nome === n); return i !== -1 ? i : n === 'Servizio' ? 99 : 50; };

/** I piatti raggruppati per categoria, nell'ordine del menu. */
export function raggruppaMenu(piatti: Product[]): { nome: string; piatti: Product[] }[] {
  const per = new Map<string, Product[]>();
  for (const p of piatti) {
    const nome = nomeCategoria(p.categoria);
    per.set(nome, [...(per.get(nome) || []), p]);
  }
  return [...per.entries()].map(([nome, lista]) => ({ nome, piatti: lista })).sort((a, b) => posto(a.nome) - posto(b.nome) || a.nome.localeCompare(b.nome));
}

/** Le categorie che cambiano ogni giorno: solo queste si segnano esaurite tutte insieme. Pizze, fritti, dolci e bevande restano. */
export const CUCINA_DEL_GIORNO = ['Antipasti', 'Primi', 'Secondi', 'Contorni'];

/** Le categorie divise in gruppi. */
export const GRUPPI: Record<string, string[]> = {
  'Bevande': ['Acqua', 'Bibite', 'Vini della Casa', 'Birra alla Spina', 'Birra in Vetro', 'Senza Glutine', 'Analcolica', 'Vini Bottiglia'],
  'Caffè e Liquori': ['Caffè', 'Amari e Liquori'],
};
