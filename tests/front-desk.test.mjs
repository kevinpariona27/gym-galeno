import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';

const now = 1800000000000;
const today = '2027-01-15';
const digest = value => createHash('sha256').update(value).digest('hex');
const tokens = {
  admin: '11'.repeat(32), reception: '22'.repeat(32), trainer: '33'.repeat(32), gated: '44'.repeat(32),
  member: '55'.repeat(32), memberPhone: '66'.repeat(32)
};
const png = (...tail) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...tail]);
const jpeg = new Uint8Array([255, 216, 255, 224, 1, 2, 3]);
const bundle = build({ stdin: { contents: `
  import { createStaffIdentityApp } from './apps/api/src/index.ts';
  const app = createStaffIdentityApp({ now: () => ${now} });
  export default { fetch(request, env, ctx) {
    return app.fetch(request, { ...env, QR_SIGNING_KEY_HEX: '${'ab'.repeat(32)}' }, ctx);
  } };
`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });

async function setup(t, { photos = true } = {}) {
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'front-desk', modules: true,
    script: (await bundle).outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'front-desk-db' }, ...(photos ? { r2Buckets: { ENTRY_PHOTOS: 'front-desk-photos' } } : {}) }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'front-desk');
  await migrateIdentity(db);
  for (const [id, name, role, gate] of [['admin', 'Zoe Admin', 'Admin', 0], ['reception', 'Rita Reception', 'Reception', 0],
    ['trainer', 'Tom Trainer', 'Trainer', 0], ['gated', 'Gina Gated', 'Admin', 1]]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
      VALUES (?,?,'12345678',?,?,'salt','hash',?,?)`).bind(id, name, `${id}@example.test`, role, gate, now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(digest(tokens[id]), id, now + 1000000).run();
  }
  await db.prepare(`INSERT INTO staff (id,name,dni,email,role,must_change_password,created_at)
    VALUES ('pending','Ana Trainer','12345679','pending@example.test','Trainer',1,?)`).bind(now).run();
  for (const [id, dni] of [['member', '00123456'], ['other', '00123457']]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
      VALUES (?,?,'Synthetic Member','555','Contact','556',?)`).bind(id, dni, now).run();
  }
  for (const key of ['member', 'memberPhone']) {
    await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
      .bind(digest(tokens[key]), 'member', now + 1000000).run();
  }
  // Every response is drained here so Miniflare can accept the next request.
  async function call(method, path, actor, body, headers = {}) {
    const raw = body instanceof Uint8Array;
    const response = await worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method,
      headers: { ...(actor ? { cookie: `session=${tokens[actor]}` } : {}),
        ...(body === undefined || raw ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }) });
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.equal(response.headers.get('cache-control'), 'no-store');
    let json = null;
    try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* not JSON */ }
    return { status: response.status, json, bytes, cookie: response.headers.get('set-cookie') };
  }
  async function denies(method, path, actors, body, headers) {
    for (const actor of actors) {
      const expected = actor === null || actor === 'member' ? 401 : 403;
      assert.equal((await call(method, path, actor, body, headers)).status, expected, `${method} ${path} as ${actor}`);
    }
  }
  return { worker, db, call, denies };
}

test('A73 Admin and Reception find a member by exact DNI only', async t => {
  const { db, call, denies } = await setup(t);
  await denies('POST', '/members/lookups', [null, 'member', 'trainer', 'gated'], { dni: '00123456' });
  const expected = { id: 'member', dni: '00123456', name: 'Synthetic Member', phone: '555', email: null,
    emergencyContact: { name: 'Contact', phone: '556' }, activated: false, hasPhoto: false };
  for (const actor of ['admin', 'reception']) {
    const found = await call('POST', '/members/lookups', actor, { dni: '00123456' });
    assert.equal(found.status, 200);
    assert.deepEqual(found.json, expected);
  }
  await db.prepare(`UPDATE members SET email = 'member@example.test', emergency_relationship = 'Sister', photo = 'ref',
    password_salt = 'salt', password_hash = 'hash' WHERE id = 'member'`).run();
  assert.deepEqual((await call('POST', '/members/lookups', 'reception', { dni: '00123456' })).json, { ...expected,
    email: 'member@example.test', emergencyContact: { ...expected.emergencyContact, relationship: 'Sister' },
    activated: true, hasPhoto: true });
  assert.equal((await call('POST', '/members/lookups', 'reception', { dni: '99999999' })).status, 404);
  for (const body of [{}, { dni: '0012345' }, { dni: '0012345%' }, { dni: '00123456', name: 'x' }]) {
    assert.equal((await call('POST', '/members/lookups', 'reception', body)).status, 400);
  }
});

test('A73 member ID opens only the same individual summary as exact DNI', async t => {
  const { call, denies } = await setup(t);
  const path = '/members/member/summary';
  const original = await call('POST', '/members/lookups', 'admin', { dni: '00123456' });
  assert.equal(original.status, 200);
  for (const target of [path, '/members/unknown/summary']) {
    await denies('GET', target, [null, 'member', 'trainer', 'gated']);
  }
  for (const actor of ['admin', 'reception']) {
    const result = await call('GET', path, actor);
    assert.equal(result.status, 200);
    assert.equal(result.cookie, null);
    assert.deepEqual(result.json, original.json);
    const missing = await call('GET', '/members/00123456/summary', actor);
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.json, { code: 'not_found', message: 'Not found.' });
  }
  const after = await call('POST', '/members/lookups', 'admin', { dni: '00123456' });
  assert.equal(after.status, 200);
  assert.deepEqual(after.json, original.json);
});

test('A74 staff and trainer lists expose only role-appropriate fields', async t => {
  const { call, denies } = await setup(t);
  await denies('GET', '/staff', [null, 'member', 'trainer', 'reception', 'gated']);
  await denies('GET', '/trainers', [null, 'member', 'trainer', 'gated']);
  const staff = await call('GET', '/staff', 'admin');
  assert.equal(staff.status, 200);
  assert.deepEqual(staff.json, { staff: [
    { id: 'pending', name: 'Ana Trainer', email: 'pending@example.test', role: 'Trainer', activated: false, deactivated: false },
    { id: 'gated', name: 'Gina Gated', email: 'gated@example.test', role: 'Admin', activated: true, deactivated: false },
    { id: 'reception', name: 'Rita Reception', email: 'reception@example.test', role: 'Reception', activated: true, deactivated: false },
    { id: 'trainer', name: 'Tom Trainer', email: 'trainer@example.test', role: 'Trainer', activated: true, deactivated: false },
    { id: 'admin', name: 'Zoe Admin', email: 'admin@example.test', role: 'Admin', activated: true, deactivated: false }
  ] });
  for (const actor of ['admin', 'reception']) {
    const trainers = await call('GET', '/trainers', actor);
    assert.equal(trainers.status, 200);
    assert.deepEqual(trainers.json, { trainers: [{ id: 'pending', name: 'Ana Trainer' }, { id: 'trainer', name: 'Tom Trainer' }] });
  }
});

test('A90 a trainer lists only the members assigned to them now', async t => {
  const { db, call, denies } = await setup(t);
  const path = '/me/assigned-members';
  await denies('GET', path, [null, 'member', 'admin', 'reception', 'gated']);
  assert.deepEqual((await call('GET', path, 'trainer')).json, { trainerId: 'trainer', members: [] });

  await db.prepare("UPDATE members SET name = 'Ana First' WHERE id = 'other'").run();
  const assign = (memberId, trainerId, expectedRevision) =>
    call('PUT', `/members/${memberId}/trainer-assignment`, 'reception', { trainerId, expectedRevision });
  assert.equal((await assign('member', 'trainer', 0)).status, 200);
  assert.equal((await assign('other', 'trainer', 0)).status, 200);
  const routine = name => call('PUT', '/members/member/routine', 'trainer', { expectedActiveId: null, templateId: null, name, days: [{ day: 1, exerciseIds: [] }] });
  const first = await routine('Old plan');
  assert.equal(first.status, 200);
  assert.equal((await call('PUT', '/members/member/routine', 'trainer',
    { expectedActiveId: first.json.id, templateId: null, name: 'New plan', days: [{ day: 1, exerciseIds: [] }] })).status, 200);
  assert.deepEqual((await call('GET', path, 'trainer')).json, { trainerId: 'trainer', members: [
    { id: 'other', name: 'Ana First', routineName: null },
    { id: 'member', name: 'Synthetic Member', routineName: 'New plan' }
  ] });

  assert.equal((await assign('member', 'pending', 1)).status, 200);
  assert.equal((await assign('other', null, 1)).status, 200);
  assert.deepEqual((await call('GET', path, 'trainer')).json, { trainerId: 'trainer', members: [] });

  await db.prepare("UPDATE staff SET must_change_password = 1 WHERE id = 'trainer'").run();
  const gated = await call('GET', path, 'trainer');
  assert.deepEqual([gated.status, gated.json.code], [403, 'password_change_required']);
});

test('A75 sign-out ends only the presented session', async t => {
  const { call } = await setup(t);
  const cleared = /^session=; Path=\/api\/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict$/;
  const foreign = await call('DELETE', '/sessions/current', 'member', undefined, { origin: 'https://other.example.test' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.cookie, null);
  assert.equal((await call('GET', '/me/balance', 'member')).status, 200);
  for (let i = 0; i < 2; i++) {
    const out = await call('DELETE', '/sessions/current', 'member');
    assert.equal(out.status, 204);
    assert.match(out.cookie, cleared);
  }
  assert.equal((await call('GET', '/me/balance', 'member')).status, 401);
  assert.equal((await call('GET', '/me/balance', 'memberPhone')).status, 200);
  assert.equal((await call('DELETE', '/sessions/current', 'reception')).status, 204);
  assert.equal((await call('GET', '/trainers', 'reception')).status, 401);
  assert.equal((await call('GET', '/trainers', 'admin')).status, 200);
  assert.equal((await call('DELETE', '/sessions/current', 'gated')).status, 204);
  assert.equal((await call('DELETE', '/sessions/current', null)).status, 204);
});

test('A76 Admin lists one membership\'s payments and can reverse from the list', async t => {
  const { call, denies } = await setup(t);
  const sell = async memberId => (await call('POST', `/members/${memberId}/memberships`, 'reception',
    { plan: 'monthly', paymentDeadline: today })).json.id;
  const membership = await sell('member'), unrelated = await sell('other');
  const path = `/memberships/${membership}/payments`;
  await denies('GET', path, [null, 'member', 'trainer', 'reception', 'gated']);
  assert.deepEqual((await call('GET', path, 'admin')).json, { payments: [] });
  assert.equal((await call('POST', '/cash-sessions', 'reception', { openingFloatCentimos: 0 })).status, 201);
  const cash = { paymentId: randomUUID(), method: 'cash', amountCentimos: 3000 };
  const yape = { paymentId: randomUUID(), method: 'yape', amountCentimos: 1000, fundsVerified: true, reference: 'SYN-1' };
  assert.equal((await call('POST', path, 'reception', cash)).status, 201);
  assert.equal((await call('POST', path, 'admin', yape)).status, 201);
  assert.equal((await call('POST', `/memberships/${unrelated}/payments`, 'reception', { ...cash, paymentId: randomUUID() })).status, 201);
  const at = new Date(now).toISOString();
  const rows = [
    { id: cash.paymentId, method: 'cash', amountCentimos: 3000, reference: null, recordedBy: 'reception', recordedAt: at, reversal: null },
    { id: yape.paymentId, method: 'yape', amountCentimos: 1000, reference: 'SYN-1', recordedBy: 'admin', recordedAt: at, reversal: null }
  ];
  const listed = await call('GET', path, 'admin');
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.json, { payments: rows });
  assert.equal((await call('POST', `/payments/${listed.json.payments[0].id}/reversal`, 'admin', { justification: 'Wrong member' })).status, 204);
  rows[0].reversal = { reversedBy: 'admin', reversedAt: at, reason: 'Wrong member' };
  assert.deepEqual((await call('GET', path, 'admin')).json, { payments: rows });
  assert.equal((await call('GET', '/memberships/missing/payments', 'admin')).status, 404);
});

test('A77 uploaded photo reaches the QR check and replacement removes the old object', async t => {
  const { worker, db, call, denies } = await setup(t);
  const bucket = await worker.getR2Bucket('ENTRY_PHOTOS', 'front-desk');
  const keys = async () => (await bucket.list()).objects.map(object => object.key);
  const audits = async () => (await db.prepare(
    "SELECT actor_staff_id, member_id FROM member_identity_audit WHERE action = 'member_photo_replace' ORDER BY rowid").all()).results;
  const upload = (actor, bytes, type, id = 'member') => call('PUT', `/members/${id}/photo`, actor, bytes, { 'content-type': type });
  await denies('PUT', '/members/member/photo', [null, 'member', 'trainer', 'gated'], png(1), { 'content-type': 'image/png' });
  for (const [bytes, type] of [[png(1), 'image/jpeg'], [jpeg, 'image/png'], [png(1), 'image/svg+xml'], [new Uint8Array(0), 'image/png'],
    [new TextEncoder().encode('<svg onload=alert(1)>'), 'image/png']]) {
    assert.equal((await upload('reception', bytes, type)).status, 400, type);
  }
  const limit = 2 * 1024 * 1024;
  const sized = size => { const bytes = new Uint8Array(size); bytes.set(png()); return bytes; };
  assert.equal((await upload('reception', sized(limit + 1), 'image/png')).status, 413);
  assert.equal((await upload('reception', png(1), 'image/png', 'missing')).status, 404);
  assert.deepEqual(await keys(), []);
  assert.deepEqual(await audits(), []);
  assert.equal((await call('POST', '/members/lookups', 'reception', { dni: '00123456' })).json.hasPhoto, false);

  assert.equal((await upload('reception', sized(limit), 'image/png')).status, 204);
  const [first] = await keys();
  assert.ok(!first.includes('00123456'));
  assert.equal((await upload('admin', jpeg, 'image/jpeg')).status, 204);
  const stored = await keys();
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0], first);
  assert.deepEqual(await audits(), [{ actor_staff_id: 'reception', member_id: 'member' }, { actor_staff_id: 'admin', member_id: 'member' }]);
  assert.equal((await call('POST', '/members/lookups', 'reception', { dni: '00123456' })).json.hasPhoto, true);

  assert.equal((await call('POST', '/members/member/memberships', 'reception', { plan: 'monthly', paymentDeadline: today })).status, 201);
  const qr = await call('POST', '/me/entry-qr', 'member');
  const check = await call('POST', '/entry/qr-scans', 'reception', { token: qr.json.token });
  assert.equal(check.status, 200);
  const photo = await call('POST', `/entry/checks/${check.json.checkId}/photo`, 'reception');
  assert.equal(photo.status, 200);
  assert.deepEqual(photo.bytes, jpeg);
  assert.equal((await call('POST', `/entry/checks/${check.json.checkId}/confirmation`, 'reception',
    { physicalIdentityConfirmed: true })).status, 201);

  // A reference typed at registration may name another member's object; replacing it must not delete that object.
  await db.prepare("UPDATE members SET photo = ? WHERE id = 'other'").bind(stored[0]).run();
  assert.equal((await upload('reception', png(2), 'image/png', 'other')).status, 204);
  assert.ok((await keys()).includes(stored[0]));
  assert.equal((await keys()).length, 2);
});

test('A77 photo upload reports missing storage without changing the member', async t => {
  const { db, call } = await setup(t, { photos: false });
  assert.equal((await call('PUT', '/members/member/photo', 'reception', png(1), { 'content-type': 'image/png' })).status, 503);
  assert.equal(await db.prepare("SELECT photo FROM members WHERE id = 'member'").first('photo'), null);
});

test('staff navigation restores only the current credential-ready identity', async t => {
  const { call, denies } = await setup(t);
  for (const [staffId, role] of Object.entries({ admin: 'Admin', reception: 'Reception', trainer: 'Trainer' })) {
    const response = await call('GET', '/sessions/current', staffId);
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, { staffId, name: { admin: "Zoe Admin", reception: "Rita Reception", trainer: "Tom Trainer" }[staffId], role });
  }
  await denies('GET', '/sessions/current', [null, 'member', 'gated']);
});
