import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from '@gym/db';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('own entry QR issuance uses member sessions and a configured signing key', async t => {
  const now = 1800000000000;
  const bundle = await build({
    stdin: { contents: `
      import { createStaffIdentityApp } from './apps/api/src/index.ts';
      const app = createStaffIdentityApp({ now: () => ${now} });
      export default { fetch(request, env, ctx) {
        const key = request.headers.get('x-test-key');
        return app.fetch(request, { ...env, QR_SIGNING_KEY_HEX: key ?? undefined }, ctx);
      } };
    `, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, format: 'esm', platform: 'browser', write: false
  });
  const worker = new Miniflare(convertV4MiniflareOptions({
    name: 'local-identity', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-entry-test' }
  }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  const password = 'synthetic-entry-password';
  const credential = await hashPassword(password);
  for (const [id, dni] of [['synthetic-member-one', '00123456'], ['synthetic-member-two', '00123457']]) {
    await db.prepare(`INSERT INTO members (id, dni, name, phone, emergency_name, emergency_phone,
      registration_consent_at, password_salt, password_hash) VALUES (?, ?, 'Synthetic Member', '5550101',
      'Synthetic Contact', '5550102', ?, ?, ?)`)
      .bind(id, dni, now, credential.salt, credential.hash).run();
  }
  const request = (path, options = {}) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, options);
  async function login(dni) {
    const response = await request('/sessions/member', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dni, password }) });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  }
  const one = await login('00123456');
  const two = await login('00123457');
  const key = 'ab'.repeat(32); // Synthetic test key only; never a deployment secret.
  const issue = (cookie, signingKey = key, extra = {}) => request('/me/entry-qr', {
    method: 'POST', headers: { ...(cookie ? { cookie } : {}),
      ...(signingKey === null ? {} : { 'x-test-key': signingKey }), ...extra }
  });
  async function rejected(response, status, body) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), body);
  }
  const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
  await rejected(await issue(''), 401, unauthorized);
  await rejected(await issue(`${one}; ${one}`), 401, unauthorized);
  await rejected(await issue(one, key, { origin: 'https://other.example.test' }), 403,
    { code: 'cross_origin', message: 'Cross-origin request denied.' });
  for (const bad of [null, '', 'aa', 'zz'.repeat(32)]) {
    await rejected(await issue(one, bad), 503, { code: 'qr_unavailable', message: 'QR signing unavailable.' });
  }
  const tokens = [];
  for (const cookie of [one, one, two]) {
    const response = await issue(cookie);
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const result = await response.json();
    assert.deepEqual(Object.keys(result).sort(), ['expiresAt', 'token']);
    assert.equal(result.expiresAt, new Date(now + 60000).toISOString());
    assert.match(result.token, /^[0-9a-f]{64}\.[0-9a-f]{64}$/);
    const [handle, signature] = result.token.split('.');
    assert.equal(signature, createHmac('sha256', Buffer.from(key, 'hex')).update(handle).digest('hex'));
    for (const pii of ['00123456', '00123457', 'synthetic-member', 'Synthetic Member']) {
      assert.ok(!result.token.includes(pii));
    }
    tokens.push(result.token);
  }
  assert.equal(new Set(tokens).size, 3);
});

test('entry preflight enforces authorization, single use, private photos and DNI lookup', async t => {
  const now = 1800000000000;
  const bundle = await build({ stdin: { contents: `
    import { createStaffIdentityApp } from './apps/api/src/index.ts';
    export default { fetch(request, env, ctx) {
      return createStaffIdentityApp({ now: () => Number(request.headers.get('x-test-now') || ${now}) })
        .fetch(request, { ...env, QR_SIGNING_KEY_HEX: '${'ab'.repeat(32)}' }, ctx);
    } };
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'preflight', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'preflight-db' }, r2Buckets: { ENTRY_PHOTOS: 'preflight-photos' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'preflight');
  const bucket = await worker.getR2Bucket('ENTRY_PHOTOS', 'preflight');
  await migrateIdentity(db);
  const digest = value => createHash('sha256').update(value).digest('hex');
  const tokens = { member: '11'.repeat(32), admin: '22'.repeat(32), reception: '33'.repeat(32), trainer: '44'.repeat(32) };
  for (const [id, role] of [['admin', 'Admin'], ['reception', 'Reception'], ['trainer', 'Trainer']]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,created_at)
      VALUES (?,?,'12345678',?,?, 'salt','hash',?)`).bind(id, id, `${id}@example.test`, role, now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(digest(tokens[id]), id, now + 1000000).run();
  }
  await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,photo,registration_consent_at)
    VALUES ('member','00123456','Synthetic Member','555','Contact','556','member-photo',?)`).bind(now).run();
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(digest(tokens.member), 'member', now + 1000000).run();
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('membership','member','monthly','2027-01-01','2028-01-01','2028-01-01',7000,0,0,7000,7000,'admin',?)`)
    .bind(now).run();
  await bucket.put('member-photo', new Uint8Array([137, 80, 78, 71]),
    { httpMetadata: { contentType: 'image/png' }, customMetadata: { memberId: 'member' } });
  const request = (path, actor, body, time = now) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
    method: 'POST', headers: { ...(actor ? { cookie: `session=${tokens[actor]}` } : {}),
      'content-type': 'application/json', 'x-test-now': String(time) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const count = async table => (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n;
  for (const path of ['/entry/qr-scans', '/entry/dni-lookups', '/entry/checks/example/photo']) {
    assert.equal((await request(path, null, {})).status, 401);
    assert.equal((await request(path, 'trainer', {})).status, 403);
  }
  const issue = async () => {
    const response = await request('/me/entry-qr', 'member');
    assert.equal(response.status, 201);
    return (await response.json()).token;
  };
  const token = await issue();
  let response = await request('/entry/qr-scans', 'admin', { token });
  assert.equal(response.status, 200);
  const check = await response.json();
  assert.deepEqual(Object.keys(check).sort(), ['checkId', 'expiresAt', 'method', 'name']);
  assert.equal(check.method, 'qr');
  assert.equal(Date.parse(check.expiresAt), now + 300000);
  response = await request(`/entry/checks/${check.checkId}/photo`, 'reception');
  assert.equal(response.status, 404);
  response = await request(`/entry/checks/${check.checkId}/photo`, 'admin');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [137, 80, 78, 71]);
  response = await request('/entry/qr-scans', 'admin', { token });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'rejected' });
  const unviewedToken = await issue();
  response = await request('/entry/qr-scans', 'admin', { token: unviewedToken });
  const unviewed = await response.json();
  response = await request(`/entry/checks/${unviewed.checkId}/confirmation`, 'admin',
    { physicalIdentityConfirmed: true });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'use_original_dni' });
  assert.equal(await count('attendance'), 0);
  const expired = await issue();
  response = await request('/entry/qr-scans', 'admin', { token: expired }, now + 60000);
  assert.equal(response.status, 409);
  await db.prepare('UPDATE members SET photo = NULL WHERE id = ?').bind('member').run();
  const noPhoto = await issue();
  response = await request('/entry/qr-scans', 'admin', { token: noPhoto });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'use_original_dni' });
  assert.equal((await request('/entry/qr-scans', 'admin', { token: noPhoto })).status, 409);
  const before = [await count('entry_checks'), await count('entry_rejections'), await count('attendance')];
  response = await request('/entry/dni-lookups', 'admin', { dni: '99999999' });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'rejected' });
  assert.deepEqual([await count('entry_checks'), await count('entry_rejections'), await count('attendance')], before);
  response = await request('/entry/dni-lookups', 'admin', { dni: '00123456' });
  assert.equal(response.status, 200);
  const dniCheck = await response.json();
  assert.equal(dniCheck.method, 'dni');
  assert.equal(await count('attendance'), 0);
  const confirm = (actor, body) => request(`/entry/checks/${dniCheck.checkId}/confirmation`, actor, body);
  assert.equal((await confirm('reception', { physicalIdentityConfirmed: true })).status, 404);
  assert.equal((await confirm('admin', { physicalIdentityConfirmed: false })).status, 400);
  assert.equal(await count('attendance'), 0);
  const another = await request('/entry/dni-lookups', 'admin', { dni: '00123456' });
  const anotherCheck = await another.json();
  const results = await Promise.all([
    confirm('admin', { physicalIdentityConfirmed: true }),
    request(`/entry/checks/${anotherCheck.checkId}/confirmation`, 'admin', { physicalIdentityConfirmed: true })
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const success = results.find(r => r.status === 201);
  assert.deepEqual(Object.keys(await success.json()).sort(), ['attendanceId', 'localDate', 'method']);
  assert.equal((await confirm('admin', { physicalIdentityConfirmed: true })).status, 404);
  assert.equal(await count('attendance'), 1);
  response = await request('/entry/dni-lookups', 'admin', { dni: '00123456' });
  assert.equal(response.status, 409);
  const audit = actor => worker.dispatchFetch(
    'http://127.0.0.1/api/v1/entry/rejection-audit?from=2027-01-15&to=2027-01-15',
    { headers: { cookie: `session=${tokens[actor]}`, 'x-test-now': String(now) } });
  assert.equal((await audit('reception')).status, 403);
  response = await audit('admin');
  assert.equal(response.status, 200);
  const entries = (await response.json()).rejections;
  assert.ok(entries.some(entry => entry.reason === 'daily_limit'));
  assert.ok(entries.some(entry => entry.reason === 'photo_unavailable'));
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(), ['memberId', 'method', 'occurredAt', 'reason', 'staffId']);
  }
});

async function entryFixture(t, count = 0) {
  const start = Date.parse('2027-01-18T15:00:00Z'); // Monday, 10:00 in Lima.
  const bundle = await build({ stdin: { contents: `
    import { createStaffIdentityApp } from './apps/api/src/index.ts';
    export default { fetch(request, env, ctx) {
      return createStaffIdentityApp({ now: () => Number(request.headers.get('x-test-now')) })
        .fetch(request, { ...env, QR_SIGNING_KEY_HEX: '${'ab'.repeat(32)}' }, ctx);
    } };
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'entry-boundaries', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'entry-boundaries-db' }, r2Buckets: { ENTRY_PHOTOS: 'entry-boundaries-photos' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'entry-boundaries');
  const bucket = await worker.getR2Bucket('ENTRY_PHOTOS', 'entry-boundaries');
  await migrateIdentity(db);
  const digest = value => createHash('sha256').update(value).digest('hex');
  const tokens = { admin: '55'.repeat(32), qr: '66'.repeat(32), missing: '77'.repeat(32),
    reception: '88'.repeat(32), trainer: '99'.repeat(32), gated: 'aa'.repeat(32) };
  for (const [id, role, dni] of [
    ['admin', 'Admin', '12345678'], ['reception', 'Reception', '12345679'],
    ['trainer', 'Trainer', '12345680'], ['gated', 'Reception', '12345681']
  ]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
      VALUES (?,?,?,?,?,'salt','hash',?,?)`).bind(id, id, dni, `${id}@example.test`, role, Number(id === 'gated'), start).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(digest(tokens[id]), id, start + 30 * 86400000).run();
  }
  const memberDni = i => String(10000000 + i);
  const extra = Array.from({ length: count }, (_, i) => {
    tokens[`member-${i}`] = i.toString(16).padStart(64, '0');
    return [`member-${i}`, memberDni(i), 'monthly', '2027-02-01', 7000, `photo-${i}`];
  });
  for (const [id, dni, plan, deadline, paid, photo] of [
    ['qr', '00123451', 'monthly', '2027-02-01', 7000, 'qr-photo'],
    ['missing', '00123452', 'monthly', '2027-02-01', 7000, 'missing-photo'],
    ['debt', '00123453', 'monthly', '2027-01-18', 0, null],
    ['traveler', '00123454', 'traveler', '2027-02-01', 7000, null],
    ...extra
  ]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,photo,registration_consent_at)
      VALUES (?,?,'Synthetic Member','555','Contact','556',?,?)`).bind(id, dni, photo, start).run();
    await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
      list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
      VALUES (?,?,?,'2027-01-01','2027-02-15',?,7000,0,0,7000,?,'admin',?)`)
      .bind(`membership-${id}`, id, plan, deadline, paid, start).run();
    if (photo) {
      await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
        .bind(digest(tokens[id]), id, start + 30 * 86400000).run();
      await bucket.put(photo, new Uint8Array([137, 80, 78, 71]),
        { httpMetadata: { contentType: 'image/png' }, customMetadata: { memberId: id } });
    }
  }
  const request = (path, actor, time = start, body, method = 'POST') => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
    method, headers: { cookie: `session=${tokens[actor]}`, 'content-type': 'application/json', 'x-test-now': String(time) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { start, request, db, bucket, dni: memberDni };
}

test('confirmation rechecks photos, Lima deadlines and Traveler weeks', async t => {
  const { start, request, db, bucket } = await entryFixture(t);
  const attendanceCount = async id => (await db.prepare('SELECT count(*) AS n FROM attendance WHERE member_id = ?').bind(id).first()).n;
  const audit = async (from, to, time) => {
    const response = await request(`/entry/rejection-audit?from=${from}&to=${to}`, 'admin', time, undefined, 'GET');
    assert.equal(response.status, 200);
    return (await response.json()).rejections;
  };
  const qrCheck = async id => {
    let response = await request('/me/entry-qr', id, start);
    assert.equal(response.status, 201);
    const { token } = await response.json();
    response = await request('/entry/qr-scans', 'admin', start, { token });
    assert.equal(response.status, 200);
    const { checkId } = await response.json();
    response = await request(`/entry/checks/${checkId}/photo`, 'admin', start);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [137, 80, 78, 71]);
    return checkId;
  };
  const confirm = (checkId, time) => request(`/entry/checks/${checkId}/confirmation`, 'admin', time,
    { physicalIdentityConfirmed: true });
  assert.equal((await request('/opening-hours', 'admin', start, {
    weeklyHours: [], closedDates: ['2027-01-18', '2027-01-19']
  }, 'PUT')).status, 204);
  const advisory = async time => {
    const result = await request('/entry/opening-hours-advisory', 'admin', time, undefined, 'GET');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { warning: 'closed_date' });
  };
  await advisory(start);
  const qr = await qrCheck('qr');
  let response = await confirm(qr, start);
  assert.equal(response.status, 201);
  const qrAttendance = await response.json();
  assert.deepEqual(Object.keys(qrAttendance).sort(), ['attendanceId', 'localDate', 'method']);
  assert.equal(qrAttendance.method, 'qr');
  assert.equal(qrAttendance.localDate, '2027-01-18');
  assert.equal(await attendanceCount('qr'), 1);

  const missing = await qrCheck('missing');
  await bucket.put('missing-photo', new Uint8Array([0]),
    { httpMetadata: { contentType: 'application/octet-stream' }, customMetadata: { memberId: 'missing' } });
  response = await confirm(missing, start);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'use_original_dni' });
  assert.equal((await confirm(missing, start)).status, 404);
  assert.equal(await attendanceCount('missing'), 0);
  let entries = await audit('2027-01-18', '2027-01-18', start);
  assert.deepEqual(entries.filter(e => e.memberId === 'missing'), [{ memberId: 'missing', staffId: 'admin',
    method: 'qr', reason: 'photo_unavailable', occurredAt: new Date(start).toISOString() }]);

  const beforeMidnight = Date.parse('2027-01-19T04:59:59Z');
  const afterMidnight = Date.parse('2027-01-19T05:00:00Z');
  response = await request('/entry/dni-lookups', 'admin', beforeMidnight, { dni: '00123453' });
  assert.equal(response.status, 200);
  const debtCheck = await response.json();
  assert.equal(debtCheck.method, 'dni');
  assert.equal(await attendanceCount('debt'), 0);
  await advisory(afterMidnight);
  response = await confirm(debtCheck.checkId, afterMidnight);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'rejected' });
  assert.equal((await confirm(debtCheck.checkId, afterMidnight)).status, 404);
  assert.equal(await attendanceCount('debt'), 0);
  entries = await audit('2027-01-19', '2027-01-19', afterMidnight);
  assert.deepEqual(entries.filter(e => e.memberId === 'debt'), [{ memberId: 'debt', staffId: 'admin',
    method: 'dni', reason: 'overdue', occurredAt: new Date(afterMidnight).toISOString() }]);

  for (const day of [18, 19, 20, 25]) {
    const time = Date.parse(`2027-01-${day}T15:00:00Z`);
    response = await request('/entry/dni-lookups', 'admin', time, { dni: '00123454' });
    assert.equal(response.status, 200);
    const check = await response.json();
    response = await confirm(check.checkId, time);
    assert.equal(response.status, 201);
    const attendance = await response.json();
    assert.equal(attendance.method, 'dni');
    assert.equal(attendance.localDate, `2027-01-${day}`);
    assert.equal((await request('/entry/exits', 'reception', time, { dni: '00123454' })).status, 204);
    if (day === 20) {
      const fourth = Date.parse('2027-01-21T15:00:00Z');
      response = await request('/entry/dni-lookups', 'admin', fourth, { dni: '00123454' });
      assert.equal(response.status, 409);
      assert.deepEqual(await response.json(), { error: 'rejected' });
      assert.equal(await attendanceCount('traveler'), 3);
      entries = await audit('2027-01-21', '2027-01-21', fourth);
      assert.deepEqual(entries.filter(e => e.memberId === 'traveler'), [{ memberId: 'traveler', staffId: 'admin',
        method: 'dni', reason: 'traveler_limit', occurredAt: new Date(fourth).toISOString() }]);
    }
  }
  assert.equal(await attendanceCount('traveler'), 4);

  response = await request('/entry/dni-lookups', 'admin', start, { dni: '00123452' });
  assert.equal(response.status, 200);
  const beforeCancel = await response.json();
  response = await request('/memberships/membership-missing/cancellation', 'admin', start, { reason: 'Synthetic cancellation' });
  assert.equal(response.status, 200);
  const cancellation = await response.json();
  assert.equal(cancellation.membership.status, 'cancelled');
  response = await confirm(beforeCancel.checkId, start);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'rejected' });
  entries = await audit('2027-01-18', '2027-01-18', start);
  assert.deepEqual(entries.filter(e => e.memberId === 'missing' && e.method === 'dni'), [
    { memberId: 'missing', staffId: 'admin', method: 'dni', reason: 'ineligible', occurredAt: new Date(start).toISOString() }
  ]);

  const beforeExpiry = Date.parse('2027-02-15T04:59:59Z');
  const afterExpiry = Date.parse('2027-02-15T05:00:00Z');
  response = await request('/entry/dni-lookups', 'admin', beforeExpiry, { dni: '00123451' });
  assert.equal(response.status, 200);
  const expiring = await response.json();
  response = await confirm(expiring.checkId, afterExpiry);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'rejected' });
  entries = await audit('2027-02-15', '2027-02-15', afterExpiry);
  assert.deepEqual(entries, [{ memberId: 'qr', staffId: 'admin', method: 'dni', reason: 'ineligible',
    occurredAt: new Date(afterExpiry).toISOString() }]);
  assert.equal((await confirm(expiring.checkId, afterExpiry)).status, 404);

  assert.equal((await request('/entry/rejection-audit?from=2027-01-01&to=2027-01-31', 'admin', start, undefined, 'GET')).status, 200);
  response = await request('/entry/rejection-audit?from=2027-01-01&to=2027-02-01', 'admin', start, undefined, 'GET');
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'rejected' });
});

async function occupancyFixture(t, size) {
  const { start, request, dni } = await entryFixture(t, size);
  const count = async time => {
    const response = await request('/entry/occupancy', 'reception', time, undefined, 'GET');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  };
  const history = async (i, time = start) => {
    const response = await request('/me/attendance?month=2027-01', `member-${i}`, time, undefined, 'GET');
    assert.equal(response.status, 200);
    return response.json();
  };
  const lookup = async (i, actor = 'reception', time = start) => {
    const response = await request('/entry/dni-lookups', actor, time, { dni: dni(i) });
    assert.equal(response.status, 200);
    return (await response.json()).checkId;
  };
  const confirm = (check, actor = 'reception', time = start) =>
    request(`/entry/checks/${check}/confirmation`, actor, time, { physicalIdentityConfirmed: true });
  const admit = async (i, time = start) => {
    const response = await confirm(await lookup(i, 'reception', time), 'reception', time);
    assert.equal(response.status, 201);
    return response.json();
  };
  const issue = async (i, time = start) => {
    const response = await request('/me/entry-qr', `member-${i}`, time);
    assert.equal(response.status, 201);
    return (await response.json()).token;
  };
  const exit = (body, actor = 'reception', time = start) => request('/entry/exits', actor, time, body);
  const schedule = async (weeklyHours, closedDates, time = start) => {
    const response = await request('/opening-hours', 'admin', time, { weeklyHours, closedDates }, 'PUT');
    assert.equal(response.status, 204);
  };
  const advisory = async (time, warning) => {
    const response = await request('/entry/opening-hours-advisory', 'reception', time, undefined, 'GET');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { warning });
  };
  return { start, request, dni, count, history, lookup, confirm, admit, issue, exit, schedule, advisory };
}

test('occupancy gates concurrent confirmations and exits without changing attendance', async t => {
  const f = await occupancyFixture(t, 34);
  for (let i = 0; i < 29; i++) await f.admit(i);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });

  const checks = await Promise.all([f.lookup(29, 'admin'), f.lookup(30)]);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });
  const results = await Promise.all([f.confirm(checks[0], 'admin'), f.confirm(checks[1])]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const loser = results[0].status === 409 ? 29 : 30;
  assert.deepEqual(await results.find(r => r.status === 409).json(), { error: 'rejected' });
  assert.deepEqual(await f.count(), { occupied: 30, capacity: 30 });
  assert.deepEqual((await f.history(loser)).dates, []);

  const blocked = await Promise.all([f.lookup(31, 'admin'), f.lookup(32)]);
  for (const [index, actor] of ['admin', 'reception'].entries()) {
    const response = await f.confirm(blocked[index], actor);
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'rejected' });
  }
  assert.deepEqual((await f.history(31)).dates, []);
  assert.deepEqual((await f.history(32)).dates, []);
  assert.deepEqual(await f.count(), { occupied: 30, capacity: 30 });

  const audit = await f.request('/entry/rejection-audit?from=2027-01-18&to=2027-01-18', 'admin', f.start, undefined, 'GET');
  assert.equal(audit.status, 200);
  assert.deepEqual((await audit.json()).rejections.map(r => r.memberId).sort(),
    [`member-${loser}`, 'member-31', 'member-32'].sort());

  const before = await f.history(0);
  const token = await f.issue(0);
  for (const actor of [null, 'admin', 'trainer', 'gated', 'member-0']) {
    for (const [path, body, method] of [
      ['/entry/occupancy', undefined, 'GET'], ['/entry/exits', { dni: f.dni(0) }, 'POST'],
      ['/entry/exits', { token }, 'POST']
    ]) {
      const response = await f.request(path, actor, f.start, body, method);
      assert.equal(response.status, actor === null || actor === 'member-0' ? 401 : 403);
      const text = await response.text();
      assert.ok(!text.includes(f.dni(0)) && !text.includes(token) && !text.includes('Synthetic Member'));
    }
  }
  assert.deepEqual(await f.count(), { occupied: 30, capacity: 30 });
  assert.deepEqual(await f.history(0), before);

  const exits = await Promise.all([f.exit({ token }), f.exit({ token })]);
  assert.deepEqual(exits.map(r => r.status).sort(), [204, 409]);
  assert.deepEqual(await exits.find(r => r.status === 409).json(), { error: 'rejected' });
  assert.equal((await f.request('/entry/qr-scans', 'reception', f.start, { token })).status, 409);
  assert.deepEqual(await f.history(0), before);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });

  const duplicate = await f.exit({ dni: f.dni(0) });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'rejected' });
  const reentry = await f.request('/entry/dni-lookups', 'reception', f.start, { dni: f.dni(0) });
  assert.equal(reentry.status, 409);
  assert.deepEqual(await reentry.json(), { error: 'rejected' });
  await f.admit(loser);
  assert.deepEqual(await f.count(), { occupied: 30, capacity: 30 });
  assert.deepEqual(await f.history(0), before);

  const beforeDni = await f.history(1);
  const simultaneous = await Promise.all([f.exit({ dni: f.dni(1) }), f.exit({ dni: f.dni(1) })]);
  assert.deepEqual(simultaneous.map(r => r.status).sort(), [204, 409]);
  assert.deepEqual(await simultaneous.find(r => r.status === 409).json(), { error: 'rejected' });
  assert.deepEqual(await f.history(1), beforeDni);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });

  // A scan consumes the same token namespace used by exits.
  const scanToken = await f.issue(2);
  const scan = await f.request('/entry/qr-scans', 'reception', f.start, { token: scanToken });
  assert.equal(scan.status, 409); // Already attended today; nevertheless the scan consumes it.
  assert.deepEqual(await scan.json(), { error: 'rejected' });
  assert.equal((await f.exit({ token: scanToken })).status, 409);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });

  // A valid token is consumed even when its owner has no open visit.
  const absentToken = await f.issue(33);
  assert.equal((await f.exit({ token: absentToken })).status, 409);
  assert.equal((await f.request('/entry/qr-scans', 'reception', f.start, { token: absentToken })).status, 409);
  assert.deepEqual((await f.history(33)).dates, []);
  assert.deepEqual(await f.count(), { occupied: 29, capacity: 30 });
});

test('occupancy snapshots the final Lima close and retains manual-only visits', async t => {
  const f = await occupancyFixture(t, 5);
  const at = value => Date.parse(value);
  const noon = at('2027-01-18T17:00:00Z');
  const beforeClose = at('2027-01-19T02:59:59Z');
  const close = at('2027-01-19T03:00:00Z');
  const midnight = at('2027-01-19T05:00:00Z');
  const intervals = [
    { weekday: 1, opensAt: '06:00', closesAt: '12:00' },
    { weekday: 1, opensAt: '16:00', closesAt: '22:00' }
  ];
  await f.schedule(intervals, []);
  await f.advisory(f.start, null);
  await f.admit(0);
  await f.admit(1);
  const history0 = await f.history(0);
  assert.deepEqual(await f.count(noon), { occupied: 2, capacity: 30 });
  await f.schedule([{ weekday: 1, opensAt: '06:00', closesAt: '18:00' }], [], noon);
  assert.equal((await f.exit({ dni: f.dni(1) }, 'reception', noon)).status, 204);
  assert.equal((await f.exit({ dni: f.dni(1) }, 'reception', noon)).status, 409);
  assert.deepEqual(await f.count(beforeClose), { occupied: 1, capacity: 30 });
  assert.deepEqual(await f.count(close), { occupied: 0, capacity: 30 });
  assert.deepEqual(await f.history(0), history0);

  // Restore 22:00: admission at that exact instant remains advisory and manual-only.
  await f.schedule(intervals, [], close);
  await f.advisory(close, 'outside_opening_hours');
  await f.admit(2, close);
  assert.deepEqual(await f.count(midnight), { occupied: 1, capacity: 30 });
  const openCheck = await f.lookup(2, 'reception', midnight);
  const openDenied = await f.confirm(openCheck, 'reception', midnight);
  assert.equal(openDenied.status, 409);
  assert.deepEqual(await openDenied.json(), { error: 'rejected' });
  assert.deepEqual((await f.history(2, midnight)).dates, ['2027-01-18']);
  assert.deepEqual(await f.count(midnight), { occupied: 1, capacity: 30 });
  assert.equal((await f.exit({ dni: f.dni(2) }, 'reception', midnight)).status, 204);
  await f.admit(2, midnight);
  assert.deepEqual((await f.history(2, midnight)).dates, ['2027-01-18', '2027-01-19']);

  // Closed-date exception overrides a scheduled close; an omitted weekday has none.
  await f.schedule([
    { weekday: 2, opensAt: '06:00', closesAt: '22:00' }
  ], ['2027-01-19'], midnight);
  await f.advisory(midnight, 'closed_date');
  await f.admit(3, midnight);
  const wednesday = at('2027-01-20T15:00:00Z');
  assert.deepEqual(await f.count(wednesday), { occupied: 2, capacity: 30 });
  await f.advisory(wednesday, 'outside_opening_hours');
  await f.admit(4, wednesday);
  const thursday = at('2027-01-21T15:00:00Z');
  assert.deepEqual(await f.count(thursday), { occupied: 3, capacity: 30 });
  for (const i of [2, 3, 4]) {
    const before = await f.history(i, thursday);
    assert.equal((await f.exit({ dni: f.dni(i) }, 'reception', thursday)).status, 204);
    assert.deepEqual(await f.history(i, thursday), before);
  }
  assert.deepEqual(await f.count(thursday), { occupied: 0, capacity: 30 });
});

test('entry operations require an authenticated session', async t => {
  const bundle = await build({
    stdin: {
      contents: "import app from './apps/api/src/index.ts'; export default app;",
      resolveDir: process.cwd(), loader: 'ts'
    },
    bundle: true, format: 'esm', platform: 'browser', write: false
  });
  const worker = new Miniflare(convertV4MiniflareOptions({
    name: 'entry-auth-test', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0
  }));
  t.after(() => worker.dispose());
  for (const [method, path] of [
    ['POST', '/me/entry-qr'],
    ['POST', '/entry/qr-scans'],
    ['POST', '/entry/dni-lookups'],
    ['POST', '/entry/checks/example/photo'],
    ['POST', '/entry/checks/example/confirmation'],
    ['GET', '/entry/rejection-audit?from=2026-01-01&to=2026-01-01']
  ]) {
    await t.test(`${method} ${path}`, async () => {
      const response = await worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method });
      assert.equal(response.status, 401);
    });
  }
});
