// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { preparaFoglio, scriviFoglio, aCapo, pulito } = require('./fogli.js');

const ORA = new Date(2026, 11, 27, 20, 45);
const piatto = (nome, x = {}) => ({ quantity: 1, nome, categoria: 'Primi', portata: '1', prezzo: 10, addedIngredients: [], removedIngredients: [], notes: '', ...x });
const righe = (job) => preparaFoglio(job, ORA).righe;
/** Il foglio riletto di seguito, senza gli a capo */
const letto = (job) => righe(job).map(r => r.t || '').join(' ').replace(/\s+/g, ' ');
const cucina = (items, x = {}) => ({ kind: 'kitchen', tableName: 'Tavolo 8', orderTime: '27/12/2026, 20:45', items, ...x });

const LUNGO = 'Paccheri al pesce spada, pomodorini e olive taggiasche';
const ALLERGIE = 'Noci, Crostacei, Lattosio, bambino allergico alle uova';

describe('comanda', () => {
  it('le allergie escono intere, in cucina e in sala', () => {
    expect(letto(cucina([piatto('Lasagna')], { allergieNote: ALLERGIE }))).toContain(`!!! ALLERGIE !!! ${ALLERGIE}`);
    const dolce = piatto('Torta', { categoria: 'Dolci' });
    expect(letto({ kind: 'sala', tableName: 'Tavolo 8', items: [dolce], allergieNote: ALLERGIE })).toContain(`!!! ALLERGIE !!! ${ALLERGIE}`);
    expect(letto(cucina([piatto('Lasagna')]))).not.toContain('ALLERGIE');
  });

  it('i nomi lunghi vanno a capo senza perdere nulla', () => {
    expect(letto(cucina([piatto(LUNGO, { quantity: 2 })]))).toContain(`2x ${LUNGO}`);
  });

  it('nessuna riga supera la larghezza della carta', () => {
    const item = piatto(LUNGO, { quantity: 12, notes: 'x'.repeat(70), addedIngredients: [{ nome: 'Senza Glutine', prezzo: 1 }, { nome: 'Mozzarella di bufala campana', prezzo: 2 }], removedIngredients: ['Olive taggiasche', 'Pomodorini'] });
    const conto = { tableName: 'ASP Famiglia Esposito Buonocore', items: [item], total: 1234.5, discount: 10, discountLabel: '10%', paid: 5, covers: 4 };
    const jobs = [cucina([item], { tableName: conto.tableName, allergieNote: ALLERGIE }), { kind: 'pre_conto', ...conto }, { kind: 'receipt', ...conto },
      { kind: 'quick_label', nome: LUNGO }, { kind: 'haccp_label', nome_prodotto: LUNGO, ingredienti: LUNGO.repeat(3), allergeni: ALLERGIE, lotto: 'L-1', data_preparazione: '27/12/2026' }];
    for (const job of jobs) for (const r of righe(job)) if (r.t) expect(r.t.length, `${job.kind}: ${r.t}`).toBeLessThanOrEqual(r.g === 'n' ? 48 : 24);
  });

  it('la variante pizza si legge anche se sta solo nelle note', () => {
    expect(letto(cucina([piatto('Margherita', { notes: 'Bianca, Senza Lattosio' })]))).toContain('1x Margherita BIANCA NOTE: Senza Lattosio');
    expect(letto(cucina([piatto('Margherita', { addedIngredients: [{ nome: 'Rossa', prezzo: 0 }] })]))).toContain('1x Margherita ROSSA');
  });

  it('le parole simili a una variante restano dove sono', () => {
    const foglio = letto(cucina([piatto('Diavola', { notes: 'cipolla rossa a parte', addedIngredients: [{ nome: 'Rosmarino', prezzo: 0 }] })]));
    expect(foglio).toContain('+ Rosmarino');
    expect(foglio).toContain('NOTE: cipolla rossa a parte');
  });

  it("un'aggiunta ripetuta nelle note esce una volta sola", () => {
    expect(letto(cucina([piatto('Margherita', { notes: 'Patatine, ben cotta', addedIngredients: [{ nome: 'Patatine', prezzo: 2 }] })]))).toContain('+ Patatine NOTE: ben cotta');
  });

  it("l'aggiunta ha la sua riga, il tavolo e l'ora si leggono interi", () => {
    const [, , testa, avviso] = righe(cucina([piatto('Lasagna')], { tableName: 'Tavolo 8A (AGGIUNTA)' }));
    expect(testa.t).toMatch(/^Tavolo 8A +20:45$/);
    expect(avviso.t).toBe('AGGIUNTA');
    expect(letto(cucina([piatto('Lasagna')], { tableName: 'ASP Famiglia Esposito', orderTime: 'RITIRO 20:30' }))).toContain('ASP Famiglia Esposito RITIRO 20:30');
  });

  it('cucina senza bevande, dolci e coperto; asporto tutto tranne il coperto', () => {
    const items = [piatto('Lasagna'), piatto('Acqua', { categoria: 'Bevande' }), piatto('COPERTO', { categoria: 'Servizio' })];
    expect(letto(cucina(items))).not.toMatch(/Acqua|COPERTO/);
    expect(letto(cucina(items, { allItems: true }))).toContain('Acqua');
    expect(() => righe(cucina(items.slice(1)))).toThrow(/Nessun piatto/);
  });

  it('le uscite sono in ordine', () => {
    expect(letto(cucina([piatto('Secondo', { portata: '2' }), piatto('Primo')]))).toMatch(/1ª USCITA.*Primo.*2ª USCITA.*Secondo/);
  });
});

describe('conti', () => {
  it('pre-conto: prezzi per quantità, sconto, già pagato e resto da pagare', () => {
    const foglio = letto({ kind: 'pre_conto', tableName: 'Tavolo 8', covers: 2, total: 27, discount: 3, discountLabel: '10%', paid: 7,
      items: [piatto('Lasagna', { quantity: 2, prezzo: 13, addedIngredients: [{ nome: 'Bufala', prezzo: 2 }] })] });
    for (const pezzo of ['2x Lasagna €26.00', '+ Bufala €4.00', 'Subtotale €30.00', 'Sconto (10%) -€3.00', 'TOTALE €27.00', 'Già pagato -€7.00', 'DA PAGARE €20.00', '2 coperti']) expect(foglio).toContain(pezzo);
  });
  it('ricevuta: usa il totale di riga che arriva dalla cassa', () => {
    expect(letto({ kind: 'receipt', tableName: 'Tavolo 8', total: 9, items: [piatto('Lasagna', { lineTotal: 9 })] })).toContain('1x Lasagna €9.00');
  });
});

it('un lavoro sconosciuto viene rifiutato', () => {
  expect(() => preparaFoglio({ kind: 'boh' })).toThrow('Unknown print job');
});

it('testo: accenti sì, emoji e caratteri che la stampante non ha no', () => {
  expect(pulito('Tiramisù 🍰 dell’osteria…')).toBe("Tiramisù dell'osteria...");
  expect(aCapo('abcdefgh ij', 3)).toEqual(['abc', 'def', 'gh', 'ij']);
});

it('il grassetto viene acceso dopo la grandezza, che lo spegnerebbe', () => {
  const comandi = [];
  const printer = new Proxy({}, { get: (_, nome) => (...a) => { comandi.push([nome, ...a]); } });
  scriviFoglio(printer, [{ t: 'ciao', g: 'q', b: true, a: 's' }]);
  const nomi = comandi.map(c => c[0]);
  expect(nomi.indexOf('bold')).toBeGreaterThan(nomi.indexOf('setTextQuadArea'));
  expect(nomi.at(-1)).toBe('cut');
});
