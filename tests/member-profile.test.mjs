import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const password = 'synthetic-permanent-password';
const admin = { name: 'Test Admin', dni: '00123456', email: 'admin@example.test', password: 'synthetic-temporary-password' };
const member = { name: 'Test Member', dni: '00987654', phone: '5550101', email: 'old@example.test', emergencyContact: { name: 'Contact', phone: '5550102', relationship: 'Friend' }, registrationConsent: true };
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };

async function fixture(t, testTemporary = false) {
  const dir = mkdtempSync(join(tmpdir(), 'gym-profile-test-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  for (const [cmd, input] of [['migrate', undefined], ['bootstrap', JSON.stringify(admin)]]) {
    const result = spawnSync(process.execPath, ['scripts/identity-operator.mjs', cmd, '--state-dir', dir], { input, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts'; let time = ${Date.now()}; const app = createStaffIdentityApp({now:()=>time}); export default {fetch(request,env,ctx) { if(new URL(request.url).pathname === '/__test_clock') {time=Number(request.headers.get('x-time')); return new Response(null,{status:204});} return app.fetch(request,env,ctx); }};`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0, d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir }));
  const request = (path, body, cookie, method = 'POST', headers = {}) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body) });
  const cookie = response => { assert.equal(response.status, 204); return response.headers.get('set-cookie').split(';')[0]; };
  const temporary = cookie(await request('/sessions/staff', { email: admin.email, password: admin.password }));
  if (testTemporary) await expect(await request('/members/absent/profile', {}, temporary, 'PATCH'), 403, { code: 'password_change_required', message: 'Password change required.' });
  assert.equal((await request('/me/password', { currentPassword: admin.password, newPassword: password }, temporary, 'PATCH')).status, 204);
  const staff = cookie(await request('/sessions/staff', { email: admin.email, password }));
  async function create(input) {
    const response = await request('/members', input, staff); assert.equal(response.status, 201); const profile = await response.json();
    const issued = await request(`/members/${profile.id}/activation`, { originalDocumentChecked: true }, staff); assert.equal(issued.status, 200);
    const { code } = await issued.json(); assert.equal((await request('/activation', { dni: input.dni, code, password })).status, 204);
    return { profile, cookie: cookie(await request('/sessions/member', { dni: input.dni, password })) };
  }
  const one = await create(member);
  const two = await create({ ...member, dni: '00987655', name: 'Other Member' });
  const patch = (body, auth = one.cookie, headers = {}) => request('/me/profile', body, auth, 'PATCH', headers);
  const malformed = () => worker.dispatchFetch('http://127.0.0.1/api/v1/me/profile', { method: 'PATCH', headers: { cookie: one.cookie, 'content-type': 'application/json' }, body: '{' });
  const setTime = time => worker.dispatchFetch('http://127.0.0.1/__test_clock', { headers: { 'x-time': String(time) } });
  const staffPatch = (id, body, auth = staff, headers = {}) => request(`/members/${id}/profile`, body, auth, 'PATCH', headers);
  async function makeStaff(role) {
    const email = `${role.toLowerCase()}@example.test`;
    const dni = role === 'Reception' ? '00111222' : '00111223';
    const created = await request('/staff', { name: role, email, dni, role }, staff);
    assert.equal(created.status, 201);
    const { staffId } = await created.json();
    const issued = await request(`/staff/${staffId}/assisted-recovery`, { originalDocumentChecked: true, observedDni: dni }, staff);
    assert.equal(issued.status, 200);
    const { token } = await issued.json();
    assert.equal((await request('/recovery/completions', { token, newPassword: password })).status, 204);
    return cookie(await request('/sessions/staff', { email, password }));
  }
  return { patch, malformed, one, two, staff, temporary, staffPatch, makeStaff, setTime };
}
async function expect(response, status, body) {
  assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), body);
}

test('own profile validates, preserves omitted values, isolates members and denies unsafe requests', async t => {
  const { patch, malformed, one, two, staff, setTime } = await fixture(t);
  await expect(await patch({}, one.cookie), 200, one.profile);
  await expect(await malformed(), 400, invalid);
  for (const input of [{ email: null }, { email: 'bad' }, { phone: '' }, { emergencyContact: { name: 'X' } }, { emergencyContact: { name: 'X', phone: 'Y', extra: 1 } }, { dni: '00000000' }, { name: 'X' }, { medicalInformation: 'X' }, { id: two.profile.id }]) {
    await expect(await patch(input), 400, invalid);
    await expect(await patch({}), 200, one.profile);
  }
  await expect(await patch({ phone: 'bad' }, ''), 401, unauthorized);
  await expect(await patch({ phone: 'bad' }, staff), 401, unauthorized);
  await expect(await patch({ phone: 'bad' }, 'session=bad'), 401, unauthorized);
  await expect(await patch({ phone: 'bad' }, `${one.cookie}; ${one.cookie}`), 401, unauthorized);
  await expect(await patch({ phone: 'bad' }, one.cookie, { origin: 'https://other.example.test' }), 403, { code: 'cross_origin', message: 'Cross-origin request denied.' });
  await expect(await patch({}), 200, one.profile);
  const changed = { ...one.profile, phone: '5557777', emergencyContact: { name: 'New', phone: '5558888', relationship: 'Friend' } };
  await expect(await patch({ phone: changed.phone, emergencyContact: { name: 'New', phone: '5558888' } }), 200, changed);
  await expect(await patch({}, two.cookie), 200, two.profile);
  const later = Date.now() + 28800001;
  await setTime(later);
  await expect(await patch({ phone: 'bad' }), 401, unauthorized);
  await setTime(later - 28800001);
  await expect(await patch({}), 200, changed);
});

test('staff profile updates enforce roles, strict fields and target isolation', async t => {
  const { patch, one, two, staff, staffPatch, makeStaff } = await fixture(t, true);
  const reception = await makeStaff('Reception');
  const trainer = await makeStaff('Trainer');
  const target = one.profile.id;
  const forbidden = { code: 'forbidden', message: 'Member administration access required.' };
  await expect(await staffPatch(target, {}, trainer), 403, forbidden);
  await expect(await staffPatch(target, {}, one.cookie), 401, unauthorized);
  await expect(await staffPatch(target, {}, ''), 401, unauthorized);
  await expect(await staffPatch(target, {}, staff, { origin: 'https://other.example.test' }), 403, { code: 'cross_origin', message: 'Cross-origin request denied.' });
  await expect(await staffPatch('absent', { name: 'Nobody' }), 409, { code: 'conflict', message: 'Member state or authorization changed.' });
  for (const input of [{ name: null }, { name: '' }, { phone: null }, { email: null }, { email: 'bad' }, { emergencyContact: null }, { emergencyContact: { name: 'X' } }, { emergencyContact: { name: 'X', phone: 'Y', relationship: null } }, { dni: '00000000' }, { medicalInformation: 'X' }, { id: two.profile.id }, { unknown: 1 }]) {
    await expect(await staffPatch(target, input), 400, invalid);
    await expect(await patch({}), 200, one.profile);
  }
  await expect(await staffPatch(target, {}), 200, one.profile);
  const changed = { ...one.profile, name: 'Updated', phone: '5551234', email: 'staff@example.test', emergencyContact: { name: 'New', phone: '5552222', relationship: 'Friend' } };
  await expect(await staffPatch(target, { name: changed.name, phone: changed.phone, email: changed.email, emergencyContact: { name: 'New', phone: '5552222' } }, reception), 200, changed);
  await expect(await patch({}), 200, changed);
  await expect(await patch({}, two.cookie), 200, two.profile);
  await expect(await patch({ name: 'No' }), 400, invalid);
  await expect(await patch({}), 200, changed);
});

test('staff concurrent disjoint patches retain both updates', async t => {
  const { one, staffPatch, patch } = await fixture(t);
  const id = one.profile.id;
  const responses = await Promise.all([staffPatch(id, { name: 'Concurrent' }), staffPatch(id, { phone: '5559999' })]);
  const final = { ...one.profile, name: 'Concurrent', phone: '5559999' };
  for (const [index, response] of responses.entries()) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const body = await response.json();
    assert.ok([final, index === 0 ? { ...one.profile, name: 'Concurrent' } : { ...one.profile, phone: '5559999' }].some(expected => isDeepStrictEqual(body, expected)));
  }
  await expect(await patch({}), 200, final);
});

test('email changes round-trip and concurrent disjoint patches preserve public profile fields', async t => {
  const { patch, one } = await fixture(t);
  await expect(await patch({ email: one.profile.email }), 200, one.profile);
  await expect(await patch({ email: 'new@example.test' }), 200, { ...one.profile, email: 'new@example.test' });
  await expect(await patch({ email: null }), 400, invalid);
  await expect(await patch({}), 200, { ...one.profile, email: 'new@example.test' });
  await expect(await patch({ email: 'denied@example.test' }, one.cookie, { origin: 'https://other.example.test' }), 403, { code: 'cross_origin', message: 'Cross-origin request denied.' });
  await expect(await patch({}), 200, { ...one.profile, email: 'new@example.test' });
  await expect(await patch({ email: 'new@example.test' }), 200, { ...one.profile, email: 'new@example.test' });
  const results = await Promise.all([patch({ phone: '5551111' }), patch({ emergencyContact: { name: 'Parallel', phone: '5552222' } })]);
  const final = { ...one.profile, email: 'new@example.test', phone: '5551111', emergencyContact: { name: 'Parallel', phone: '5552222', relationship: 'Friend' } };
  const phoneOnly = { ...one.profile, email: 'new@example.test', phone: '5551111' };
  const contactOnly = { ...one.profile, email: 'new@example.test', emergencyContact: final.emergencyContact };
  for (const [index, response] of results.entries()) {
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('set-cookie'), null);
    const body = await response.json();
    assert.ok([final, index === 0 ? phoneOnly : contactOnly].some(expected => isDeepStrictEqual(body, expected)));
  }
  await expect(await patch({}), 200, final);
  await expect(await patch({ email: 'NEW@example.test' }), 200, { ...final, email: 'NEW@example.test' });
  await expect(await patch({ email: one.profile.email }), 200, { ...final, email: one.profile.email });
  await expect(await patch({}), 200, { ...final, email: one.profile.email });
});
