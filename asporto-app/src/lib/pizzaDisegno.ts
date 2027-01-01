/** Da un elenco di ingredienti ai pezzi da disegnare sopra la pizza. Sempre uguale per la stessa pizza. */

export type Forma = 'macchia' | 'disco' | 'anello' | 'fetta' | 'foglia' | 'fungo' | 'bastoncino' | 'briciole' | 'arco' | 'scaglia' | 'ciuffo' | 'spicchio' | 'filetto';
export interface Condimento { forma: Forma; c: string; c2: string; n: number; strato: 0 | 1 | 2; scala?: number }
export interface Pezzo { forma: Forma; c: string; c2: string; x: number; y: number; giro: number; scala: number }

const C = (forma: Forma, c: string, c2: string, n: number, strato: 0 | 1 | 2 = 1, scala = 1): Condimento => ({ forma, c, c2, n, strato, scala });

/** Vale la prima regola che corrisponde. */
const REGOLE: [RegExp, Condimento][] = [
  [/bufala|bocconcin|burrata/i, C('macchia', '#fffaf0', '#e9dcc2', 6, 0, 1.45)],
  [/mozzarella|fior di latte/i, C('macchia', '#fdf1d3', '#ecd59c', 11, 0, 1.2)],
  [/provola|scamorza/i, C('macchia', '#eebb62', '#d3933a', 6, 0)],
  [/gorgonzola/i, C('macchia', '#eef0dc', '#7f9a8c', 5, 0, 0.85)],
  [/auricchio|edam|emment|provolone/i, C('macchia', '#f6cf63', '#dca93a', 5, 0, 0.9)],
  [/caprino|ricotta|feta/i, C('briciole', '#fffdf6', '#ebe2cf', 9)],
  [/scagli|parmigiano|grana/i, C('scaglia', '#f8e3a1', '#d9b65c', 7, 2)],
  [/parmigiana|melanzan/i, C('disco', '#5b2f58', '#d9bd8d', 6, 1, 1.15)],
  [/pomodorin|ciliegin/i, C('disco', '#c9281b', '#ef6a4c', 8)],
  [/salame|salsiccia piccante|'nduja/i, C('disco', '#a3201a', '#cf4534', 9, 1, 1.15)],
  [/wurstel/i, C('disco', '#c96a4f', '#efa98d', 9, 1, 0.8)],
  [/patatin/i, C('bastoncino', '#f4c443', '#d9992b', 14, 2)],
  [/patat/i, C('disco', '#dfae45', '#f8de8f', 7, 1, 1.1)],
  [/zucchin/i, C('disco', '#3f7d33', '#d6e3a0', 7)],
  [/salmone/i, C('fetta', '#f08a63', '#fbc0a2', 6, 1, 1.1)],
  [/cotto|porchetta/i, C('fetta', '#eba59a', '#f9d3ca', 7, 1, 1.1)],
  [/crudo|speck|bresaola/i, C('fetta', '#a8323a', '#e3a08e', 6, 2, 1.15)],
  [/pancetta|guanciale|bacon/i, C('fetta', '#c0483c', '#f2c3ad', 7)],
  [/salsiccia/i, C('briciole', '#8f4a2b', '#b96f47', 9, 1, 1.25)],
  [/tonno/i, C('scaglia', '#c98d6b', '#a66a4b', 9)],
  [/acciug|alici/i, C('filetto', '#7c4a35', '#b98565', 6)],
  [/porcin/i, C('fungo', '#8a5a30', '#ecd6ae', 7)],
  [/fungh/i, C('fungo', '#b79a72', '#f3e7cf', 8)],
  [/broccol|friariell/i, C('ciuffo', '#3e7a2f', '#8dae55', 7)],
  [/rucola|basilico/i, C('foglia', '#3f8a35', '#8cc06a', 11, 2)],
  [/lattuga|iceberg|insalata/i, C('foglia', '#8fc05a', '#d3e8a4', 10, 2, 1.1)],
  [/cipoll/i, C('arco', '#b06a9c', '#e6c3dc', 8)],
  [/peperon/i, C('bastoncino', '#d8452a', '#f2b02e', 8)],
  [/oliv.*verd/i, C('anello', '#8f9d3a', '#c6cf78', 8)],
  [/oliv/i, C('anello', '#2e2430', '#6b5a6c', 8)],
  [/carciof/i, C('spicchio', '#9aa75c', '#e4e3b2', 6)],
  [/mais/i, C('briciole', '#f6c62c', '#fbe07a', 12, 2, 0.9)],
  [/noci/i, C('briciole', '#8c5b32', '#c79660', 9, 2, 1.1)],
  [/aglio/i, C('scaglia', '#fbf3dc', '#e0d0a5', 7, 1, 0.6)],
  [/origano/i, C('briciole', '#56702f', '#7f9a4c', 10, 2, 0.45)],
];

/** Generatore pseudo-casuale col nome come seme: niente Math.random, la pizza non deve cambiare a ogni render. */
function dado(seme: string) {
  let h = 2166136261;
  for (let i = 0; i < seme.length; i++) h = Math.imul(h ^ seme.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5 | 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
}

export function disegnaPizza(nome: string, ingredienti: string[]): { base: string; pezzi: Pezzo[] } {
  const d = dado(nome);
  const ha = (re: RegExp) => ingredienti.some(i => re.test(i));
  const base = ha(/nutella|cioccolat/i) ? '#5a2f1b' : ha(/^pomodoro|pelati|passata/i) ? '#c8351d' : '#f3dca6';
  const condimenti = ingredienti.flatMap(i => REGOLE.find(([re]) => re.test(i))?.[1] ?? []);
  // Con tanti ingredienti ognuno ne mette meno, sennò non se ne riconosce nessuno
  const quota = Math.min(1, 3.4 / Math.max(1, condimenti.filter(c => c.strato > 0).length));
  const pezzi = ([0, 1, 2] as const).flatMap(strato => {
    const suoi = condimenti.filter(c => c.strato === strato).map(c => ({ c, n: strato === 0 ? c.n : Math.max(3, Math.round(c.n * quota)) }));
    // A giro, un pezzo per ingrediente, così restano mescolati
    const fila: Condimento[] = [];
    for (let k = 0; suoi.some(s => s.n > k); k++) for (const s of suoi) if (s.n > k) fila.push(s.c);
    const inizio = d() * 7;
    // Disposti come i semi del girasole: coprono la pizza in modo regolare senza sembrare in griglia
    return fila.map((c, i): Pezzo => {
      const r = 70 * Math.sqrt((i + 0.6) / fila.length) + (d() - 0.5) * 7, a = inizio + i * 2.39996 + (d() - 0.5) * 0.35;
      return { forma: c.forma, c: c.c, c2: c.c2, x: +(r * Math.cos(a)).toFixed(1), y: +(r * Math.sin(a)).toFixed(1), giro: Math.round(d() * 360), scala: +((c.scala ?? 1) * (0.9 + d() * 0.25)).toFixed(2) };
    });
  });
  return { base, pezzi };
}
