import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';
import { hashPassword } from '@gym/db';
import { createHash } from 'node:crypto';

test('trainer assignment manages canonical assignment with revisions', async t => {
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-assignment-test' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  const cred = await hashPassword('synthetic-password');
  for (const [id, role] of [['admin', 'Admin'], ['reception', 'Reception'], ['trainer', 'Trainer'], ['other', 'Trainer']]) {
    await db.prepare('INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .bind(id, id, '12345678', `${id}@example.test`, role, cred.salt, cred.hash, Date.now()).run();
  }
  for (const [id, dni] of [['member', '12345678'], ['legacy', '87654321']]) {
    await db.prepare('INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at) VALUES (?,?,?,?,?,?,?)')
      .bind(id, dni, id, '1', 'contact', '1', Date.now()).run();
  }
  await db.prepare('INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES (?,?)').bind('legacy', 'trainer').run();
  const request = (path, cookie, method = 'GET', body) => worker.dispatchFetch(`https://gym.test/api/v1${path}`, {
    method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const cookies = {};
  for (const id of ['admin', 'reception', 'trainer', 'other']) {
    const res = await request('/sessions/staff', null, 'POST', { email: `${id}@example.test`, password: 'synthetic-password' });
    assert.equal(res.status, 204); cookies[id] = res.headers.get('set-cookie').split(';')[0];
  }
  const path = '/members/member/trainer-assignment';
  const call = (id, method = 'GET', body, target = path) => request(target, cookies[id], method, body);
  assert.equal((await request(path)).status, 401);
  assert.equal((await call('trainer')).status, 403);
  assert.equal((await call('trainer', 'PUT', { trainerId: 'trainer', expectedRevision: 0 })).status, 403);
  let response = await call('admin');
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { memberId: 'member', trainerId: null, revision: 0 });
  assert.deepEqual(await (await call('admin', 'GET', undefined, '/members/legacy/trainer-assignment')).json(),
    { memberId: 'legacy', trainerId: 'trainer', revision: 1 });
  assert.equal((await call('admin', 'GET', undefined, '/members/missing/trainer-assignment')).status, 404);
  assert.equal((await call('admin', 'PUT', { trainerId: 'trainer', expectedRevision: 0 },
    '/members/missing/trainer-assignment')).status, 404);
  const legacy = await call('admin', 'PUT', { trainerId: null, expectedRevision: 1 }, '/members/legacy/trainer-assignment');
  assert.equal(legacy.status, 200);
  assert.deepEqual(await legacy.json(), { memberId: 'legacy', trainerId: null, revision: 2 });
  for (const body of [{ trainerId: '', expectedRevision: 0 }, { trainerId: 'trainer', expectedRevision: -1 },
    { trainerId: 'trainer', expectedRevision: 9007199254740992 }, { trainerId: 'trainer' },
    { trainerId: null, expectedRevision: 0, extra: true }]) {
    assert.equal((await call('reception', 'PUT', body)).status, 400);
  }
  for (const trainerId of ['missing', 'admin']) {
    assert.equal((await call('reception', 'PUT', { trainerId, expectedRevision: 0 })).status, 404);
  }
  assert.deepEqual(await (await call('admin')).json(), { memberId: 'member', trainerId: null, revision: 0 });
  response = await call('reception', 'PUT', { trainerId: 'trainer', expectedRevision: 0 });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { memberId: 'member', trainerId: 'trainer', revision: 1 });
  assert.equal((await call('admin', 'PUT', { trainerId: null, expectedRevision: 0 })).status, 409);
  assert.deepEqual(await (await call('admin')).json(), { memberId: 'member', trainerId: 'trainer', revision: 1 });
  response = await call('reception', 'PUT', { trainerId: 'other', expectedRevision: 1 });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { memberId: 'member', trainerId: 'other', revision: 2 });
  response = await call('reception', 'PUT', { trainerId: null, expectedRevision: 2 });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { memberId: 'member', trainerId: null, revision: 3 });
  assert.deepEqual(await (await call('admin')).json(), { memberId: 'member', trainerId: null, revision: 3 });
  assert.equal(await db.prepare('SELECT staff_id FROM member_trainer_assignments WHERE member_id = ?').bind('member').first(), null);
  assert.equal((await call('admin', 'PUT', { trainerId: 'trainer', expectedRevision: 2 })).status, 409);
  const race = await Promise.all(['trainer', 'other'].map(trainerId => call('reception', 'PUT', { trainerId, expectedRevision: 3 })));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const winner = await race.find(r => r.status === 200).json();
  assert.equal(winner.revision, 4); assert.deepEqual(await (await call('admin')).json(), winner);
  const canonical = await db.prepare('SELECT staff_id FROM member_trainer_assignments WHERE member_id = ?').bind('member').first();
  assert.equal(canonical.staff_id, winner.trainerId);
});

test('routine snapshots enforce ownership, assignment, references and atomic replacement', async t => {
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-routine-snapshots' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  const cred = await hashPassword('synthetic-password');
  for (const [id, role] of [['admin', 'Admin'], ['reception', 'Reception'], ['trainer', 'Trainer'], ['other', 'Trainer']]) {
    await db.prepare('INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .bind(id, id, '12345678', `${id}@example.test`, role, cred.salt, cred.hash, Date.now()).run();
  }
  for (const [id, dni] of [['member', '12345678'], ['other-member', '87654321']]) {
    await db.prepare('INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at) VALUES (?,?,?,?,?,?,?)')
      .bind(id, dni, id, '1', 'contact', '1', Date.now()).run();
  }
  await db.prepare('INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES (?,?)').bind('member', 'trainer').run();
  await db.prepare(`INSERT INTO memberships (id, member_id, plan, start_date, end_date_exclusive,
    payment_deadline, list_price_centimos, fixed_discount_percent, applied_discount_percent, total_centimos,
    created_by, created_at) VALUES ('overdue-membership','member','monthly','2020-01-01','2099-01-01',
      '2020-01-02',7000,0,0,7000,'admin',?)`).bind(Date.now()).run();
  const token = 'a'.repeat(64);
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(createHash('sha256').update(token).digest('hex'), 'member', Date.now() + 60000).run();
  const cookies = { member: `session=${token}` };
  const request = (id, path, method = 'GET', body) => worker.dispatchFetch(`https://gym.test/api/v1${path}`, {
    method, headers: { ...(cookies[id] ? { cookie: cookies[id] } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  for (const id of ['admin', 'reception', 'trainer', 'other']) {
    const res = await request(null, '/sessions/staff', 'POST', { email: `${id}@example.test`, password: 'synthetic-password' });
    assert.equal(res.status, 204); cookies[id] = res.headers.get('set-cookie').split(';')[0];
  }
  const balance = await request('admin', '/members/member/balance');
  assert.equal(balance.status, 200);
  assert.equal((await balance.json()).overdueCentimos, 7000);
  const path = '/members/member/routine';
  const call = (id, method = 'GET', body, target = path) => request(id, target, method, body);
  const createExercise = async name => (await (await request('admin', '/exercises', 'POST', { name, measurementType: 'repetitions' })).json()).id;
  const exercise = await createExercise('Original'); const extra = await createExercise('Extra');
  const templateRes = await request('admin', '/training-templates', 'POST', { name: 'Template', days: [{ day: 1, exerciseIds: [exercise] }] });
  assert.equal(templateRes.status, 201); const template = await templateRes.json();
  assert.equal((await request('admin', `/exercises/${exercise}`, 'PUT', { name: 'Changed', measurementType: 'duration', expectedRevision: 1 })).status, 200);
  const input = { expectedActiveId: null, templateId: template.id, name: 'Plan', days: [{ day: 1, exerciseIds: [exercise, extra] }] };
  assert.equal((await call('admin')).status, 404);
  for (const id of ['reception', 'other', 'member']) assert.equal((await call(id, 'PUT', input)).status, 403);
  for (const id of ['reception', 'other']) assert.equal((await call(id)).status, 403);
  assert.equal((await call('member', 'GET', undefined, '/members/other-member/routine')).status, 403);
  const firstResponse = await call('trainer', 'PUT', input); assert.equal(firstResponse.status, 200);
  const first = await firstResponse.json();
  assert.deepEqual(first.days, [{ day: 1, exercises: [
    { exerciseId: exercise, name: 'Original', measurementType: 'repetitions' },
    { exerciseId: extra, name: 'Extra', measurementType: 'repetitions' }
  ] }]);
  assert.equal(first.status, 'active'); assert.equal(first.memberId, 'member'); assert.equal(first.templateId, template.id);
  assert.equal((await request('admin', `/training-templates/${template.id}`, 'PUT', {
    name: 'Updated template', expectedRevision: 1, days: [{ day: 1, exerciseIds: [extra] }]
  })).status, 200);
  assert.equal((await request('admin', `/exercises/${extra}`, 'PUT', {
    name: 'Updated extra', measurementType: 'duration', expectedRevision: 1
  })).status, 200);
  for (const id of ['admin', 'trainer', 'member']) {
    const res = await call(id); assert.equal(res.status, 200); assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), first);
  }
  for (const bad of [
    { ...input, expectedActiveId: first.id, extra: true },
    { ...input, expectedActiveId: first.id, days: [{ day: 2, exerciseIds: [] }] }
  ]) assert.equal((await call('admin', 'PUT', bad)).status, 400);
  assert.equal((await call('admin', 'PUT', input)).status, 409);
  for (const bad of [{ ...input, expectedActiveId: first.id, templateId: 'missing' },
    { ...input, expectedActiveId: first.id, days: [{ day: 1, exerciseIds: ['missing'] }] }]) {
    assert.equal((await call('admin', 'PUT', bad)).status, 404);
  }
  assert.deepEqual(await (await call('admin')).json(), first);
  const contenders = await Promise.all(['A', 'B'].map(name => call('admin', 'PUT', { ...input, name, expectedActiveId: first.id })));
  assert.deepEqual(contenders.map(r => r.status).sort(), [200, 409]);
  const winner = await contenders.find(r => r.status === 200).json();
  assert.notEqual(winner.id, first.id); assert.deepEqual(await (await call('member')).json(), winner);
  const archived = await db.prepare('SELECT * FROM member_training_routines WHERE id = ?').bind(first.id).first();
  assert.notEqual(archived.archived_at, null); assert.deepEqual(JSON.parse(archived.days_json), first.days);
  assert.equal((await request('reception', '/members/member/trainer-assignment', 'PUT', { trainerId: 'other', expectedRevision: 1 })).status, 200);
  assert.equal((await call('trainer')).status, 403);
  assert.equal((await call('trainer', 'PUT', { ...input, expectedActiveId: winner.id })).status, 403);
  assert.deepEqual(await (await call('other')).json(), winner);
});

test('training routine endpoints require authentication', async t => {
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-training-routines-test' } }));
  t.after(() => worker.dispose());
  await migrateIdentity(await worker.getD1Database('DB', 'local-identity'));
  for (const path of ['trainer-assignment', 'routine']) {
    for (const method of ['GET', 'PUT']) {
      const response = await worker.dispatchFetch(`https://gym.test/api/v1/members/example/${path}`, { method });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { code: 'unauthorized', message: 'Authentication required.' });
    }
  }
});
