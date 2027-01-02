'use strict';
// node --test admin-server/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { leggiBiglietti, interpreta, orario } = require('./biglietti.js');

test('orari scritti a mano', () => {
  assert.deepEqual(['8:30', '20.30', '20', '08:00', '12:15', '1', '10:30', '23:59', '25:00', '20:75', 'subito', null].map(orario),
    ['20:30', '20:30', '20:00', '20:00', '12:15', '13:00', '22:30', '23:59', '', '', '', '']);
});

test('pulisce i biglietti letti', () => {
  const r = interpreta({ biglietti: [
    { nome: ' Rossi ', ora: '20:30', totale: 23.5, allergie: 'allergia noci', sicuro: true, righe: [
      { letto: '2 marg no mozz', quantita: 2, nome_menu: 'Margherita', aggiunte: ['Funghi', 3], rimozioni: ['mozzarella'], note: null, sicuro: true },
      { letto: 'coca', quantita: 0, nome_menu: null, aggiunte: null, rimozioni: null, note: 'x', sicuro: true },
      { letto: '' }, null,
    ] },
    { nome: 'Vuoto', righe: [] }, null,
  ] });
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].nome, r[0].ora, r[0].totale, r[0].allergie, r[0].righe.length], ['Rossi', '20:30', 23.5, 'allergia noci', 2]);
  assert.deepEqual(r[0].righe[0], { letto: '2 marg no mozz', quantita: 2, nomeMenu: 'Margherita', aggiunte: ['Funghi'], rimozioni: ['mozzarella'], note: '', cancellata: false, sicuro: true });
  assert.deepEqual([r[0].righe[1].quantita, r[0].righe[1].sicuro], [1, false]);
  assert.deepEqual(interpreta(null), []);
});

test('foto, menu e aggiunte nella richiesta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biglietti-'));
  const file = path.join(dir, 'ai.env');
  fs.writeFileSync(file, 'GEMINI_API_KEY=abc\n');
  let visto;
  const chiama = async (_url, o) => { visto = o.body; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"biglietti":[]}' }] } }] }) }; };
  assert.deepEqual(await leggiBiglietti({ foto: 'AAAA', menu: ['Diavola'], aggiunte: ['Funghi'] }, { file, chiama }), []);
  assert.match(visto, /AAAA/);
  assert.match(visto, /Diavola/);
  assert.match(visto, /Funghi/);
  fs.rmSync(dir, { recursive: true });
});

test('modello pieno: passa a quello veloce; chiave sbagliata: si ferma subito', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biglietti-'));
  const file = path.join(dir, 'ai.env');
  fs.writeFileSync(file, 'GEMINI_API_KEY=abc\n');
  const prova = async (...stati) => {
    const usati = [];
    const chiama = async (url) => {
      usati.push(/models\/([^:]+)/.exec(url)[1]);
      const status = stati[usati.length - 1];
      if (!status) throw new Error('rete');
      return { ok: status === 200, status, json: async () => (status === 200 ? { candidates: [{ content: { parts: [{ text: '{"biglietti":[]}' }] } }] } : { error: { message: 'x' } }) };
    };
    const esito = await leggiBiglietti({ foto: 'AAAA' }, { file, chiama }).catch(e => e.status);
    return [esito, usati];
  };
  const due = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];
  assert.deepEqual(await prova(200), [[], due.slice(0, 1)]);
  assert.deepEqual(await prova(503, 200), [[], due]);
  assert.deepEqual(await prova(0, 200), [[], due]);
  assert.deepEqual(await prova(429, 429), [429, due]);
  assert.deepEqual(await prova(403, 200), [503, due.slice(0, 1)]);
  fs.rmSync(dir, { recursive: true });
});
