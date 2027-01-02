'use strict';
/**
 * Lettura delle foto con Google Gemini: la usano il menu (lavagnetta.js) e i bigliettini degli asporti (biglietti.js).
 * La chiave sta in admin-server/ai.env (GEMINI_API_KEY=…), mai nel client. Si riscrive dal Pannello Sistema
 * e viene riletta a ogni foto: non serve riavviare niente.
 */
const fs = require('node:fs');

/** Il più veloce: basta per scritte chiare. */
const VELOCE = 'gemini-3.5-flash-lite';
/** Più lento (10-25 secondi) ma guarda meglio: è quello che si accorge delle righe cancellate con un tratto. */
const ATTENTO = 'gemini-3.5-flash';
const ENV_VUOTO = '# Chiave di Google Gemini, per leggere la foto del menu e dei bigliettini degli asporti.\n# Si crea su https://aistudio.google.com/apikey e si incolla dopo il segno =\nGEMINI_API_KEY=\n';

function errore(status, message) {
  return Object.assign(new Error(message), { status });
}

function leggiConfig(file) {
  let testo = '';
  try { testo = fs.readFileSync(file, 'utf8'); } catch { /* non ancora creato */ }
  const valore = (nome) => (new RegExp(`^[ \\t]*${nome}[ \\t]*=[ \\t]*(.*)$`, 'm').exec(testo)?.[1] || '').trim().replace(/^["']|["']$/g, '');
  return { chiave: valore('GEMINI_API_KEY'), modello: valore('GEMINI_MODEL') };
}

/** Solo testi, puliti e in numero limitato: vale per quello che manda il client e per quello che risponde Gemini. */
const elenco = (v, max) => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 120)).slice(0, max) : []);

/** Un errore che passa da solo: modello pieno, lento o in pausa. */
const passeggero = (status) => status === 429 || status >= 500;

/**
 * Manda la foto e restituisce l'oggetto JSON letto. Quello che c'è dentro va ancora controllato da chi chiama.
 * `modelli`: si prova il primo, e se è pieno o non risponde il successivo. nginx aspetta 60 secondi in tutto.
 */
async function chiediGemini(foto, richiesta, { file, chiama = fetch, modelli = [VELOCE, VELOCE] }) {
  const { chiave, modello } = leggiConfig(file);
  if (!chiave) throw errore(503, 'Manca la chiave di Gemini. Si mette in Pannello Sistema, File di configurazione, Lettura foto.');
  if (typeof foto !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(foto)) throw errore(400, 'Foto mancante');

  const daProvare = modello ? [modello, modello] : modelli;
  const corpo = JSON.stringify(richiesta(foto));
  const fine = Date.now() + 55_000;
  let ultimo;
  for (const [n, m] of daProvare.entries()) {
    const resta = fine - Date.now();
    try {
      return await unaProva(m, chiave, corpo, chiama, n < daProvare.length - 1 ? Math.min(38_000, resta) : resta);
    } catch (e) {
      ultimo = e;
      if (!e.passa) break;
    }
  }
  throw ultimo;
}

async function unaProva(modello, chiave, corpo, chiama, attesa) {
  let res;
  try {
    res = await chiama(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modello)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chiave },
      body: corpo,
      signal: AbortSignal.timeout(Math.max(1, attesa)),
    });
  } catch {
    throw Object.assign(errore(504, 'Google non risponde. Riprova tra poco.'), { passa: true });
  }
  const risposta = await res.json().catch(() => null);
  if (!res.ok) {
    const messaggio = String(risposta?.error?.message || '');
    console.error(`[FOTO] ${modello} ${res.status}: ${messaggio.slice(0, 200)}`);
    if (res.status === 401 || res.status === 403 || /API key/i.test(messaggio)) throw errore(503, 'La chiave di Gemini non è valida. Controllala nel Pannello Sistema.');
    const e = res.status === 429 ? errore(429, 'Troppe foto per il piano gratuito. Aspetta qualche minuto e riprova.') : errore(502, 'Google non è riuscito a leggere la foto. Riprova tra poco.');
    throw Object.assign(e, { passa: passeggero(res.status) });
  }
  const testo = (risposta?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  try { return JSON.parse(testo); } catch { throw errore(502, 'La foto non è stata letta. Riprova, più da vicino e con più luce.'); }
}

module.exports = { chiediGemini, leggiConfig, elenco, VELOCE, ATTENTO, ENV_VUOTO };
