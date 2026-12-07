import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';
import { explain } from '../apps/web/src/reception-utils.ts';

const now = 1800000000000;
const digest = value => createHash('sha256').update(value).digest('hex');
const tokens = { admin: '11'.repeat(32), second: '22'.repeat(32), reception: '33'.repeat(32), trainer: '44'.repeat(32), gated: '55'.repeat(32) };
const password = 'synthetic-password-12345';
const bundle = build({ stdin: { contents: `
  import { createStaffIdentityApp } from './apps/api/src/index.ts';
  export default createStaffIdentityApp({ now: () => ${now} });
`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });

async function setup(t) {
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'deactivation', modules: true,
    script: (await bundle).outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'deactivation-db' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'deactivation');
  await migrateIdentity(db);
  for (const [id, role, gate] of [['admin', 'Admin', 0], ['second', 'Admin', 0], ['reception', 'Reception', 0], ['trainer', 'Trainer', 0], ['gated', 'Admin', 1]]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
      VALUES (?,?,'12345678',?,?,'salt','hash',?,?)`).bind(id, id, `${id}@example.test`, role, gate, now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)').bind(digest(tokens[id]), id, now + 1000000).run();
  }
  for (const [id, dni] of [['ana', '00123456'], ['luis', '00123457']]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
      VALUES (?,?,?,'555','Contact','556',?)`).bind(id, dni, id, now).run();
  }
  async function call(method, path, actor, body, headers = {}) {
    const response = await worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method,
      headers: { ...(actor ? { cookie: `session=${tokens[actor]}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  }
  const recover = (id, actor = 'admin') => call('POST', `/staff/${id}/assisted-recovery`, actor, { originalDocumentChecked: true, observedDni: '12345678' });
  const complete = token => call('POST', '/recovery/completions', null, { token, newPassword: password });
  const signIn = id => call('POST', '/sessions/staff', null, { email: `${id}@example.test`, password });
  const person = async id => (await call('GET', '/staff', 'admin')).json.staff.find(item => item.id === id);
  const audits = async () => (await db.prepare("SELECT actor_id, target_id, action FROM identity_audit WHERE action IN ('staff_deactivate','staff_reactivate') ORDER BY rowid").all()).results;
  return { db, call, recover, complete, signIn, person, audits };
}

test('A94 deactivation shuts every way in at once and keeps the history', async t => {
  const { db, call, recover, complete, signIn, person, audits } = await setup(t);
  assert.equal((await complete((await recover('reception')).json.token)).status, 204);
  assert.equal((await signIn('reception')).status, 204);
  await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)').bind(digest(tokens.reception), 'reception', now + 1000000).run();
  await db.prepare(`INSERT INTO identity_email_tokens (token_hash, account_kind, account_id, email, generation, expires_at)
    VALUES ('synthetic', 'staff', 'reception', 'reception@example.test', 0, ?)`).bind(now + 1000000).run();
  const pendingKey = (await recover('reception')).json.token;
  assert.equal((await call('GET', '/trainers', 'reception')).status, 200);

  assert.equal((await call('POST', '/staff/reception/deactivation', 'admin')).status, 204);
  assert.equal((await call('GET', '/trainers', 'reception')).status, 401);
  assert.equal((await signIn('reception')).status, 401);
  assert.equal((await complete(pendingKey)).status, 401);
  const refused = await recover('reception');
  assert.deepEqual([refused.status, refused.json.code], [409, 'staff_deactivated']);
  assert.deepEqual(await person('reception'), { id: 'reception', name: 'reception', email: 'reception@example.test', role: 'Reception', activated: false, deactivated: true });
  assert.equal(await db.prepare("SELECT count(*) AS n FROM staff_sessions WHERE staff_id = 'reception'").first('n'), 0);
  assert.equal(await db.prepare('SELECT count(*) AS n FROM identity_email_tokens').first('n'), 0);
  assert.deepEqual(await audits(), [{ actor_id: 'admin', target_id: 'reception', action: 'staff_deactivate' }]);
  assert.equal((await call('GET', '/staff', 'second')).status, 200);
  assert.equal((await call('POST', '/staff/reception/deactivation', 'admin')).status, 409);
  assert.equal((await audits()).length, 1);
});

test('A94 only another administrator may deactivate or reactivate', async t => {
  const { call, person, audits } = await setup(t);
  for (const action of ['deactivation', 'reactivation']) {
    for (const [actor, status] of [[null, 401], ['reception', 403], ['trainer', 403], ['gated', 403]]) {
      assert.equal((await call('POST', `/staff/second/${action}`, actor)).status, status, `${action} as ${actor}`);
    }
    assert.equal((await call('POST', `/staff/second/${action}`, 'admin', undefined, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('POST', `/staff/unknown/${action}`, 'admin')).status, 404);
  }
  const own = await call('POST', '/staff/admin/deactivation', 'admin');
  assert.deepEqual([own.status, own.json.code], [409, 'own_account']);
  assert.equal((await call('POST', '/staff/second/reactivation', 'admin')).status, 409);
  assert.equal((await person('second')).deactivated, false);
  assert.deepEqual(await audits(), []);
  // Two administrators removing each other at the same moment must leave one of them.
  const both = await Promise.all([call('POST', '/staff/second/deactivation', 'admin'), call('POST', '/staff/admin/deactivation', 'second')]);
  assert.equal(both.filter(answer => answer.status === 204).length, 1);
});

test('A95 a deactivated trainer leaves the trainer list and their members', async t => {
  const { db, call, person } = await setup(t);
  const path = id => `/members/${id}/trainer-assignment`;
  assert.equal((await call('PUT', path('ana'), 'reception', { trainerId: 'trainer', expectedRevision: 0 })).status, 200);
  // Assignments older than revisions have no revision row and count as revision 1.
  await db.prepare("INSERT INTO member_trainer_assignments (member_id, staff_id) VALUES ('luis', 'trainer')").run();
  assert.equal((await call('POST', '/staff/trainer/deactivation', 'admin')).status, 204);
  assert.deepEqual((await call('GET', '/trainers', 'reception')).json, { trainers: [] });
  assert.deepEqual((await call('GET', path('ana'), 'reception')).json, { memberId: 'ana', trainerId: null, revision: 2 });
  assert.deepEqual((await call('GET', path('luis'), 'reception')).json, { memberId: 'luis', trainerId: null, revision: 2 });
  // A screen opened before the change cannot put the trainer back.
  assert.equal((await call('PUT', path('ana'), 'reception', { trainerId: 'trainer', expectedRevision: 1 })).status, 404);
  assert.equal((await call('PUT', path('luis'), 'reception', { trainerId: 'trainer', expectedRevision: 2 })).status, 404);
  assert.equal((await call('POST', '/staff/trainer/reactivation', 'admin')).status, 204);
  assert.deepEqual((await call('GET', path('ana'), 'reception')).json, { memberId: 'ana', trainerId: null, revision: 2 });
  assert.equal((await person('trainer')).deactivated, false);
});

test('A95 reactivation returns the account without a password', async t => {
  const { call, recover, complete, signIn, person, audits } = await setup(t);
  const old = (await recover('reception')).json.token;
  assert.equal((await call('POST', '/staff/reception/deactivation', 'admin')).status, 204);
  assert.equal((await call('POST', '/staff/reception/reactivation', 'second')).status, 204);
  assert.deepEqual(await person('reception'), { id: 'reception', name: 'reception', email: 'reception@example.test', role: 'Reception', activated: false, deactivated: false });
  assert.equal((await call('GET', '/trainers', 'reception')).status, 401);
  assert.equal((await signIn('reception')).status, 401);
  assert.equal((await complete(old)).status, 401);
  assert.equal((await complete((await recover('reception')).json.token)).status, 204);
  assert.equal((await signIn('reception')).status, 204);
  assert.deepEqual((await audits()).map(row => row.action), ['staff_deactivate', 'staff_reactivate']);
});

test('A94 the screen explains why an account was not deactivated', () => {
  assert.match(explain('deactivateStaff', { status: 409, code: 'own_account' }), /tu propia cuenta/);
  assert.match(explain('deactivateStaff', { status: 409, code: 'conflict' }), /lista/);
  assert.match(explain('staffAccess', { status: 409, code: 'staff_deactivated' }), /desactivada/);
});
