'use strict';
// node --test admin-server/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { leggiLavagnetta, interpreta } = require('./lavagnetta.js');
const { leggiConfig, ENV_VUOTO } = require('./gemini.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lavagnetta-'));
test.after(() => fs.rmSync(dir, { recursive: true }));
const env = (testo) => { const f = path.join(dir, `${Math.random()}.env`); fs.writeFileSync(f, testo); return f; };
const gemini = (oggetto) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(oggetto) }] } }] });
const risponde = (status, corpo) => async () => ({ ok: status === 200, status, json: async () => corpo });
const corpo = { foto: 'AAAA', menu: ['Parmigiana '], categorie: ['Antipasti'] };
const conChiave = env('GEMINI_API_KEY="abc"\n');

test('chiave: file assente, vuoto, tra virgolette', () => {
  assert.equal(leggiConfig(path.join(dir, 'niente')).chiave, '');
  assert.equal(leggiConfig(env(ENV_VUOTO)).chiave, '');
  assert.equal(leggiConfig(env('GEMINI_API_KEY=\nALTRO=1\n')).chiave, '');
  assert.equal(leggiConfig(conChiave).chiave, 'abc');
});

test('senza chiave non chiama Google', async () => {
  let chiamate = 0;
  await assert.rejects(leggiLavagnetta(corpo, { file: env(ENV_VUOTO), chiama: async () => { chiamate++; } }), { status: 503 });
  assert.equal(chiamate, 0);
});

test('pulisce i piatti letti', () => {
  const r = interpreta({ piatti: [
    { nome: ' Parmigiana ', prezzo: 8, nome_menu: 'Parmigiana', categoria: 'Antipasti', sicuro: true },
    { nome: 'Orata', prezzo: null, nome_menu: null, categoria: 'Secondi', sicuro: true },
    { nome: 'Zuppa', prezzo: -3, nome_menu: 5, categoria: 'Primi', sicuro: true },
    { nome: '', prezzo: 1 }, null,
  ] });
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { nome: 'Parmigiana', prezzo: 8, nomeMenu: 'Parmigiana', categoria: 'Antipasti', gruppo: '', sicuro: true });
  assert.deepEqual([r[1].prezzo, r[1].sicuro, r[2].prezzo, r[2].nomeMenu], [null, false, null, '']);
  assert.deepEqual(interpreta(null), []);
});

test('chiave solo nell\'header, foto e menu nella richiesta', async () => {
  let visto;
  await leggiLavagnetta(corpo, { file: conChiave, chiama: async (url, o) => { visto = { url, o }; return risponde(200, gemini({ piatti: [] }))(); } });
  assert.ok(!visto.url.includes('abc'));
  assert.equal(visto.o.headers['x-goog-api-key'], 'abc');
  assert.match(visto.o.body, /AAAA/);
  assert.match(visto.o.body, /Parmigiana/);
});

test('errori di Google spiegati', async () => {
  const prova = (s, m) => leggiLavagnetta(corpo, { file: conChiave, chiama: risponde(s, { error: { message: m } }) });
  await assert.rejects(prova(429, 'quota'), { status: 429 });
  await assert.rejects(prova(400, 'API key not valid.'), /chiave di Gemini non è valida/);
  await assert.rejects(prova(500, 'x'), { status: 502 });
  await assert.rejects(leggiLavagnetta(corpo, { file: conChiave, chiama: risponde(200, { candidates: [{ finishReason: 'MAX_TOKENS' }] }) }), { status: 502 });
  await assert.rejects(leggiLavagnetta({ foto: '<x>' }, { file: conChiave }), { status: 400 });
});
