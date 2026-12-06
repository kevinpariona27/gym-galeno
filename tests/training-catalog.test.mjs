import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from '@gym/db';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('local migrate remains idempotent with training tables', t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-training-migrate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = spawnSync(process.execPath, ['scripts/identity-operator.mjs', 'migrate', '--state-dir', dir], { encoding: 'utf8' });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, '{"migrated":true}\n', '']);
  }
});

test('catalog and templates enforce ownership, snapshots, validation and revisions', async t => {
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-training-test' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  const cred = await hashPassword('synthetic-password');
  for (const [id, role] of [['admin', 'Admin'], ['trainer', 'Trainer'], ['other', 'Trainer'], ['reception', 'Reception']]) {
    await db.prepare('INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .bind(id, id, '12345678', `${id}@example.test`, role, cred.salt, cred.hash, Date.now()).run();
  }
  const request = (path, { cookie, method = 'GET', body } = {}) => worker.dispatchFetch(`https://gym.test/api/v1${path}`,
    { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
  const cookies = {};
  for (const id of ['admin', 'trainer', 'other', 'reception']) {
    const res = await request('/sessions/staff', { method: 'POST', body: { email: `${id}@example.test`, password: 'synthetic-password' } });
    assert.equal(res.status, 204); cookies[id] = res.headers.get('set-cookie').split(';')[0];
  }
  const call = (id, path, method, body) => request(path, { cookie: cookies[id], method, body });
  assert.equal((await request('/exercises')).status, 401);
  assert.equal((await call('reception', '/exercises')).status, 403);
  const created = await call('trainer', '/exercises', 'POST', { name: 'Squat', measurementType: 'weight_repetitions' });
  assert.equal(created.status, 201); assert.equal(created.headers.get('cache-control'), 'no-store');
  const exercise = await created.json();
  const plan = { name: 'Plan', days: [{ day: 1, exerciseIds: [exercise.id] }, { day: 2, exerciseIds: [exercise.id] }] };
  const made = await call('trainer', '/training-templates', 'POST', plan);
  assert.equal(made.status, 201); const template = await made.json();
  assert.equal(template.creatorId, 'trainer'); assert.equal(template.days[1].exercises[0].name, 'Squat');
  assert.equal((await call('other', `/training-templates/${template.id}`, 'PUT', { ...plan, expectedRevision: 1 })).status, 403);
  assert.equal((await call('admin', `/exercises/${exercise.id}`, 'PUT', { name: 'New', measurementType: 'duration', expectedRevision: 1 })).status, 200);
  assert.equal((await call('admin', `/exercises/${exercise.id}`, 'PUT', { name: 'Stale', measurementType: 'duration', expectedRevision: 1 })).status, 409);
  const list = await (await call('other', '/training-templates')).json();
  assert.equal(list.templates[0].days[0].exercises[0].name, 'Squat');
  assert.equal((await call('admin', '/training-templates', 'POST', { ...plan, days: [{ day: 2, exerciseIds: [] }] })).status, 400);
  assert.equal((await call('admin', '/training-templates', 'POST', { ...plan, days: [{ day: 1, exerciseIds: ['missing'] }] })).status, 404);
  assert.equal((await call('admin', '/exercises', 'POST', { name: '  ', measurementType: 'duration' })).status, 400);
  const replaced = await call('admin', `/training-templates/${template.id}`, 'PUT', { ...plan, expectedRevision: 1 });
  assert.equal(replaced.status, 200); const updated = await replaced.json();
  assert.equal(updated.creatorId, 'trainer'); assert.equal(updated.revision, 2); assert.equal(updated.days[0].exercises[0].name, 'New');
  const before = await (await call('admin', '/training-templates')).json();
  for (const body of [
    { name: 'x'.repeat(121), days: plan.days },
    { name: 'valid', days: [] },
    { name: 'valid', days: Array.from({ length: 32 }, (_, i) => ({ day: i + 1, exerciseIds: [] })) },
    { name: 'valid', days: [{ day: 1, exerciseIds: Array(65).fill(exercise.id) }] },
    { ...plan, extra: true },
    { ...plan, days: [{ day: 1, exerciseIds: [''] }] }
  ]) assert.equal((await call('admin', '/training-templates', 'POST', body)).status, 400);
  assert.equal((await call('admin', `/training-templates/${template.id}`, 'PUT', { ...plan, expectedRevision: 1 })).status, 409);
  assert.equal((await call('admin', `/training-templates/${template.id}`, 'PUT', { ...plan, expectedRevision: 2, days: [{ day: 1, exerciseIds: ['missing'] }] })).status, 404);
  assert.deepEqual(await (await call('admin', '/training-templates')).json(), before);
  for (const measurementType of ['repetitions', 'duration']) {
    assert.equal((await call('admin', '/exercises', 'POST', { name: measurementType, measurementType })).status, 201);
  }
  assert.equal((await call('admin', '/exercises', 'POST', { name: 'valid', measurementType: 'bad' })).status, 400);
  assert.equal((await call('admin', '/exercises', 'POST', { name: 'valid', measurementType: 'duration', url: 'x' })).status, 400);
  assert.equal((await call('admin', '/exercises/missing', 'PUT', { name: 'valid', measurementType: 'duration', expectedRevision: 1 })).status, 404);
  assert.equal((await call('reception', '/training-templates')).status, 403);
  assert.equal((await call('admin', '/exercises')).status, 200);
});
