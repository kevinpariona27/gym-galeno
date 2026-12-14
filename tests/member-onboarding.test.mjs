import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const admin = { name: 'Test Admin', dni: '00123456', email: 'members-admin@example.test', password: 'synthetic-temporary-password' };
const permanentPassword = 'synthetic-permanent-password';
const profile = { name: 'Test Member', dni: '00987654', phone: '5550101', emergencyContact: { name: 'Test Contact', phone: '5550102' }, registrationConsent: true };
const identityCheck = { originalDocumentChecked: true };
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };

async function local(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gym-member-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const cli = (cmd, input) => spawnSync(process.execPath, ['scripts/identity-operator.mjs', cmd, '--state-dir', dir], { input, encoding: 'utf8' });
  const migration = cli('migrate');
  assert.deepEqual([migration.status, migration.stdout, migration.stderr], [0, '{"migrated":true}\n', '']);
  const bootstrap = cli('bootstrap', JSON.stringify(admin));
  assert.equal(bootstrap.status, 0);
  assert.equal(bootstrap.stderr, '');
  const startTime = Date.now();
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    let time = ${startTime};
    const app = createStaffIdentityApp({ now: () => time });
    export default { fetch(request, env, ctx) {
      if (new URL(request.url).pathname === '/__test_clock') { time = Number(request.headers.get('x-time')); return new Response(null, { status: 204 }); }
      return app.fetch(request, env, ctx);
    } };`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const request = (path, body, cookie, method = 'POST', headers = {}) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
    method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body)
  });
  const login = async (email, password) => {
    const response = await request('/sessions/staff', { email, password });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const temporary = await login(admin.email, admin.password);
  const change = async () => {
    assert.equal((await request('/me/password', { currentPassword: admin.password, newPassword: permanentPassword }, temporary, 'PATCH')).status, 204);
    return login(admin.email, permanentPassword);
  };
  const setTime = time => worker.dispatchFetch('http://127.0.0.1/__test_clock', { headers: { 'x-time': String(time) } });
  const evidence = async () => {
    const db = await worker.getD1Database('DB');
    const rows = await db.prepare('SELECT registration_consent_at, registration_consent_version FROM members').all();
    return rows.results;
  };
  return { request, temporary, change, login, setTime, evidence, startTime };
}

async function expectJson(response, status, body) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), body);
}

async function registered(response, input = profile) {
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const actual = await response.json();
  assert.match(actual.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(actual, { id: actual.id, name: input.name, dni: input.dni, phone: input.phone, email: input.email ?? null, emergencyContact: input.emergencyContact });
  return actual.id;
}

test('registration records server consent evidence only once, never on rejection', async t => {
  const { request, change, evidence, startTime, setTime } = await local(t);
  const cookie = await change();
  for (const input of [{ ...profile, registrationConsent: false }, { ...profile, registrationConsentVersion: 'untrusted' }]) {
    await expectJson(await request('/members', input, cookie), 400, invalid);
    assert.deepEqual(await evidence(), []);
  }
  await registered(await request('/members', profile, cookie));
  const expected = [{ registration_consent_at: startTime, registration_consent_version: 'registration-local-v1' }];
  assert.deepEqual(await evidence(), expected);
  await setTime(startTime + 1000);
  await expectJson(await request('/members', profile, cookie), 409, { code: 'duplicate_dni', message: 'Member DNI already exists.' });
  assert.deepEqual(await evidence(), expected);
});

test('member registration protects staff access and atomically rejects invalid or duplicate DNI', async t => {
  const { request, temporary, change } = await local(t);
  await expectJson(await request('/members', profile), 401, unauthorized);
  await expectJson(await request('/members', profile, temporary), 403, { code: 'password_change_required', message: 'Password change required.' });
  const cookie = await change();
  await expectJson(await request('/members', profile, cookie, 'POST', { origin: 'https://other.example.test' }), 403, { code: 'cross_origin', message: 'Cross-origin request denied.' });
  for (const rejected of [{ ...profile, dni: 'FOREIGN1' }, { ...profile, emergencyContact: { name: 'Test Contact' } }, { ...profile, registrationConsent: false }, { ...profile, medicalInformation: 'not accepted' }]) {
    await expectJson(await request('/members', rejected, cookie), 400, invalid);
  }
  const inputs = [profile, { ...profile, phone: '5559999' }];
  const results = await Promise.all(inputs.map(input => request('/members', input, cookie)));
  const winner = results.findIndex(result => result.status === 201);
  assert.notEqual(winner, -1);
  await registered(results[winner], inputs[winner]);
  await expectJson(results[1 - winner], 409, { code: 'duplicate_dni', message: 'Member DNI already exists.' });
  await expectJson(await request('/members', profile, cookie), 409, { code: 'duplicate_dni', message: 'Member DNI already exists.' });
});

test('only authorized in-person issuance returns an eight-character member credential', async t => {
  const { request, change, login, setTime } = await local(t);
  const cookie = await change();
  const staff = async role => {
    const email = `${role.toLowerCase()}@example.test`;
    const response = await request('/staff', { name: `Test ${role}`, email, dni: '00111222', role }, cookie);
    assert.equal(response.status, 201);
    const { staffId } = await response.json();
    const issue = await request(`/staff/${staffId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: '00111222' }, cookie);
    assert.equal(issue.status, 200);
    const { token } = await issue.json();
    assert.equal((await request('/recovery/completions', { token, newPassword: permanentPassword })).status, 204);
    return login(email, permanentPassword);
  };
  const reception = await staff('Reception');
  const trainer = await staff('Trainer');
  const id = await registered(await request('/members', profile, reception));
  const path = `/members/${id}/activation`;
  await expectJson(await request(path, identityCheck), 401, unauthorized);
  for (const [url, data] of [['/members', { ...profile, dni: '00988888' }], [path, identityCheck]]) {
    await expectJson(await request(url, data, trainer), 403, { code: 'forbidden', message: 'Member administration access required.' });
  }
  await registered(await request('/members', { ...profile, dni: '00988888' }, reception), { ...profile, dni: '00988888' });
  for (const data of [{}, { originalDocumentChecked: false }, { ...identityCheck, documentImage: 'not accepted' }]) {
    await expectJson(await request(path, data, reception), 400, invalid);
  }
  await expectJson(await request('/members/unknown/activation', identityCheck, cookie), 403, { code: 'identity_mismatch', message: 'Identity verification failed.' });
  const before = Date.now();
  await setTime(before);
  const response = await request(path, identityCheck, reception);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const issued = await response.json();
  assert.deepEqual(Object.keys(issued).sort(), ['code', 'dni', 'expiresAt', 'memberId']);
  assert.equal(issued.memberId, id);
  assert.equal(issued.dni, profile.dni);
  assert.equal(issued.code.length, 8);
  assert.ok(Date.parse(issued.expiresAt) >= before + 72 * 3600000 && Date.parse(issued.expiresAt) <= Date.now() + 72 * 3600000);
});

const badActivation = { code: 'invalid_activation', message: 'Invalid activation credential.' };
const badLogin = { code: 'invalid_credentials', message: 'Invalid credentials.' };
const locked = { code: 'locked', message: 'Try again later.' };
async function issue(request, cookie, id) {
  const response = await request(`/members/${id}/activation`, identityCheck, cookie);
  assert.equal(response.status, 200);
  return response.json();
}
async function noContent(response) {
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '');
}

test('activation is targeted, reissued, locked on fifth failure, and single-use under concurrency', async t => {
  const { request, change } = await local(t);
  const cookie = await change();
  const id = await registered(await request('/members', profile, cookie));
  const other = { ...profile, dni: '00987655' };
  await registered(await request('/members', other, cookie), other);
  const first = await issue(request, cookie, id);
  const current = await issue(request, cookie, id);
  const activate = (dni, code) => request('/activation', { dni, code, password: permanentPassword });
  await expectJson(await request('/activation', { dni: profile.dni, code: current.code, password: 'short' }), 400, invalid);
  await expectJson(await activate(other.dni, current.code), 401, badActivation);
  await expectJson(await activate(profile.dni, first.code), 401, badActivation);
  for (let i = 0; i < 4; i++) await expectJson(await activate(profile.dni, '!!!!!!!!'), 401, badActivation);
  await expectJson(await activate(profile.dni, current.code), 429, locked);
  const fresh = await issue(request, cookie, id);
  const results = await Promise.all([activate(profile.dni, fresh.code), activate(profile.dni, fresh.code)]);
  assert.deepEqual(results.map(r => r.status).sort(), [204, 401]);
  await noContent(results.find(r => r.status === 204));
  await expectJson(results.find(r => r.status === 401), 401, badActivation);
  await expectJson(await activate(profile.dni, fresh.code), 401, badActivation);
  await expectJson(await request(`/members/${id}/activation`, identityCheck, cookie), 409, { code: 'conflict', message: 'Member state or authorization changed.' });
});

test('activation expiry rejects at 72 hours but accepts just before', async t => {
  const { request, change, setTime } = await local(t);
  const cookie = await change();
  const id = await registered(await request('/members', profile, cookie));
  const issued = await issue(request, cookie, id);
  const expires = Date.parse(issued.expiresAt);
  const activate = () => request('/activation', { dni: profile.dni, code: issued.code, password: permanentPassword });
  await setTime(expires);
  await expectJson(await activate(), 401, badActivation);
  await setTime(expires - 1);
  await noContent(await activate());
});

test('member login conceals unknown and inactive accounts, locks without mutation and isolates staff sessions', async t => {
  const { request, change, setTime } = await local(t);
  const cookie = await change();
  const id = await registered(await request('/members', profile, cookie));
  const login = (dni, password) => request('/sessions/member', { dni, password });
  await expectJson(await login('99999999', permanentPassword), 401, badLogin);
  await expectJson(await login(profile.dni, permanentPassword), 401, badLogin);
  const issued = await issue(request, cookie, id);
  await noContent(await request('/activation', { dni: profile.dni, code: issued.code, password: permanentPassword }));
  const now = Date.now();
  await setTime(now);
  for (let i = 0; i < 4; i++) await expectJson(await login(profile.dni, 'wrong'), 401, badLogin);
  await expectJson(await login(profile.dni, permanentPassword), 429, locked);
  await setTime(now + 899999);
  await expectJson(await login(profile.dni, 'wrong'), 429, locked);
  await setTime(now + 900000);
  const success = await login(profile.dni, permanentPassword);
  assert.equal(success.status, 204);
  assert.equal(success.headers.get('cache-control'), 'no-store');
  const memberCookie = success.headers.get('set-cookie');
  assert.match(memberCookie, /^session=[0-9a-f]{64}; Path=\/api\/v1; Max-Age=28800; Secure; HttpOnly; SameSite=Strict$/);
  await expectJson(await request('/members', { ...profile, dni: '00987656' }, memberCookie.split(';')[0]), 401, unauthorized);
  await expectJson(await login('00123456', permanentPassword), 401, badLogin);
  await expectJson(await login(profile.dni, 'wrong'), 401, badLogin);
  await noContent(await login(profile.dni, permanentPassword));
});

test('concurrent failed member logins cannot evade the fifth-failure lock', async t => {
  const { request, setTime } = await local(t);
  const now = Date.now();
  await setTime(now);
  const login = () => request('/sessions/member', { dni: '88888888', password: 'wrong' });
  const responses = await Promise.all(Array.from({ length: 5 }, login));
  for (const response of responses) await expectJson(response, 401, badLogin);
  await expectJson(await login(), 429, locked);
  await setTime(now + 900000);
  await expectJson(await login(), 401, badLogin);
});
