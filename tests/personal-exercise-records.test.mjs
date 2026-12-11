import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';
import { build } from 'esbuild';

test('members read all-time best saved weights and corrected results over HTTP', { timeout: 60_000 }, async t => {
  const now = Date.parse('2026-12-05T15:00:00Z');
  const bundle = await build({ stdin: { contents: `
    import { createStaffIdentityApp } from './apps/api/src/index.ts';
    export default createStaffIdentityApp({ now: () => ${now} });
  `, resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'personal-records', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-personal-records' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'personal-records');
  await migrateIdentity(db);

  const tokenHash = token => createHash('sha256').update(token.repeat(64)).digest('hex');
  for (const [id, dni, role, token] of [
    ['admin', '00000001', 'Admin', 'a'], ['trainer', '00000002', 'Trainer', 'b'], ['reception', '00000003', 'Reception', 'c']
  ]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
      VALUES (?,?,?,?,?,'salt','hash',0,?)`).bind(id, id, dni, `${id}@example.test`, role, now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(tokenHash(token), id, now + 1).run();
  }
  for (const [id, dni, token] of [['own', '00000004', '1'], ['other', '00000005', '2'], ['empty', '00000006', '3']]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
      VALUES (?,?,?,'1','Contact','1',?)`).bind(id, dni, id, now).run();
    await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
      .bind(tokenHash(token), id, now + 1).run();
    await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
      list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
      VALUES (?,?,'monthly','2026-01-01','2026-02-01','2026-02-01',7000,0,0,7000,7000,'admin',?)`).bind(id, id, now).run();
    await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES (?,?,'Synthetic','[]')").bind(id, id).run();
  }
  await db.prepare("INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES ('own','trainer')").run();
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(tokenHash('4'), 'own', now).run();

  const exercises = (name = 'Sentadilla') => [
    { exerciseId: 'squat', name, measurementType: 'weight_repetitions' },
    { exerciseId: 'squat-variant', name, measurementType: 'weight_repetitions' },
    { exerciseId: 'press', name: 'Press', measurementType: 'weight_repetitions' },
    { exerciseId: 'row', name: 'Remo', measurementType: 'weight_repetitions' },
    { exerciseId: 'run', name: 'Carrera', measurementType: 'duration' },
    { exerciseId: 'pullup', name: 'Dominadas', measurementType: 'repetitions' }
  ];
  const weight = (exerciseId, weightGrams) => ({ exerciseId, type: 'weight_repetitions', weightGrams, repetitions: 3 });
  const duration = { exerciseId: 'run', type: 'duration', durationSeconds: 30 };
  const workout = (id, memberId, localDate, instant, sets, name, status = 'completed') => db.prepare(`
    INSERT INTO workout_sessions
      (id,member_id,membership_id,routine_id,day,exercises_json,started_at,local_date,status,sets_json,notes)
    VALUES (?,?,?,?,1,?,?,?,?,?,'private note')`)
    .bind(id, memberId, memberId, memberId, JSON.stringify(exercises(name)), Date.parse(instant), localDate, status, JSON.stringify(sets));
  await db.batch([
    workout('z-older', 'own', '2026-01-31', '2026-02-01T04:50:00Z', [weight('squat', 60005), weight('press', 45000)], 'Nombre anterior'),
    workout('a-newer', 'own', '2026-02-01', '2026-02-01T05:01:00Z',
      [weight('squat', 45000), weight('squat', 60005), weight('squat-variant', 0), duration], 'Sentadilla'),
    workout('recent', 'own', '2026-12-05', '2026-12-05T14:00:00Z',
      [weight('press', 20000), { exerciseId: 'pullup', type: 'repetitions', repetitions: 5 }], undefined, 'running'),
    ...Array.from({ length: 99 }, (_, i) => workout('filler-' + i, 'own', '2026-12-05', '2026-12-05T13:00:00Z', [duration])),
    workout('page-two-best', 'own', '2026-12-05', '2026-12-05T12:00:00Z', [weight('row', 35000)]),
    workout('other-only', 'other', '2026-12-05', '2026-12-05T15:00:00Z', [weight('squat', 999000)]),
    workout('no-weights', 'empty', '2026-12-05', '2026-12-05T15:00:00Z', [duration])
  ]);

  const origin = (await worker.ready).origin;
  const request = (path, { token, method = 'GET', body } = {}) => fetch(`${origin}/api/v1${path}`, {
    method, headers: { ...(token && { cookie: `session=${token.repeat(64)}` }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  const route = '/me/workouts/records';
  const expectRecords = async (token, records) => {
    const response = await request(route, { token });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { records });
  };
  const record = (exerciseId, exerciseName, weightGrams, localDate) => ({ exerciseId, exerciseName, weightGrams, localDate });
  const press = record('press', 'Press', 45000, '2026-01-31');
  const row = record('row', 'Remo', 35000, '2026-12-05');
  const squat = record('squat', 'Sentadilla', 60005, '2026-02-01');
  const variant = record('squat-variant', 'Sentadilla', 0, '2026-02-01');
  const range = '/members/own/workouts?from=2026-11-05&to=2026-12-05';
  const history = await request(range, { token: '1' });
  assert.equal(history.status, 200);
  const page = await history.json();
  assert.equal(page.workouts.length, 100);
  assert.ok(page.nextCursor);
  assert.equal(page.workouts.some(w => w.sets.some(set => set.exerciseId === 'row')), false);
  const nextPage = await request(range + '&cursor=' + page.nextCursor, { token: '1' });
  assert.equal(nextPage.status, 200);
  assert.deepEqual((await nextPage.json()).workouts.map(w => w.id), ['page-two-best']);
  await expectRecords('1', [press, row, squat, variant]);
  await expectRecords('2', [record('squat', 'Sentadilla', 999000, '2026-12-05')]);
  await expectRecords('3', []);
  for (const [token, status] of [[undefined, 401], ['4', 401], ['a', 403], ['b', 403], ['c', 403]]) {
    const denied = await request(route, { token });
    assert.equal(denied.status, status);
    assert.equal(denied.headers.get('cache-control'), 'no-store');
    assert.equal('records' in await denied.json(), false);
  }
  assert.equal((await request(`${route}?from=2026-12-05&memberId=other`, { token: '1' })).status, 400);

  const correct = (id, token, sets) => request(`/workouts/${id}/history`, {
    token, method: 'PATCH', body: { expectedRevision: 1, sets }
  });
  assert.equal((await correct('a-newer', '2', [])).status, 404);
  await expectRecords('1', [press, row, squat, variant]);
  // Correcting the older workout last must not turn its edit date into the record date.
  assert.equal((await correct('z-older', 'b', [weight('squat', 60005), weight('press', 30000)])).status, 200);
  const loweredPress = record('press', 'Press', 30000, '2026-01-31');
  await expectRecords('1', [loweredPress, row, squat, variant]);
  assert.equal((await correct('a-newer', 'b', [weight('squat', 10000), duration])).status, 200);
  await expectRecords('1', [loweredPress, row, record('squat', 'Nombre anterior', 60005, '2026-01-31')]);
});
