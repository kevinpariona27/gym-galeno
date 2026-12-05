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
  const bundle = await build({ entryPoints: ['apps/api/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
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
  return { request, temporary, change, login };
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
  const { request, change, login } = await local(t);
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
