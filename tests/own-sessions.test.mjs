import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { localIdentityMigrations, migrateIdentity } from '../scripts/local-identity.mjs';
import { hashPassword } from '../packages/db/dist/index.js';

const start = Date.parse('2026-12-11T15:12:00Z');
const original = 'synthetic-original-password';
const replacement = 'synthetic-replacement-password';
const digest = value => createHash('sha256').update(value).digest('hex');
const cookie = value => 'session=' + value;
const account = {
  admin: { role: 'Admin', email: 'admin@example.test', dni: '00000001' },
  reception: { role: 'Reception', email: 'reception@example.test', dni: '00000002' },
  trainer: { role: 'Trainer', email: 'trainer@example.test', dni: '00000003' },
  gated: { role: 'Trainer', email: 'gated@example.test', dni: '00000004' },
  member: { dni: '00000005' },
  other: { dni: '00000006' }
};
const bundle = build({
  stdin: { contents: `
    import { createStaffIdentityApp } from './apps/api/src/index.ts';
    let now = ${start};
    const app = createStaffIdentityApp({ now: () => now });
    export default { fetch(request, env, ctx) {
      if (new URL(request.url).pathname === '/__test_clock') {
        now = Number(request.headers.get('x-time'));
        return new Response(null, { status: 204 });
      }
      return app.fetch(request, env, ctx);
    } };
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false
});

async function setup(t) {
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'identity', modules: true,
    script: (await bundle).outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'identity' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'identity');

  // Install the pre-feature schema before seeding already-issued credentials.
  for (const name of localIdentityMigrations.filter(name => Number(name.split('_')[0]) < 21)) {
    const sql = await readFile(new URL('../packages/db/migrations/' + name, import.meta.url), 'utf8');
    await db.batch(sql.split(';').map(value => value.trim()).filter(Boolean).map(value => db.prepare(value)));
  }
  const legacy = {};
  let index = 0;
  for (const [id, { role, email, dni }] of Object.entries(account)) {
    const { salt, hash } = await hashPassword(original);
    if (role) {
      await db.prepare(`INSERT INTO staff (id, name, dni, email, role, password_salt, password_hash, must_change_password, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, id, dni, email, role, salt, hash, id === 'gated' ? 1 : 0, start - 1000).run();
    } else {
      await db.prepare(`INSERT INTO members (id, dni, name, phone, emergency_name, emergency_phone, registration_consent_at,
        password_salt, password_hash) VALUES (?, ?, ?, '5550101', 'Contact', '5550102', ?, ?, ?)`)
        .bind(id, dni, id, start - 1000, salt, hash).run();
    }
    const kind = role ? 'staff' : 'member';
    const token = (++index).toString(16).padStart(64, '0');
    const hashOfToken = digest(token);
    legacy[id] = cookie(token);
    await db.prepare(`INSERT INTO ${kind}_sessions (token_hash, ${kind}_id, expires_at) VALUES (?, ?, ?)`)
      .bind(hashOfToken, id, start + 60_000).run();
  }
  await migrateIdentity(db);

  async function call(method, path, session, body, headers = {}) {
    const res = await worker.dispatchFetch('http://127.0.0.1/api/v1' + path, { method, headers: {
      ...(session ? { cookie: session } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const raw = await res.text();
    const json = res.headers.get('content-type')?.includes('application/json') ? JSON.parse(raw) : null;
    return { status: res.status, headers: res.headers, json, raw };
  }
  const login = async (id, password = original) => {
    const { role, email, dni } = account[id];
    const answer = await call('POST', role ? '/sessions/staff' : '/sessions/member', null, role ? { email, password } : { dni, password });
    assert.equal(answer.status, 204);
    return answer.headers.get('set-cookie').split(';')[0];
  };
  const clock = async now => {
    const response = await worker.dispatchFetch('http://127.0.0.1/__test_clock', { headers: { 'x-time': String(now) } });
    assert.equal(response.status, 204);
  };
  const list = session => call('GET', '/me/sessions', session);
  const revoke = (id, session, headers) => call('DELETE', '/me/sessions/' + id, session, undefined, headers);
  return { db, legacy, call, login, clock, list, revoke };
}

async function inventory(list, session, starts, secrets = []) {
  const result = await list(session);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.has('set-cookie'), false);
  assert.deepEqual(Object.keys(result.json), ['sessions']);
  const rows = result.json.sessions;
  for (const value of [session, ...secrets]) {
    const token = value.slice('session='.length);
    assert.equal(result.raw.includes(token), false);
    assert.equal(result.raw.includes(digest(token)), false);
  }
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['current', 'id', 'startedAt']);
    assert.match(row.id, /^[0-9a-f]{32}$/);
  }
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.deepEqual(rows.map(row => [row.current, row.startedAt]), starts);
  return rows;
}

test('A105 active legacy and new sessions list their actual start times and only their own sessions', async t => {
  const { db, legacy, login, clock, list } = await setup(t);
  for (const id of ['admin', 'reception', 'trainer', 'member', 'other']) {
    const [old] = await inventory(list, legacy[id], [[true, null]]);
    const first = await login(id);
    await clock(start + 1000);
    const second = await login(id);
    await migrateIdentity(db); // A repeated upgrade preserves management IDs and timestamps.
    const rows = await inventory(list, first, [[true, '2026-12-11T15:12:00.000Z'],
      [false, '2026-12-11T15:12:01.000Z'], [false, null]], [second, legacy[id]]);
    assert.equal(rows[2].id, old.id);
    assert.deepEqual((await list(second)).json.sessions.map(row => row.id), [rows[1].id, rows[0].id, rows[2].id]);
    await clock(start);
  }
  const unrecorded = 'f'.repeat(64);
  await db.prepare("INSERT INTO member_sessions (token_hash, member_id, expires_at) VALUES (?, 'other', ?)")
    .bind(digest(unrecorded), start + 60_000).run();
  const unrecordedSessions = await inventory(list, cookie(unrecorded), [[true, null],
    [false, '2026-12-11T15:12:01.000Z'], [false, '2026-12-11T15:12:00.000Z'], [false, null]]);
  assert.equal(unrecordedSessions.length, 4);
  await clock(start + 60_000);
  assert.equal((await list(legacy.member)).status, 401);
  assert.equal((await list(legacy.admin)).status, 401);
});

test('A105 only another active session of the authenticated account can be revoked', async t => {
  const { db, legacy, call, login, clock, list, revoke } = await setup(t);
  const member = await login('member');
  const staff = await login('admin');
  const otherStaff = await login('admin');
  const ids = {};
  for (const id of ['member', 'other', 'admin', 'reception', 'trainer']) {
    const answer = await list(legacy[id]);
    assert.equal(answer.status, 200);
    ids[id] = answer.json.sessions[0].id;
  }
  const snapshot = async () => {
    const snapshots = await db.batch(['staff_sessions', 'member_sessions'].map(table => db.prepare('SELECT * FROM ' + table + ' ORDER BY token_hash')));
    return snapshots.map(result => result.results);
  };
  const before = await snapshot();
  for (const [session, id] of [[member, ids.other], [member, ids.admin], [staff, ids.member], [staff, ids.reception], [staff, ids.trainer],
    [legacy.member, ids.member], [legacy.admin, ids.admin], [staff, '0'.repeat(32)], [staff, 'not-an-id']]) {
    const denied = await revoke(id, session);
    assert.deepEqual([denied.status, denied.json.code], [404, 'session_not_found']);
  }
  assert.equal((await list()).status, 401);
  assert.equal((await revoke(ids.member)).status, 401);
  assert.equal((await list(member + '; ' + member)).status, 401);
  assert.equal((await list(legacy.gated)).json.code, 'password_change_required');
  assert.equal((await revoke(ids.trainer, legacy.gated)).json.code, 'password_change_required');
  assert.equal((await revoke(ids.member, member, { origin: 'https://other.example.test' })).json.code, 'cross_origin');
  assert.deepEqual(await snapshot(), before);

  const revoked = await revoke(ids.member, member);
  assert.equal(revoked.status, 204);
  assert.equal(revoked.headers.get('cache-control'), 'no-store');
  assert.equal(revoked.headers.has('set-cookie'), false);
  assert.equal((await list(legacy.member)).status, 401);
  assert.equal((await revoke(ids.other, legacy.member)).status, 401);
  assert.equal((await revoke(ids.member, member)).status, 404);
  assert.equal((await list(member)).json.sessions.length, 1);
  assert.equal((await list(legacy.other)).status, 200);

  await clock(start + 60_000);
  assert.equal((await revoke(ids.admin, staff)).status, 404);
  assert.equal((await revoke(ids.admin, legacy.admin)).status, 401);
  const fromStaff = (await list(staff)).json.sessions;
  assert.equal(fromStaff.length, 2);
  assert.equal((await revoke(fromStaff[1].id, staff)).status, 204);
  assert.equal((await call('GET', '/sessions/current', otherStaff)).status, 401);
  assert.equal((await call('GET', '/sessions/current', staff)).status, 200);
});

test('A105 sign-out, password change and recovery keep their original session scope', async t => {
  const { legacy, call, login, list } = await setup(t);
  const admin = await login('admin');
  const staff = await login('reception');
  const member = await login('member');
  const sibling = await login('member');
  assert.equal((await call('DELETE', '/sessions/current', member)).status, 204);
  assert.equal((await list(member)).status, 401);
  assert.equal((await list(sibling)).json.sessions.length, 2);

  const change = session => call('PATCH', '/me/password', session, { currentPassword: original, newPassword: replacement });
  assert.equal((await change(sibling)).status, 204);
  assert.equal((await list(legacy.member)).status, 401);
  assert.equal((await list(sibling)).status, 401);
  assert.equal((await list(await login('member', replacement))).status, 200);

  const issue = await call('POST', '/staff/reception/assisted-recovery', admin, { originalDocumentChecked: true, observedDni: account.reception.dni });
  assert.equal(issue.status, 200);
  assert.equal((await call('POST', '/recovery/completions', null, { token: issue.json.token, newPassword: replacement })).status, 204);
  assert.equal((await list(staff)).status, 401);
  assert.equal((await list(legacy.reception)).status, 401);
  assert.equal((await list(await login('reception', replacement))).status, 200);

  const memberRecovery = await call('POST', '/members/other/assisted-recovery', admin, { originalDocumentChecked: true });
  assert.equal(memberRecovery.status, 200);
  const other = await login('other');
  assert.equal((await call('POST', '/recovery/completions', null, { token: memberRecovery.json.token, newPassword: replacement })).status, 204);
  assert.equal((await list(legacy.other)).status, 401);
  assert.equal((await list(other)).status, 401);
  assert.equal((await list(await login('other', replacement))).status, 200);

  assert.equal((await change(legacy.gated)).status, 204);
  assert.equal((await list(legacy.gated)).status, 401);
  assert.equal((await list(await login('gated', replacement))).status, 200);
  assert.equal((await list(admin)).json.sessions.length, 2);
});

test('A105 expected account checks the cookie owner before listing, revoking or changing a password', async t => {
  const { legacy, call, login, list, revoke } = await setup(t);
  for (const [kind, owner, wrongKind, wrongId] of [
    ['staff', 'admin', 'member', 'trainer'], ['member', 'member', 'staff', 'other']
  ]) {
    const current = await login(owner);
    const before = (await list(current)).json;
    const otherSession = before.sessions.find(session => !session.current).id;
    const expected = value => ({ 'X-Expected-Account': value });
    const guardedList = headers => call('GET', '/me/sessions', current, undefined, headers);
    const change = headers => call('PATCH', '/me/password', current, {
      currentPassword: original, newPassword: replacement
    }, headers);

    assert.deepEqual((await guardedList(expected(`${kind}:${owner}`))).json, before);
    for (const value of [`${wrongKind}:${owner}`, `${kind}:${wrongId}`, 'invalid']) {
      const headers = expected(value);
      for (const send of [() => guardedList(headers), () => revoke(otherSession, current, headers), () => change(headers)]) {
        const denied = await send();
        assert.deepEqual([denied.status, denied.json?.code], [409, 'account_mismatch'],
          `Expected ${JSON.stringify(value)} with a ${kind}:${owner} session`);
        assert.equal(denied.headers.get('cache-control'), 'no-store');
        assert.equal(denied.headers.has('set-cookie'), false);
      }
    }
    assert.deepEqual((await list(current)).json, before);
    assert.equal((await list(legacy[owner])).status, 200);
    await login(owner);
  }
  const anonymous = await call('GET', '/me/sessions', null, undefined, { 'X-Expected-Account': 'member:member' });
  assert.equal(anonymous.status, 401);
});

test('A105 concurrent revocations cannot authorize a write from a revoked session', async t => {
  const { legacy, login, list, revoke } = await setup(t);
  const old = legacy.member;
  const recent = await login('member');
  const [oldId, recentId] = (await list(old)).json.sessions.map(row => row.id);
  const revocations = await Promise.all([revoke(recentId, old), revoke(oldId, recent)]);
  assert.deepEqual(revocations.map(answer => answer.status).sort(), [204, 401]);
  const survivor = revocations[0].status === 204 ? old : recent;
  const revoked = survivor === old ? recent : old;
  assert.equal((await list(survivor)).json.sessions.length, 1);
  assert.equal((await list(revoked)).status, 401);
});
