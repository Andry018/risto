'use strict';
// node --test shared/
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');

process.env.STAFF_JWT_SECRET = 'segreto-di-prova';
const { verifyStaffToken, staffFromRequest } = require('./staff-token.js');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function sign(claims, secret = 'segreto-di-prova', header = { alg: 'HS256', typ: 'JWT' }) {
  const h = b64(header), b = b64(claims);
  return `${h}.${b}.${crypto.createHmac('sha256', secret).update(`${h}.${b}`).digest('base64url')}`;
}
const now = Math.floor(Date.now() / 1000);
const staff = (role, extra = {}) => ({ iss: 'risto-staff', role: 'authenticated', sub: 'u1', staff_role: role, iat: now, exp: now + 3600, ...extra });

test('token valido di un amministratore', () => {
  assert.equal(verifyStaffToken(sign(staff('admin')), ['admin']).sub, 'u1');
});
test('ruolo non ammesso', () => {
  assert.equal(verifyStaffToken(sign(staff('kitchen')), ['admin', 'waiter']), null);
  assert.ok(verifyStaffToken(sign(staff('waiter')), ['admin', 'waiter']));
});
test('qualsiasi operatore se non si chiedono ruoli', () => {
  assert.ok(verifyStaffToken(sign(staff('kitchen'))));
});
test('firmato con un altro secret', () => {
  assert.equal(verifyStaffToken(sign(staff('admin'), 'altro')), null);
});
test('scaduto', () => {
  assert.equal(verifyStaffToken(sign(staff('admin', { exp: now - 10 }))), null);
});
test('chiave di Supabase (anon/service) non vale come token staff', () => {
  assert.equal(verifyStaffToken(sign({ iss: 'supabase-demo', role: 'service_role', exp: now + 3600 })), null);
});
test('algoritmo diverso da HS256 rifiutato', () => {
  assert.equal(verifyStaffToken(sign(staff('admin'), 'segreto-di-prova', { alg: 'none' })), null);
});
test('ruolo modificato dopo la firma', () => {
  const [h, , s] = sign(staff('waiter')).split('.');
  assert.equal(verifyStaffToken(`${h}.${b64(staff('admin'))}.${s}`), null);
});
test('token da header o da query (solo se permesso)', () => {
  const t = sign(staff('admin'));
  assert.ok(staffFromRequest({ headers: { authorization: `Bearer ${t}` }, url: '/x' }, ['admin']));
  assert.equal(staffFromRequest({ headers: {}, url: `/events?token=${t}` }), null);
  assert.ok(staffFromRequest({ headers: {}, url: `/events?token=${t}` }, [], { allowQuery: true }));
});
test('spazzatura', () => {
  for (const t of ['', 'a.b', 'a.b.c', null, undefined, 42]) assert.equal(verifyStaffToken(t), null);
});
