import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createHash } from 'node:crypto';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('resumes the same workout after Lima midnight and natural membership expiry', async t => {
  const before = Date.parse('2026-12-06T04:59:00Z');
  const after = Date.parse('2026-12-06T05:01:00Z');
  const limaDate = time => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(time);
  assert.equal(limaDate(before), '2026-12-05');
  assert.equal(limaDate(after), '2026-12-06');
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    let time = ${before}; const app = createStaffIdentityApp({ now: () => time });
    export default { fetch(request, env, ctx) { if (new URL(request.url).pathname === '/__clock') {
      time = Number(request.headers.get('x-time')); return new Response(null, { status: 204 }); }
      return app.fetch(request, env, ctx); } };`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-midnight-workout' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  await db.prepare("INSERT INTO staff (id,name,dni,email,role,created_at) VALUES ('admin','admin','12345678','admin@example.test','Admin',?)").bind(before).run();
  await db.prepare("INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at) VALUES ('member','87654321','member','1','contact','1',?)").bind(before).run();
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(createHash('sha256').update('a'.repeat(64)).digest('hex'), 'member', after + 86400000).run();
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('membership','member','monthly','2026-11-06','2026-12-06','2026-12-06',7000,0,0,7000,7000,'admin',?)`).bind(before).run();
  const days = [{ day: 1, exercises: [{ exerciseId: 'squat', name: 'Squat', measurementType: 'weight_repetitions' }] }];
  await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES ('routine','member','Plan',?)").bind(JSON.stringify(days)).run();
  await db.prepare("INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at) VALUES ('check','member','admin','dni',?)").bind(before + 60000).run();
  await db.prepare("INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at) VALUES ('attendance','member','admin','check','dni','2026-12-05',?)").bind(before).run();
  const start = () => worker.dispatchFetch('https://gym.test/api/v1/me/workouts', {
    method: 'POST', headers: { cookie: `session=${'a'.repeat(64)}` } });
  let response = await start();
  assert.equal(response.status, 201);
  const initial = await response.json();
  assert.equal(initial.membershipId, 'membership');
  assert.equal(initial.localDate, '2026-12-05');
  assert.equal(initial.status, 'running');
  const clock = await worker.dispatchFetch('https://gym.test/__clock', { headers: { 'x-time': String(after) } });
  assert.equal(clock.status, 204);
  const membership = await db.prepare("SELECT start_date, end_date_exclusive, cancelled_at FROM memberships WHERE id = 'membership'").first();
  assert.equal(membership.end_date_exclusive, '2026-12-06');
  assert.equal(membership.cancelled_at, null);
  assert.ok(limaDate(after) >= membership.end_date_exclusive);
  const attendanceBefore = await db.prepare('SELECT * FROM attendance ORDER BY id').all();
  assert.equal(attendanceBefore.results.length, 1);
  assert.equal(attendanceBefore.results[0].local_date, '2026-12-05');
  response = await start();
  assert.equal(response.status, 200);
  const resumed = await response.json();
  assert.equal(resumed.id, initial.id);
  assert.equal(resumed.revision, initial.revision);
  assert.equal(resumed.status, 'running');
  const workouts = await db.prepare('SELECT id FROM workout_sessions').all();
  assert.deepEqual(workouts.results.map(row => row.id), [initial.id]);
  assert.deepEqual((await db.prepare('SELECT * FROM attendance ORDER BY id').all()).results, attendanceBefore.results);
});

test('running writes enforce revision, pinned types, lifecycle and progression', async t => {
  const now = Date.parse('2026-12-05T15:00:00Z');
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    let time = ${now}; const app = createStaffIdentityApp({ now: () => time });
    export default { fetch(request, env, ctx) { if (new URL(request.url).pathname === '/__clock') {
      time = Number(request.headers.get('x-time')); return new Response(null, { status: 204 }); }
      return app.fetch(request, env, ctx); } };`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-running-writes' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  await db.prepare("INSERT INTO staff (id,name,dni,email,role,created_at) VALUES ('admin','admin','12345678','admin@example.test','Admin',?)").bind(now).run();
  for (const id of ['member', 'other']) {
    await db.prepare('INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at) VALUES (?,?,?,?,?,?,?)')
      .bind(id, id === 'member' ? '12345678' : '87654321', id, '1', 'contact', '1', now).run();
    await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
      .bind(createHash('sha256').update(id === 'member' ? 'a'.repeat(64) : 'b'.repeat(64)).digest('hex'), id, now + 86400000).run();
  }
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('membership','member','monthly','2020-01-01','2099-01-01','2099-01-01',7000,0,0,7000,7000,'admin',?)`).bind(now).run();
  const days = [{ day: 1, exercises: [{ exerciseId: 'squat', name: 'Squat', measurementType: 'weight_repetitions' }] },
    { day: 2, exercises: [{ exerciseId: 'run', name: 'Run', measurementType: 'duration' }] }];
  await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES ('routine','member','Plan',?)").bind(JSON.stringify(days)).run();
  await db.prepare("INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at) VALUES ('check','member','admin','dni',?)").bind(now + 60000).run();
  await db.prepare("INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at) VALUES ('attendance','member','admin','check','dni','2026-12-05',?)").bind(now).run();
  const request = (path, method = 'POST', body, token = 'a') => worker.dispatchFetch(`https://gym.test/api/v1${path}`, {
    method, headers: { cookie: `session=${token.repeat(64)}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const setClock = time => worker.dispatchFetch('https://gym.test/__clock', { headers: { 'x-time': String(time) } });
  let response = await request('/me/workouts');
  assert.equal(response.status, 201);
  const initial = await response.json(), base = `/me/workouts/${initial.id}`, detail = `/workouts/${initial.id}`;
  const sets = [{ exerciseId: 'squat', type: 'weight_repetitions', weightGrams: 20000, repetitions: 12 },
    { exerciseId: 'squat', type: 'weight_repetitions', weightGrams: 25000, repetitions: 10 }];
  response = await request(`${base}/sets`, 'PUT', { expectedRevision: 1, sets });
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.revision, 2);
  assert.deepEqual(saved.sets, sets);
  for (const [body, status, token] of [
    [{ expectedRevision: 1, sets: [] }, 409, 'a'],
    [{ expectedRevision: 2, sets }, 404, 'b'],
    [{ expectedRevision: 2, sets: [{ exerciseId: 'squat', type: 'repetitions', repetitions: 1 }] }, 400, 'a'],
    [{ expectedRevision: 2, sets: [{ exerciseId: 'unknown', type: 'repetitions', repetitions: 1 }] }, 400, 'a']
  ]) {
    assert.equal((await request(`${base}/sets`, 'PUT', body, token)).status, status);
    assert.deepEqual(await (await request(detail, 'GET')).json(), saved);
  }
  let audit = await db.prepare('SELECT * FROM workout_changes WHERE workout_id = ? ORDER BY revision').bind(initial.id).all();
  assert.equal(audit.results.length, 1);
  assert.equal(audit.results[0].actor_id, 'member');
  assert.equal(audit.results[0].actor_role, 'Member');
  assert.deepEqual(JSON.parse(audit.results[0].before_json), { sets: [] });
  assert.deepEqual(JSON.parse(audit.results[0].after_json), { sets });
  await db.prepare("UPDATE memberships SET end_date_exclusive = '2026-12-05', paid_centimos = 0, payment_deadline = '2020-01-01' WHERE id = 'membership'").run();
  response = await request(`${base}/sets`, 'PUT', { expectedRevision: 2, sets });
  assert.equal(response.status, 200);
  const races = await Promise.all([request(`${base}/finish`, 'POST', { expectedRevision: 3 }),
    request(`${base}/finish`, 'POST', { expectedRevision: 3 })]);
  assert.deepEqual(races.map(r => r.status).sort(), [200, 409]);
  const finished = await races.find(r => r.status === 200).json();
  assert.equal(finished.status, 'completed');
  assert.equal(finished.revision, 4);
  assert.deepEqual(finished.sets, sets);
  audit = await db.prepare('SELECT * FROM workout_changes WHERE workout_id = ? ORDER BY revision').bind(initial.id).all();
  assert.equal(audit.results.length, 3);
  assert.deepEqual(JSON.parse(audit.results[2].before_json), { status: 'running' });
  assert.deepEqual(JSON.parse(audit.results[2].after_json), { status: 'completed' });
  await db.prepare("UPDATE memberships SET end_date_exclusive = '2099-01-01', paid_centimos = 7000 WHERE id = 'membership'").run();
  await db.prepare("UPDATE workout_sessions SET local_date = '2026-11-29' WHERE id = ?").bind(initial.id).run();
  const history = `/workouts/${initial.id}/history`, changes = `/workouts/${initial.id}/changes`;
  response = await request('/members/member/workouts?from=2026-11-05&to=2026-12-05', 'GET');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).workouts[0].id, initial.id);
  assert.equal((await request('/members/other/workouts?from=2026-11-05&to=2026-12-05', 'GET')).status, 404);
  assert.equal((await request('/members/member/workouts?from=2026-11-04&to=2026-12-05', 'GET')).status, 400);
  response = await request(history, 'PATCH', { expectedRevision: 4, notes: 'private' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).revision, 5);
  await db.prepare("UPDATE workout_sessions SET local_date = '2026-11-28' WHERE id = ?").bind(initial.id).run();
  assert.equal((await request(history, 'PATCH', { expectedRevision: 5, notes: 'denied' })).status, 409);
  await db.prepare("UPDATE workout_sessions SET local_date = '2026-11-29' WHERE id = ?").bind(initial.id).run();
  await db.prepare("UPDATE memberships SET paid_centimos = 0, payment_deadline = '2020-01-01' WHERE id = 'membership'").run();
  assert.equal((await request('/members/member/workouts?from=2026-11-29&to=2026-12-05', 'GET')).status, 200);
  assert.equal((await request(history, 'PATCH', { expectedRevision: 5, notes: 'denied' })).status, 409);
  assert.equal((await (await request(detail, 'GET')).json()).notes, 'private');
  assert.equal((await request(changes, 'GET')).status, 403);
  await db.prepare("UPDATE staff SET password_salt = 'salt', password_hash = 'hash', must_change_password = 0 WHERE id = 'admin'").run();
  for (const [id, role, token] of [['admin', 'Admin', '1'], ['trainer', 'Trainer', '2'], ['reception', 'Reception', '3']]) {
    if (id !== 'admin') await db.prepare(`INSERT INTO staff
      (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,'salt','hash',0,?)`)
      .bind(id, id, '12345678', `${id}@example.test`, role, now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(createHash('sha256').update(token.repeat(64)).digest('hex'), id, now + 86400000).run();
  }
  await db.prepare("INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES ('member','trainer')").run();
  await db.prepare("UPDATE workout_sessions SET local_date = '2020-01-01' WHERE id = ?").bind(initial.id).run();
  assert.equal((await request(history, 'PATCH', { expectedRevision: 5, localDate: '2026-12-05' }, '2')).status, 400);
  response = await request(history, 'PATCH', { expectedRevision: 5, notes: null }, '2');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).notes, null);
  response = await request(changes, 'GET', undefined, '1');
  assert.equal(response.status, 200);
  const attribution = await response.json();
  assert.deepEqual(attribution.changes[0].changedFields, ['notes']);
  assert.equal(attribution.changes[0].actorId, 'trainer');
  assert.equal(JSON.stringify(attribution).includes('private'), false);
  assert.deepEqual(Object.keys(attribution.changes[0]).sort(), ['actorId', 'actorRole', 'changedFields', 'occurredAt', 'revision']);
  assert.equal((await request(changes, 'GET', undefined, '2')).status, 403);
  assert.equal((await request(history, 'PATCH', { expectedRevision: 6, notes: 'x' }, '3')).status, 403);
  await db.prepare("DELETE FROM member_trainer_assignments WHERE member_id = 'member'").run();
  assert.equal((await request(history, 'PATCH', { expectedRevision: 6, notes: 'x' }, '2')).status, 404);
  assert.equal((await request('/members/member/workouts?from=2026-11-29&to=2026-12-05', 'GET', undefined, '2')).status, 404);
  assert.equal((await (await request(detail, 'GET')).json()).revision, 6);
  response = await request(changes, 'GET', undefined, '1');
  assert.equal((await response.json()).changes.length, 5);
  response = await request(history, 'PATCH', { expectedRevision: 6, notes: null }, '1');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).revision, 7);
  response = await request(changes, 'GET', undefined, '1');
  assert.equal((await response.json()).changes.length, 6);
  for (let i = 0; i < 101; i++) {
    await db.prepare(`INSERT INTO workout_sessions
      (id,member_id,membership_id,routine_id,day,exercises_json,started_at,local_date,status)
      SELECT ?,member_id,membership_id,routine_id,day,exercises_json,started_at,local_date,'timed_out'
      FROM workout_sessions WHERE id = ?`).bind(`page-${String(i).padStart(3, '0')}`, initial.id).run();
  }
  await db.prepare("UPDATE workout_sessions SET local_date = '2026-11-29' WHERE member_id = 'member'").run();
  const range = '/members/member/workouts?from=2026-11-29&to=2026-12-05';
  const firstPage = await (await request(range, 'GET')).json();
  assert.equal(firstPage.workouts.length, 100);
  assert.ok(firstPage.nextCursor);
  const secondPage = await (await request(`${range}&cursor=${firstPage.nextCursor}`, 'GET')).json();
  assert.equal(secondPage.workouts.length, 2);
  assert.equal(secondPage.nextCursor, null);
  assert.equal(new Set([...firstPage.workouts, ...secondPage.workouts].map(x => x.id)).size, 102);
  assert.equal((await request(`/members/other/workouts?from=2026-11-29&to=2026-12-05&cursor=${firstPage.nextCursor}`, 'GET')).status, 400);
  assert.equal((await request(`${range}&cursor=invalid`, 'GET')).status, 400);
  await db.prepare("UPDATE memberships SET paid_centimos = 7000 WHERE id = 'membership'").run();
  response = await request('/me/workouts');
  assert.equal(response.status, 201);
  const next = await response.json();
  assert.equal(next.day, 2);
  await setClock(now + 14400000);
  assert.equal((await request(`/me/workouts/${next.id}/finish`, 'POST', { expectedRevision: 1 })).status, 409);
  assert.equal((await request(`/me/workouts/${next.id}/sets`, 'PUT', { expectedRevision: 1, sets: [] })).status, 409);
  let timed = await (await request(`/workouts/${next.id}`, 'GET')).json();
  assert.equal(timed.revision, 1);
  assert.deepEqual(timed.sets, []);
  await setClock(now + 1);
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('alternate','member','monthly','2020-01-01','2099-01-01','2099-01-01',7000,0,0,7000,7000,'admin',?)`).bind(now).run();
  await db.prepare("UPDATE memberships SET cancelled_at = ?, cancelled_by = 'admin', cancellation_reason = 'test' WHERE id = 'membership'").bind(now).run();
  assert.equal((await request(`/me/workouts/${next.id}/finish`, 'POST', { expectedRevision: 1 })).status, 409);
  assert.equal((await request(`/me/workouts/${next.id}/sets`, 'PUT', { expectedRevision: 1, sets: [] })).status, 409);
  timed = await (await request(`/workouts/${next.id}`, 'GET')).json();
  assert.equal(timed.status, 'cancelled');
  assert.equal(timed.revision, 1);
  assert.deepEqual(timed.sets, []);
  audit = await db.prepare('SELECT * FROM workout_changes WHERE workout_id = ?').bind(next.id).all();
  assert.equal(audit.results.length, 0);
});

test('attendance gates start; concurrent starts resume the pinned session', async t => {
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-workouts' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  const now = Date.now();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  await db.prepare("INSERT INTO staff (id,name,dni,email,role,created_at) VALUES ('admin','admin','12345678','admin@example.test','Admin',?)").bind(now).run();
  await db.prepare("INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at) VALUES ('member','12345678','member','1','contact','1',?)").bind(now).run();
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('membership','member','monthly','2020-01-01','2099-01-01','2099-01-01',7000,0,0,7000,7000,'admin',?)`).bind(now).run();
  const days = [{ day: 1, exercises: [{ exerciseId: 'exercise', name: 'Squat', measurementType: 'repetitions' }] }];
  await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES ('routine','member','Plan',?)").bind(JSON.stringify(days)).run();
  const token = 'a'.repeat(64);
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(createHash('sha256').update(token).digest('hex'), 'member', now + 600000).run();
  const request = (path, method = 'POST', body) => worker.dispatchFetch(`https://gym.test/api/v1${path}`, {
    method, headers: { cookie: `session=${token}` }, ...(body === undefined ? {} : { body })
  });
  const denied = await request('/me/workouts');
  assert.equal(denied.status, 409);
  assert.equal(denied.headers.get('cache-control'), 'no-store');
  await db.prepare("INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at) VALUES ('check','member','admin','dni',?)").bind(now + 60000).run();
  await db.prepare("INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at) VALUES ('attendance','member','admin','check','dni',?,?)").bind(today, now).run();
  assert.equal((await request('/me/workouts', 'POST', '{}')).status, 400);
  const results = await Promise.all([request('/me/workouts'), request('/me/workouts')]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 201]);
  const workouts = await Promise.all(results.map(r => r.json()));
  assert.deepEqual(workouts[0], workouts[1]);
  assert.equal(workouts[0].routineId, 'routine');
  assert.equal(workouts[0].membershipId, 'membership');
  assert.equal(workouts[0].localDate, today);
  assert.equal(workouts[0].day, 1);
  assert.deepEqual(workouts[0].exercises, days[0].exercises);
  const workout = workouts[0], detail = `/workouts/${workout.id}`;
  assert.deepEqual(await (await request(detail, 'GET')).json(), workout);
  await db.prepare("UPDATE memberships SET paid_centimos = 0, payment_deadline = '2020-01-01' WHERE id = 'membership'").run();
  await db.prepare("UPDATE member_training_routines SET archived_at = ? WHERE id = 'routine'").bind(now).run();
  assert.deepEqual(await (await request('/me/workouts')).json(), workout);
  await db.prepare("UPDATE workout_sessions SET started_at = ? WHERE id = ?").bind(Date.now() - 14400000, workout.id).run();
  const timedOut = await (await request(detail, 'GET')).json();
  assert.equal(timedOut.status, 'timed_out');
  assert.equal((await request('/me/workouts')).status, 409);
  assert.equal((await (await request(detail, 'GET')).json()).status, 'timed_out');
  await db.prepare("UPDATE workout_sessions SET started_at = ? WHERE id = ?").bind(now, workout.id).run();
  await db.prepare("UPDATE memberships SET cancelled_at = ?, cancelled_by = 'admin', cancellation_reason = 'test' WHERE id = 'membership'").bind(now).run();
  assert.equal((await (await request(detail, 'GET')).json()).status, 'cancelled');
  assert.equal((await request('/me/workouts')).status, 409);
  const noAuth = await worker.dispatchFetch(`https://gym.test/api/v1${detail}`);
  assert.equal(noAuth.status, 401);
  for (const [id, role] of [['trainer', 'Trainer'], ['reception', 'Reception'], ['other', 'Trainer']]) {
    await db.prepare('INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(id, id, '12345678', `${id}@example.test`, role, 'salt', 'hash', 0, now).run();
  }
  await db.prepare("UPDATE staff SET password_salt = 'salt', password_hash = 'hash', must_change_password = 0 WHERE id = 'admin'").run();
  await db.prepare("INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES ('member','trainer')").run();
  for (const [i, role, expected] of [[1, 'admin', 200], [2, 'trainer', 200], [3, 'reception', 403], [4, 'other', 404]]) {
    const staffToken = String(i).repeat(64);
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(createHash('sha256').update(staffToken).digest('hex'), role, now + 600000).run();
    const response = await worker.dispatchFetch(`https://gym.test/api/v1${detail}`, { headers: { cookie: `session=${staffToken}` } });
    assert.equal(response.status, expected, role);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (expected === 200) assert.equal((await response.json()).status, 'cancelled');
  }
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('next','member','monthly','2020-01-01','2099-01-01','2099-01-01',7000,0,0,7000,7000,'admin',?)`).bind(now).run();
  const twoDays = [...days, { day: 2, exercises: [{ exerciseId: 'second', name: 'Run', measurementType: 'duration' }] }];
  await db.prepare("UPDATE member_training_routines SET archived_at = NULL, days_json = ? WHERE id = 'routine'").bind(JSON.stringify(twoDays)).run();
  await db.prepare("UPDATE workout_sessions SET status = 'completed', completed_at = ? WHERE id = ?").bind(now, workout.id).run();
  assert.equal((await (await request(detail, 'GET')).json()).status, 'completed');
  let response = await request('/me/workouts');
  assert.equal(response.status, 201);
  const second = await response.json();
  assert.equal(second.day, 2);
  assert.deepEqual(second.exercises, twoDays[1].exercises);
  await db.prepare("UPDATE workout_sessions SET status = 'completed', completed_at = ? WHERE id = ?").bind(now + 1, second.id).run();
  response = await request('/me/workouts');
  assert.equal(response.status, 201);
  assert.equal((await response.json()).day, 1);
});
