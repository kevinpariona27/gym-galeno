import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('A104: members read only their own confirmed Lima dates and current streak, even while blocked', async t => {
  const march = '2028-03-01T05:00:00Z';
  const year = '2029-01-01T05:00:00Z';
  const bundle = await build({
    stdin: { contents: `
      import { createStaffIdentityApp } from './apps/api/src/index.ts';
      export default { fetch(request, env, ctx) {
        return createStaffIdentityApp({ now: () => Number(request.headers.get('x-test-now')) })
          .fetch(request, env, ctx);
      } };
    `, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, format: 'esm', platform: 'browser', write: false
  });
  const worker = new Miniflare(convertV4MiniflareOptions({
    name: 'member-attendance', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-member-attendance' }
  }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'member-attendance');
  await migrateIdentity(db);
  const createdAt = Date.parse('2028-01-01T00:00:00Z');
  const activeUntil = Date.parse('2029-02-01T00:00:00Z');
  const cookies = {};
  async function session(table, ownerColumn, id, seed, expires = activeUntil) {
    const token = seed.repeat(64);
    const hash = createHash('sha256').update(token).digest('hex');
    await db.prepare(`INSERT INTO ${table} (token_hash, ${ownerColumn}, expires_at) VALUES (?, ?, ?)`)
      .bind(hash, id, expires).run();
    cookies[id] = `session=${token}`;
  }
  for (const [id, dni, seed] of [['one', '00000001', '1'], ['two', '00000002', '2']]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
      VALUES (?,?,'Synthetic Member','555','Contact','556',?)`).bind(id, dni, createdAt).run();
    await session('member_sessions', 'member_id', id, seed);
  }
  const expiredToken = 'e'.repeat(64);
  await db.prepare('INSERT INTO member_sessions (token_hash, member_id, expires_at) VALUES (?, ?, ?)')
    .bind(createHash('sha256').update(expiredToken).digest('hex'), 'one', Date.parse(march)).run();
  for (const [role, dni, seed] of [['Admin', '00000003', '3'], ['Reception', '00000004', '4'], ['Trainer', '00000005', '5']]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,created_at)
      VALUES (?, 'Synthetic Staff', ?, ?, ?, 'salt', 'hash', ?)`)
      .bind(role, dni, `${role.toLowerCase()}@example.test`, role, createdAt).run();
    await session('staff_sessions', 'staff_id', role, seed);
  }
  // The first member has overdue debt at the time of the March and January reads.
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('blocked','one','annual','2028-02-01','2029-02-01','2028-02-29',67200,0,0,67200,0,'Admin',?)`)
    .bind(createdAt).run();
  const entries = [
    ['one', '2028-02-26'], ['one', '2028-02-28'], ['one', '2028-02-29'], ['one', '2028-03-01'],
    ['one', '2028-12-30'], ['one', '2028-12-31'], ['one', '2029-01-01'],
    ['two', '2028-02-27'], ['two', '2028-03-02']
  ];
  for (const [id, date] of entries) {
    const key = `${id}-${date}`;
    const time = Date.parse(`${date}T05:00:00Z`);
    await db.prepare(`INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at,consumed_at)
      VALUES (?,?,'Reception','dni',?,?)`).bind(key, id, time + 300000, time).run();
    await db.prepare(`INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at)
      VALUES (?,?,'Reception',?,'dni',?,?)`).bind(key, id, key, date, time).run();
  }
  await db.prepare(`INSERT INTO entry_rejections (id,member_id,staff_id,method,reason,created_at)
    VALUES ('rejected','one','Reception','dni','overdue',?)`).bind(Date.parse('2028-03-02T05:00:00Z')).run();

  const url = (await worker.ready).origin;
  const read = (cookie, time, query = '') => fetch(`${url}/api/v1/me/attendance${query}`, {
    headers: { ...(cookie ? { cookie } : {}), 'x-test-now': String(Date.parse(time)) }
  });
  async function expectCalendar(time, month, dates, currentStreak, query = '', cookie = cookies.one) {
    const response = await read(cookie, time, query);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { month, dates, currentStreak });
  }

  await expectCalendar('2028-03-01T04:59:59.999Z', '2028-02', ['2028-02-26', '2028-02-28', '2028-02-29'], 2);
  await expectCalendar(march, '2028-03', ['2028-03-01'], 3);
  await expectCalendar('2028-03-02T05:00:00Z', '2028-03', ['2028-03-01'], 3);
  await expectCalendar('2028-03-03T05:00:00Z', '2028-03', ['2028-03-01'], 0);
  await expectCalendar(march, '2028-01', [], 3, '?month=2028-01');
  await expectCalendar('2028-03-02T05:00:00Z', '2028-03', ['2028-03-02'], 1, '', cookies.two);
  await expectCalendar('2029-01-01T04:59:59.999Z', '2028-12', ['2028-12-30', '2028-12-31'], 2);
  await expectCalendar(year, '2029-01', ['2029-01-01'], 3);
  await expectCalendar(year, '2028-02', ['2028-02-26', '2028-02-28', '2028-02-29'], 3, '?month=2028-02');

  for (const query of ['?month=', '?month=2028-2', '?month=2028-13', '?month=0000-01', '?month=2028-02%0A',
    '?month=2028-02&month=2028-03', '?month=2028-03&memberId=two']) {
    const response = await read(cookies.one, march, query);
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).code, 'invalid_request');
  }
  for (const cookie of [undefined, `session=${expiredToken}`, `${cookies.one}; ${cookies.two}`]) {
    const response = await read(cookie, march);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'unauthorized');
  }
  for (const role of ['Admin', 'Reception', 'Trainer']) {
    const response = await read(cookies[role], march);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).code, 'forbidden');
  }
  await expectCalendar(march, '2028-03', ['2028-03-01'], 3);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM attendance').first()).n, entries.length);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM entry_rejections').first()).n, 1);
});
