import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const admin = { name: 'Synthetic Admin', dni: '00123456', email: 'synthetic@example.test', password: 'synthetic-password-12345' };
function cli(dir, command, input = '') {
  return spawnSync(process.execPath, ['scripts/identity-operator.mjs', command, '--state-dir', dir], { input, encoding: 'utf8' });
}
function bootstrapAdmin(dir) {
  const result = cli(dir, 'bootstrap', JSON.stringify(admin));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(!result.stdout.includes(admin.password));
  const value = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(value), ['created', 'staffId']);
  assert.equal(value.created, true);
  assert.match(value.staffId, /^[0-9a-f-]{36}$/);
  assert.equal(result.stdout, JSON.stringify(value) + '\n');
  return value.staffId;
}

test('real workerd issues a staff session and applies uniform login lockout', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-http-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migration = cli(dir, 'migrate');
  assert.deepEqual([migration.status, migration.stdout, migration.stderr], [0, '{"migrated":true}\n', '']);
  bootstrapAdmin(dir);
  const bundled = await build({ stdin: { contents: "import * as app from './apps/api/src/index.ts'; export default app.default || { fetch() { return new Response(null, {status:404}) } };", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const response = await worker.dispatchFetch('http://127.0.0.1/api/v1/sessions/staff', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: admin.email, password: admin.password }) });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.match(response.headers.get('set-cookie') || '', /^session=[^;]+;.*Secure;.*HttpOnly;.*SameSite=/i);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const login = (email, password) => worker.dispatchFetch('http://127.0.0.1/api/v1/sessions/staff', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  for (let i = 0; i < 6; i++) {
    const known = await login(admin.email, 'incorrect synthetic password');
    assert.equal(known.status, i === 5 ? 429 : 401);
    // Drain each Miniflare response before dispatching the next request.
    const knownBody = await known.text();
    const unknown = await login('unknown@example.test', 'incorrect synthetic password');
    assert.equal(unknown.status, known.status);
    assert.equal(await unknown.text(), knownBody);
    assert.equal(known.headers.get('cache-control'), 'no-store');
  }
});

// Local workerd has no PBKDF2 iteration cap, but deployed Workers reject more than 100,000.
test('staff login works under the deployed PBKDF2 cap and never reports a runtime failure as bad credentials', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-pbkdf2-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(cli(dir, 'migrate').status, 0);
  bootstrapAdmin(dir);
  const start = async cap => {
    const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false, banner: { js: `
      const nativeDeriveBits = SubtleCrypto.prototype.deriveBits;
      SubtleCrypto.prototype.deriveBits = function (algorithm, ...rest) {
        if (algorithm.iterations > ${cap}) throw new DOMException('Pbkdf2 failed: iteration count not supported', 'NotSupportedError');
        return nativeDeriveBits.call(this, algorithm, ...rest);
      };` } });
    return new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  };
  const login = async () => {
    const response = await worker.dispatchFetch('http://127.0.0.1/api/v1/sessions/staff', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: admin.email, password: admin.password }) });
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.text() };
  };
  worker = await start(0);
  for (let i = 0; i < 6; i++) {
    const failed = await login();
    assert.equal(failed.status, 500);
    assert.equal(failed.cookie, null);
    assert.deepEqual(JSON.parse(failed.body), { code: 'internal_error', message: 'Request failed.' });
  }
  await worker.dispose();
  worker = await start(100000);
  const granted = await login();
  assert.equal(granted.status, 204, 'runtime failures must not count toward lockout');
  assert.match(granted.cookie ?? '', /^session=[0-9a-f]{64};/);
});

test('authenticated password change enforces gate, CSRF and atomic session revocation', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-password-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migration = cli(dir, 'migrate');
  assert.deepEqual([migration.status, migration.stdout, migration.stderr], [0, '{"migrated":true}\n', '']);
  bootstrapAdmin(dir);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const start = () => new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  worker = start();
  const request = (path, body, cookie, extra = {}, method = 'PATCH') => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra }, body: JSON.stringify(body) });
  const login = password => request('/sessions/staff', { email: admin.email, password }, null, {}, 'POST');
  const initial = await login(admin.password);
  assert.equal(initial.status, 204);
  const cookie = initial.headers.get('set-cookie').split(';')[0];
  const nextPassword = 'synthetic-next-password-12345';
  const input = { currentPassword: admin.password, newPassword: nextPassword };
  let response = await request('/me/password', input);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { code: 'unauthorized', message: 'Authentication required.' });
  response = await request('/me/password', input, 'session=' + 'a'.repeat(64));
  assert.equal(response.status, 401);
  response = await request('/me/password', input, 'session=bad');
  assert.equal(response.status, 401);
  response = await request('/me/password', input, `${cookie}; ${cookie}`);
  assert.equal(response.status, 401);
  response = await request('/staff', {}, cookie, { 'x-role': 'Admin' }, 'POST');
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { code: 'password_change_required', message: 'Password change required.' });
  response = await request('/staff/id/assisted-recovery', {}, cookie, {}, 'POST');
  assert.equal(response.status, 403);
  response = await request('/me/password', input, cookie, { origin: 'https://evil.example' });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { code: 'cross_origin', message: 'Cross-origin request denied.' });
  for (const bad of [{ currentPassword: admin.password, newPassword: 'short' }, { ...input, role: 'Admin' }, { currentPassword: '', newPassword: nextPassword }]) {
    response = await request('/me/password', bad, cookie);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { code: 'invalid_request', message: 'Invalid request.' });
  }
  response = await request('/me/password', { ...input, currentPassword: 'incorrect-password' }, cookie);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { code: 'invalid_credentials', message: 'Invalid credentials.' });
  await worker.dispose(); worker = null;
  let state = cli(dir, 'status');
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":1,"admins":1,"audits":1}\n', '']);
  worker = start();
  response = await request('/me/password', input, cookie, { origin: 'http://127.0.0.1' });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('set-cookie') || '', /^session=;.*Max-Age=0;.*Secure;.*HttpOnly;.*SameSite=Strict/i);
  response = await request('/me/password', input, cookie);
  assert.equal(response.status, 401);
  assert.equal((await login(admin.password)).status, 401);
  const relogin = await login(nextPassword);
  assert.equal(relogin.status, 204);
  const newCookie = relogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/staff', {}, newCookie, {}, 'POST')).status, 400);
  const anotherLogin = await login(nextPassword);
  assert.equal(anotherLogin.status, 204);
  const anotherCookie = anotherLogin.headers.get('set-cookie').split(';')[0];
  const candidates = ['synthetic-racing-password-one', 'synthetic-racing-password-two'];
  const race = await Promise.all([request('/me/password', { currentPassword: nextPassword, newPassword: candidates[0] }, newCookie), request('/me/password', { currentPassword: nextPassword, newPassword: candidates[1] }, anotherCookie)]);
  assert.equal(race.filter(result => result.status === 204).length, 1);
  assert.ok([401, 409].includes(race.find(result => result.status !== 204).status));
  assert.equal((await login(candidates[race.findIndex(result => result.status === 204)])).status, 204);
  assert.equal((await login(candidates[race.findIndex(result => result.status !== 204)])).status, 401);
  await worker.dispose(); worker = null;
  state = cli(dir, 'status');
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":1,"admins":1,"audits":3}\n', '']);
});

test('Admin creates staff once per normalized email with atomic audit', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-staff-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migration = cli(dir, 'migrate');
  assert.deepEqual([migration.status, migration.stdout, migration.stderr], [0, '{"migrated":true}\n', '']);
  bootstrapAdmin(dir);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const start = () => new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  worker = start();
  const call = (path, body, cookie, headers = {}, method = 'POST') => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body) });
  const staff = { name: 'Synthetic Reception', dni: '00123456', email: 'Reception@example.test', role: 'Reception' };
  const initial = await call('/sessions/staff', { email: admin.email, password: admin.password });
  assert.equal(initial.status, 204);
  const temporary = initial.headers.get('set-cookie').split(';')[0];
  const gated = await call('/staff', staff, temporary, { 'x-role': 'Admin' });
  assert.equal(gated.status, 403);
  assert.deepEqual(await gated.json(), { code: 'password_change_required', message: 'Password change required.' });
  const changedPassword = 'synthetic-admin-password-new';
  assert.equal((await call('/me/password', { currentPassword: admin.password, newPassword: changedPassword }, temporary, {}, 'PATCH')).status, 204);
  const relogin = await call('/sessions/staff', { email: admin.email, password: changedPassword });
  assert.equal(relogin.status, 204);
  const cookie = relogin.headers.get('set-cookie').split(';')[0];
  let response = await call('/staff', staff, cookie, { 'x-role': 'Trainer' });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const created = await response.json();
  assert.deepEqual(Object.keys(created), ['staffId']);
  assert.match(created.staffId, /^[0-9a-f-]{36}$/);
  const noPassword = await call('/sessions/staff', { email: staff.email, password: 'synthetic-secret-123' });
  assert.equal(noPassword.status, 401);
  assert.deepEqual(await noPassword.json(), { code: 'invalid_credentials', message: 'Invalid credentials.' });
  response = await call('/staff', staff);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { code: 'unauthorized', message: 'Authentication required.' });
  response = await call('/staff', staff, temporary, { 'x-role': 'Admin' });
  assert.equal(response.status, 401);
  for (const invalid of [{ ...staff, dni: '1234567' }, { ...staff, dni: '1234567x' }, { ...staff, dni: undefined }, { ...staff, email: 'invalid' }, { ...staff, role: 'Member' }, { ...staff, password: 'synthetic-secret-123' }, { ...staff, id: 'forged' }, { ...staff, name: '   ' }]) {
    response = await call('/staff', invalid, cookie);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { code: 'invalid_request', message: 'Invalid request.' });
  }
  response = await call('/staff', staff, cookie, { origin: 'https://evil.example' });
  assert.equal(response.status, 403);
  response = await call('/staff', { ...staff, email: 'reception@EXAMPLE.test' }, cookie);
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { code: 'duplicate_email', message: 'Staff email already exists.' });
  const raceStaff = { ...staff, name: 'Synthetic Trainer', email: 'trainer@example.test', role: 'Trainer' };
  const race = await Promise.all([call('/staff', raceStaff, cookie), call('/staff', { ...raceStaff, email: 'TRAINER@example.test' }, cookie)]);
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
  const rejected = race.find(r => r.status === 409);
  assert.deepEqual(await rejected.json(), { code: 'duplicate_email', message: 'Staff email already exists.' });
  const concurrentCreate = { ...staff, email: 'another@example.test' };
  const [createdDuringChange, passwordChange] = await Promise.all([
    call('/staff', concurrentCreate, cookie),
    call('/me/password', { currentPassword: changedPassword, newPassword: 'synthetic-final-password-123' }, cookie, {}, 'PATCH')
  ]);
  assert.equal(passwordChange.status, 204);
  assert.ok([201, 401, 409].includes(createdDuringChange.status));
  const madeBeforeRevoke = createdDuringChange.status === 201 ? 1 : 0;
  await worker.dispose(); worker = null;
  const state = cli(dir, 'status');
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, JSON.stringify({ migrated: true, staff: 3 + madeBeforeRevoke, admins: 1, audits: 5 + madeBeforeRevoke }) + '\n', '']);
});

test('assisted recovery issues and consumes a target-bound token', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-recovery-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(cli(dir, 'migrate').status, 0);
  const rootId = bootstrapAdmin(dir);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const call = (path, body, cookie, method = 'POST', extra = {}) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra }, body: JSON.stringify(body) });
  const first = await call('/sessions/staff', { email: admin.email, password: admin.password });
  const temporary = first.headers.get('set-cookie').split(';')[0];
  const adminPassword = 'synthetic-admin-new-password';
  assert.equal((await call('/me/password', { currentPassword: admin.password, newPassword: adminPassword }, temporary, 'PATCH')).status, 204);
  const login = await call('/sessions/staff', { email: admin.email, password: adminPassword });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const sole = await call(`/staff/${rootId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: admin.dni }, cookie);
  assert.equal(sole.status, 403);
  assert.deepEqual(await sole.json(), { code: 'operator_required', message: 'Operator recovery required.' });
  const extraAdmin = { name: 'Synthetic Second Admin', dni: '00001235', email: 'admin2@example.test', role: 'Admin' };
  const extraCreated = await call('/staff', extraAdmin, cookie);
  assert.equal(extraCreated.status, 201);
  const extraId = (await extraCreated.json()).staffId;
  const extraIssued = await call(`/staff/${extraId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: extraAdmin.dni }, cookie);
  assert.equal(extraIssued.status, 200);
  assert.equal((await call('/recovery/completions', { token: (await extraIssued.json()).token, newPassword: 'synthetic-second-admin-password' })).status, 204);
  const reception = { name: 'Synthetic Reception', dni: '00001236', email: 'reception@example.test', role: 'Reception' };
  const receptionCreated = await call('/staff', reception, cookie);
  assert.equal(receptionCreated.status, 201);
  const receptionId = (await receptionCreated.json()).staffId;
  const receptionIssued = await call(`/staff/${receptionId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: reception.dni }, cookie);
  assert.equal(receptionIssued.status, 200);
  assert.equal((await call('/recovery/completions', { token: (await receptionIssued.json()).token, newPassword: 'synthetic-reception-password' })).status, 204);
  const receptionLogin = await call('/sessions/staff', { email: reception.email, password: 'synthetic-reception-password' });
  assert.equal(receptionLogin.status, 204);
  const receptionCookie = receptionLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/staff', reception, receptionCookie, 'POST', { 'x-role': 'Admin' })).status, 403);
  assert.equal((await call(`/staff/${receptionId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: reception.dni }, receptionCookie, 'POST', { 'x-role': 'Admin' })).status, 403);
  assert.equal((await call('/me/password', { currentPassword: 'synthetic-reception-password', newPassword: 'synthetic-reception-password-new' }, receptionCookie, 'PATCH')).status, 204);
  const staff = { name: 'Synthetic Trainer', dni: '00001234', email: 'trainer@example.test', role: 'Trainer' };
  const create = await call('/staff', staff, cookie);
  assert.equal(create.status, 201);
  const { staffId } = await create.json();
  const path = `/staff/${staffId}/assisted-recovery`;
  for (const [body, status] of [[{ originalDocumentChecked: true, observedDni: '11111111' }, 403], [{ originalDocumentChecked: false, observedDni: staff.dni }, 400], [{ originalDocumentChecked: true }, 400], [{ originalDocumentChecked: true, observedDni: staff.dni, extra: true }, 400]]) assert.equal((await call(path, body, cookie)).status, status);
  const issued = await call(path, { originalDocumentChecked: true, observedDni: staff.dni }, cookie);
  assert.equal(issued.status, 200);
  assert.equal(issued.headers.get('cache-control'), 'no-store');
  const credential = await issued.json();
  assert.deepEqual(Object.keys(credential).sort(), ['expiresAt', 'staffId', 'token']);
  assert.equal(credential.staffId, staffId);
  assert.match(credential.token, /^[0-9a-f]{32}\.[0-9a-f]{64}$/);
  assert.equal((await call('/recovery/completions', { token: credential.token, newPassword: 'short' })).status, 400);
  const payload = { token: credential.token, newPassword: 'synthetic-trainer-password' };
  const completions = await Promise.all([call('/recovery/completions', payload), call('/recovery/completions', payload)]);
  assert.deepEqual(completions.map(r => r.status).sort(), [204, 401]);
  assert.equal(await completions.find(r => r.status === 204).text(), '');
  assert.equal((await call('/recovery/completions', payload)).status, 401);
  const trainer = await call('/sessions/staff', { email: staff.email, password: 'synthetic-trainer-password' });
  assert.equal(trainer.status, 204);
  const trainerCookie = trainer.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/staff', staff, trainerCookie, 'POST', { 'x-role': 'Admin' })).status, 403);
  assert.equal((await call(path, { originalDocumentChecked: true, observedDni: staff.dni }, trainerCookie, 'POST', { 'x-role': 'Admin' })).status, 403);
  const reissued = await call(path, { originalDocumentChecked: true, observedDni: staff.dni }, cookie);
  assert.equal(reissued.status, 200);
  const second = await reissued.json();
  assert.equal((await call('/recovery/completions', { token: second.token, newPassword: 'synthetic-new-trainer-password' })).status, 204);
  assert.equal((await call('/me/password', { currentPassword: 'synthetic-trainer-password', newPassword: 'synthetic-trainer-third-password' }, trainerCookie, 'PATCH')).status, 401);
  assert.equal((await call('/sessions/staff', { email: staff.email, password: 'synthetic-trainer-password' })).status, 401);
  const renewed = await call('/sessions/staff', { email: staff.email, password: 'synthetic-new-trainer-password' });
  assert.equal(renewed.status, 204);
  const renewedCookie = renewed.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/me/password', { currentPassword: 'synthetic-new-trainer-password', newPassword: 'synthetic-trainer-third-password' }, renewedCookie, 'PATCH')).status, 204);
  await worker.dispose(); worker = null;
  const state = cli(dir, 'status');
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":4,"admins":2,"audits":15}\n', '']);
});

test('trusted clock enforces recovery expiry, account lock and session expiry boundaries', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-recovery-clock-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(cli(dir, 'migrate').status, 0);
  bootstrapAdmin(dir);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const module = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: 'export default { fetch() { return new Response(null, { status: 404 }); } }', compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const db = await worker.getD1Database('DB', 'local-identity');
  let now = 1900000000000;
  const app = module.createStaffIdentityApp({ now: () => now });
  const call = (path, body, cookie, method = 'POST') => app.fetch(new Request(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), { DB: db });
  const first = await call('/sessions/staff', { email: admin.email, password: admin.password });
  const temporary = first.headers.get('set-cookie').split(';')[0];
  const password = 'synthetic-admin-new-password';
  assert.equal((await call('/me/password', { currentPassword: admin.password, newPassword: password }, temporary, 'PATCH')).status, 204);
  const signed = await call('/sessions/staff', { email: admin.email, password });
  const cookie = signed.headers.get('set-cookie').split(';')[0];
  const staff = { name: 'Clock Trainer', dni: '00001234', email: 'clock@example.test', role: 'Trainer' };
  const made = await call('/staff', staff, cookie);
  assert.equal(made.status, 201);
  const { staffId } = await made.json();
  const issue = () => call(`/staff/${staffId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: staff.dni }, cookie);
  const issued = await issue();
  const credential = await issued.json();
  const start = now;
  assert.equal(Date.parse(credential.expiresAt), start + 1800000);
  now = start + 1800000;
  assert.equal((await call('/recovery/completions', { token: credential.token, newPassword: 'synthetic-clock-password' })).status, 401);
  const fresh = await (await issue()).json();
  const selector = fresh.token.split('.')[0];
  const knownBad = `${selector}.${'0'.repeat(64)}`;
  const unknownBad = `${'0'.repeat(32)}.${'0'.repeat(64)}`;
  // The preceding expired credential already counted once against this account.
  assert.equal((await call('/recovery/completions', { token: unknownBad, newPassword: 'synthetic-clock-password' })).status, 401);
  for (let i = 0; i < 4; i++) {
    const known = await call('/recovery/completions', { token: knownBad, newPassword: 'synthetic-clock-password' });
    const unknown = await call('/recovery/completions', { token: unknownBad, newPassword: 'synthetic-clock-password' });
    assert.equal(known.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(await known.text(), await unknown.text());
  }
  const replacement = await (await issue()).json();
  assert.equal((await call('/recovery/completions', { token: replacement.token, newPassword: 'synthetic-clock-password' })).status, 429);
  assert.equal((await call('/recovery/completions', { token: unknownBad, newPassword: 'synthetic-clock-password' })).status, 429);
  assert.equal((await call('/sessions/staff', { email: staff.email, password: 'synthetic-clock-password' })).status, 429);
  now += 900000 - 1;
  assert.equal((await call('/recovery/completions', { token: replacement.token, newPassword: 'synthetic-clock-password' })).status, 429);
  now += 1;
  assert.equal((await call('/recovery/completions', { token: replacement.token, newPassword: 'synthetic-clock-password' })).status, 204);
  assert.equal((await call('/recovery/completions', { token: fresh.token, newPassword: 'synthetic-other-password' })).status, 401);
  assert.equal((await call('/sessions/staff', { email: staff.email, password: 'synthetic-clock-password' })).status, 204);
  now = start + 28800000;
  assert.equal((await call('/staff', staff, cookie)).status, 401);
  await worker.dispose(); worker = null;
  const state = cli(dir, 'status');
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":2,"admins":1,"audits":7}\n', '']);
});

async function loginRaceFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gym-login-race-'));
  let release;
  let worker;
  t.after(async () => { if (release) release(); if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migration = cli(dir, 'migrate');
  assert.deepEqual([migration.status, migration.stdout, migration.stderr], [0, '{"migrated":true}\n', '']);
  bootstrapAdmin(dir);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  const module = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`);
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: 'export default { fetch() { return new Response(null, { status: 404 }); } }', compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const db = await worker.getD1Database('DB', 'local-identity');
  let pending;
  let now = Date.now();
  const app = module.createStaffIdentityApp({ now: () => now, afterStaffLoginVerified: async () => { const gate = pending; pending = undefined; if (gate) { gate.reached(); await gate.wait; } } });
  const pauseNext = () => {
    let reached;
    const started = new Promise(resolve => { reached = resolve; });
    const wait = new Promise(resolve => { release = resolve; });
    pending = { reached, wait };
    return { started, resume: () => { release(); release = undefined; } };
  };
  const call = (path, body, cookie, method = 'POST') => app.fetch(new Request(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), { DB: db });
  const closeAndStatus = async () => { await worker.dispose(); worker = null; return cli(dir, 'status'); };
  return { call, pauseNext, closeAndStatus, advance: duration => { now += duration; } };
}

test('verified login cannot grant a session after concurrent password rotation', async t => {
  const { call, pauseNext, closeAndStatus } = await loginRaceFixture(t);
  const first = await call('/sessions/staff', { email: admin.email, password: admin.password });
  assert.equal(first.status, 204);
  const cookie = first.headers.get('set-cookie').split(';')[0];
  const gate = pauseNext();
  const staleLogin = call('/sessions/staff', { email: admin.email, password: admin.password });
  await gate.started;
  const newPassword = 'synthetic-admin-rotated-password';
  const changed = await call('/me/password', { currentPassword: admin.password, newPassword }, cookie, 'PATCH');
  assert.equal(changed.status, 204);
  gate.resume();
  const stale = await staleLogin;
  assert.equal(stale.status, 401);
  assert.deepEqual(await stale.json(), { code: 'invalid_credentials', message: 'Invalid credentials.' });
  assert.equal(stale.headers.get('set-cookie'), null);
  assert.equal(stale.headers.get('cache-control'), 'no-store');
  const current = await call('/sessions/staff', { email: admin.email, password: newPassword });
  assert.equal(current.status, 204);
  assert.ok(current.headers.get('set-cookie'));
  const state = await closeAndStatus();
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":1,"admins":1,"audits":2}\n', '']);
});

test('successful staff login clears earlier failed attempts', async t => {
  const { call, closeAndStatus } = await loginRaceFixture(t);
  const login = password => call('/sessions/staff', { email: admin.email, password });
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 4; i++) {
      const result = await login('incorrect-synthetic-password');
      assert.equal(result.status, 401);
      assert.deepEqual(await result.json(), { code: 'invalid_credentials', message: 'Invalid credentials.' });
    }
    const result = await login(admin.password);
    assert.equal(result.status, 204);
    assert.ok(result.headers.get('set-cookie'));
  }
  const state = await closeAndStatus();
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":1,"admins":1,"audits":1}\n', '']);
});

test('verified login uses fresh grant time for session expiry', async t => {
  const { call, pauseNext, closeAndStatus, advance } = await loginRaceFixture(t);
  const gate = pauseNext();
  const login = call('/sessions/staff', { email: admin.email, password: admin.password });
  await gate.started;
  advance(28800000);
  gate.resume();
  const issued = await login;
  assert.equal(issued.status, 204);
  const cookie = issued.headers.get('set-cookie').split(';')[0];
  const gated = await call('/staff', {}, cookie);
  assert.equal(gated.status, 403);
  assert.deepEqual(await gated.json(), { code: 'password_change_required', message: 'Password change required.' });
  advance(28800000);
  assert.equal((await call('/staff', {}, cookie)).status, 401);
  const state = await closeAndStatus();
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":1,"admins":1,"audits":1}\n', '']);
});

test('verified login cannot bypass or clear a concurrent recovery lock', async t => {
  const { call, pauseNext, closeAndStatus } = await loginRaceFixture(t);
  const first = await call('/sessions/staff', { email: admin.email, password: admin.password });
  const temporary = first.headers.get('set-cookie').split(';')[0];
  const newPassword = 'synthetic-admin-ready-password';
  assert.equal((await call('/me/password', { currentPassword: admin.password, newPassword }, temporary, 'PATCH')).status, 204);
  const adminLogin = await call('/sessions/staff', { email: admin.email, password: newPassword });
  const cookie = adminLogin.headers.get('set-cookie').split(';')[0];
  const staff = { name: 'Synthetic Trainer', dni: '00001234', email: 'locktrainer@example.test', role: 'Trainer' };
  const made = await call('/staff', staff, cookie);
  assert.equal(made.status, 201);
  const staffId = (await made.json()).staffId;
  const issue = () => call(`/staff/${staffId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: staff.dni }, cookie);
  const setup = await issue();
  assert.equal(setup.status, 200);
  const setupCredential = await setup.json();
  const staffPassword = 'synthetic-trainer-ready-password';
  assert.equal((await call('/recovery/completions', { token: setupCredential.token, newPassword: staffPassword })).status, 204);
  const recovery = await issue();
  assert.equal(recovery.status, 200);
  const recoveryCredential = await recovery.json();
  const gate = pauseNext();
  const inFlight = call('/sessions/staff', { email: staff.email, password: staffPassword });
  await gate.started;
  const wrongToken = `${recoveryCredential.token.split('.')[0]}.${'0'.repeat(64)}`;
  for (let i = 0; i < 5; i++) {
    const wrong = await call('/recovery/completions', { token: wrongToken, newPassword: 'synthetic-new-trainer-password' });
    assert.equal(wrong.status, 401);
    assert.deepEqual(await wrong.json(), { code: 'invalid_recovery', message: 'Invalid recovery credential.' });
  }
  gate.resume();
  const blocked = await inFlight;
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { code: 'locked', message: 'Try again later.' });
  assert.equal(blocked.headers.get('set-cookie'), null);
  assert.equal(blocked.headers.get('cache-control'), 'no-store');
  assert.equal((await call('/sessions/staff', { email: staff.email, password: staffPassword })).status, 429);
  assert.equal((await call('/recovery/completions', { token: recoveryCredential.token, newPassword: 'synthetic-new-trainer-password' })).status, 429);
  const state = await closeAndStatus();
  assert.deepEqual([state.status, state.stdout, state.stderr], [0, '{"migrated":true,"staff":2,"admins":1,"audits":6}\n', '']);
});

test('recovery completion rejects an unknown valid-shaped credential', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-recovery-invalid-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  assert.equal(cli(dir, 'migrate').status, 0);
  const bundled = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const result = await worker.dispatchFetch('http://127.0.0.1/api/v1/recovery/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: `${'0'.repeat(32)}.${'1'.repeat(64)}`, newPassword: 'synthetic-password-new' }) });
  assert.equal(result.status, 401);
});
