import type { Product } from '../types/entities';

/** Una bevanda con i suoi formati: in cassa "Coca Cola Vetro (33 cl)" e "Coca Cola 1L" sono due prodotti, per il cliente è una voce sola. */
export interface Bevanda { nome: string; nota?: string; formati: { nome: string; prodotto: Product }[] }
export interface GruppoBibite { nome: string; voci: Bevanda[] }

const ORDINE = ['Bibite', 'Acqua', 'Birra alla spina', 'Birre in bottiglia', 'Vini della casa', 'Vini in bottiglia'];
const NOMI: Record<string, string> = {
  'Birra alla Spina': 'Birra alla spina', 'Birra in Vetro': 'Birre in bottiglia', 'Analcolica': 'Birre in bottiglia', 'Senza Glutine': 'Birre in bottiglia',
  'Vini della Casa': 'Vini della casa', 'Vini Bottiglia': 'Vini in bottiglia',
};

const MISURE: [RegExp, (m: RegExpMatchArray) => string, (m: RegExpMatchArray) => number][] = [
  [/\(?\s*\bquartino\b\s*\)?/i, () => 'Quartino', () => 25],
  [/\b1\/2\s*l(?:t|itro)?\b/i, () => 'Mezzo litro', () => 50],
  [/\b1\s*l(?:t|itro)?\b/i, () => '1 litro', () => 100],
  [/\(?\s*\b(\d+)\s*cl\b\s*\)?/i, m => `${m[1]} cl`, m => Number(m[1])],
];

/** "Coca Cola Vetro (33 cl)" → Coca Cola, "Vetro 33 cl", 33 */
export function dividiFormato(nome: string): { base: string; formato: string; cl: number } {
  let base = nome, misura = '', cl = 0;
  for (const [re, testo, quanto] of MISURE) {
    const m = base.match(re);
    if (m) { misura = testo(m); cl = quanto(m); base = base.replace(re, ' '); break; }
  }
  const tipo = base.match(/\b(vetro|lattina|bottiglia|piccola|media|grande)\b/i)?.[1] ?? '';
  if (tipo) base = base.replace(new RegExp(`\\b${tipo}\\b`, 'i'), ' ');
  base = base.replace(/\bNA\b/, 'analcolica').replace(/\s+/g, ' ').trim();
  const formato = [tipo && tipo[0].toUpperCase() + tipo.slice(1).toLowerCase(), misura].filter(Boolean).join(' ');
  return base ? { base, formato, cl } : { base: nome.trim(), formato: '', cl: 0 };
}

const gruppoDi = (p: Product) => p.sottocategoria ? NOMI[p.sottocategoria] ?? p.sottocategoria : /\bvino\b/i.test(p.nome) ? 'Vini della casa' : 'Altro';

/** Le bevande divise per gruppo, con i formati della stessa bevanda sulla stessa voce. */
export function gruppiBibite(bevande: Product[]): GruppoBibite[] {
  const gruppi = new Map<string, Map<string, Bevanda & { cl: Map<string, number> }>>();
  for (const p of bevande) {
    const { base, formato, cl } = dividiFormato(p.nome);
    const gruppo = gruppoDi(p);
    const voci = gruppi.get(gruppo) ?? new Map();
    gruppi.set(gruppo, voci);
    const voce = voci.get(base.toLowerCase()) ?? { nome: base, nota: p.sottocategoria === 'Senza Glutine' ? 'Senza glutine' : undefined, formati: [], cl: new Map() };
    voci.set(base.toLowerCase(), voce);
    voce.formati.push({ nome: formato, prodotto: p });
    voce.cl.set(p.id, cl);
  }
  const posto = (n: string) => { const i = ORDINE.indexOf(n); return i === -1 ? ORDINE.length : i; };
  return [...gruppi].map(([nome, voci]) => ({
    nome,
    voci: [...voci.values()]
      .map(({ cl, ...v }) => ({ ...v, formati: v.formati.sort((a, b) => cl.get(a.prodotto.id)! - cl.get(b.prodotto.id)! || a.prodotto.prezzo - b.prodotto.prezzo) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it')),
  })).sort((a, b) => posto(a.nome) - posto(b.nome) || a.nome.localeCompare(b.nome, 'it'));
}
