'use strict';
/**
 * Verifica del token dello staff (quello che il gestionale riceve dopo il PIN, emesso da
 * `staff_login` in Postgres) per gli agent sul server: admin-server, ecr-agent, wa-agent.
 *
 * Così non serve più un secret da copiare a mano su ogni tablet: chi è entrato col PIN
 * ha già il token, e l'agent lo controlla con lo stesso JWT secret di Supabase.
 *
 * Il secret si legge da solo (nessuna configurazione):
 *   1. variabile d'ambiente STAFF_JWT_SECRET, se impostata
 *   2. SUPABASE_AUTH_JWT_SECRET in <RISTO_BASE>/supabase/.env (default /opt/risto),
 *      il file scritto da linux/rotate-jwt-secret.sh. Riletto se cambia (rotazione del secret).
 *
 * Nessuna dipendenza: solo node:crypto e node:fs.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.RISTO_BASE || '/opt/risto';
const ENV_FILE = process.env.STAFF_JWT_ENV_FILE || path.join(BASE, 'supabase', '.env');
const ISSUER = 'risto-staff';

let cached = { mtimeMs: -1, secret: '' };

function readSecret() {
  if (process.env.STAFF_JWT_SECRET) return process.env.STAFF_JWT_SECRET;
  try {
    const st = fs.statSync(ENV_FILE);
    if (st.mtimeMs !== cached.mtimeMs) {
      const m = /^SUPABASE_AUTH_JWT_SECRET=(.*)$/m.exec(fs.readFileSync(ENV_FILE, 'utf8'));
      cached = { mtimeMs: st.mtimeMs, secret: m ? m[1].trim().replace(/^["']|["']$/g, '') : '' };
    }
    return cached.secret;
  } catch {
    return '';
  }
}

/** true se l'agent sa verificare i token (secret trovato) */
function isConfigured() {
  return readSecret() !== '';
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/**
 * Restituisce i dati del token ({ sub, staff_role, exp }) se valido, altrimenti null.
 * `roles`: ruoli ammessi (es. ['admin'] o ['admin', 'waiter']); vuoto = qualsiasi operatore.
 */
function verifyStaffToken(token, roles = []) {
  const secret = readSecret();
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const expected = b64url(crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest());
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (header.alg !== 'HS256') return null;
  if (claims.iss !== ISSUER) return null;                           // niente chiavi anon/service di Supabase
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return null;
  if (roles.length && !roles.includes(claims.staff_role)) return null;
  return claims;
}

/** Token dalla richiesta: header `Authorization: Bearer …`, oppure `?token=` se `allowQuery` (EventSource non manda header). */
function tokenFromRequest(req, { allowQuery = false } = {}) {
  const h = req.headers['authorization'];
  if (typeof h === 'string' && h.startsWith('Bearer ')) return h.slice(7).trim();
  if (allowQuery) {
    try { return new URL(req.url || '/', 'http://x').searchParams.get('token') || ''; } catch { return ''; }
  }
  return '';
}

/** Comodo per le rotte: dati dell'operatore se la richiesta è autorizzata, altrimenti null. */
function staffFromRequest(req, roles = [], opts) {
  return verifyStaffToken(tokenFromRequest(req, opts), roles);
}

module.exports = { verifyStaffToken, tokenFromRequest, staffFromRequest, isConfigured };
