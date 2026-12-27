import type { Product } from '../types/entities';

/** Ordine delle categorie nel menu dei clienti (lo stesso di menu-lite.html). Quelle non elencate vanno in fondo. */
const ORDINE = ['Antipasti', 'Fritti', 'Primi', 'Secondi', 'Contorni', 'Pizze Rosse', 'Pizze Bianche', 'Pizze Speciali', 'Dolci', 'Caffè e Liquori', 'Bevande'];
/** Righe che servono alla cassa, non ai clienti. */
const NASCOSTE = ['EXTRA', 'Servizio'];

const posto = (categoria: string) => { const i = ORDINE.indexOf(categoria); return i === -1 ? ORDINE.length : i; };

export interface GruppoMenu { nome: string; piatti: Product[] }

function raggruppa(piatti: Product[], chiave: (p: Product) => string): GruppoMenu[] {
  const gruppi = new Map<string, Product[]>();
  for (const p of piatti) {
    const nome = chiave(p);
    const gruppo = gruppi.get(nome);
    if (gruppo) gruppo.push(p); else gruppi.set(nome, [p]);
  }
  return [...gruppi].map(([nome, lista]) => ({ nome, piatti: lista }));
}

/** I piatti da mostrare ai clienti, per categoria. `cerca` guarda nome, ingredienti e categoria. */
export function categorieDelMenu(prodotti: Product[], cerca = ''): GruppoMenu[] {
  const q = cerca.trim().toLowerCase();
  const visibili = prodotti.filter(p => !NASCOSTE.includes(p.categoria) && (!q
    || p.nome.toLowerCase().includes(q)
    || !!p.ingredienti?.some(i => i.toLowerCase().includes(q))
    || !!p.categoria?.toLowerCase().includes(q)));
  return raggruppa(visibili, p => p.categoria || 'Altro')
    .sort((a, b) => posto(a.nome) - posto(b.nome) || a.nome.localeCompare(b.nome, 'it'));
}

/** I gruppi dentro una categoria (Acqua, Bibite…). I vini della casa sono divisi in rossi e bianchi. Nome vuoto = nessun titolo. */
export function gruppiDellaCategoria(piatti: Product[]): GruppoMenu[] {
  if (!piatti.some(p => p.sottocategoria)) return [{ nome: '', piatti }];
  return raggruppa(piatti, p => {
    const gruppo = p.sottocategoria || 'Altro';
    if (gruppo !== 'Vini della Casa') return gruppo;
    if (/ross[oi]/i.test(p.nome)) return `${gruppo}, rossi`;
    if (/bianc(o|hi)/i.test(p.nome)) return `${gruppo}, bianchi`;
    return gruppo;
  }).sort((a, b) => Number(a.nome === 'Altro') - Number(b.nome === 'Altro') || a.nome.localeCompare(b.nome, 'it'));
}

/** Il tavolo nel link del QR può essere "6" oppure "Tavolo 6". */
export const nomeTavolo = (tavolo: string) => /^tavolo\b/i.test(tavolo.trim()) ? tavolo.trim() : `Tavolo ${tavolo.trim()}`;
