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
  const bundle = await build({ stdin: { contents: `
    import { createStaffIdentityApp } from './apps/api/src/index.ts';
    let time = ${Date.now()};
    const mail = [];
    const app = createStaffIdentityApp({ now: () => time, sendLocalMail: message => { mail.push(message); } });
    export default { fetch(request, env, ctx) {
      const path = new URL(request.url).pathname;
      if (path === '/__test_clock') {
        time = Number(request.headers.get('x-time'));
        return new Response(null, { status: 204 });
      }
      if (path === '/__test_mail') return Response.json(mail.splice(0));
      return app.fetch(request, { ...env, MEDICAL_KEY_HEX: '4d'.repeat(32) }, ctx);
    } };
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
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
  const correctDni = (id, body, auth = staff) => request(`/members/${id}/dni`, body, auth, 'PATCH');
  const takeMail = async () => (await worker.dispatchFetch('http://127.0.0.1/__test_mail')).json();
  const assignTrainerFixture = async memberId => {
    // U6 owns the assignment API. Seed only this synthetic relationship; assert via HTTP.
    const db = await worker.getD1Database('DB', 'local-identity');
    await db.prepare(`INSERT INTO member_trainer_assignments (member_id, staff_id)
      SELECT ?, id FROM staff WHERE email = 'trainer@example.test'`).bind(memberId).run();
  };
  return {
    patch, malformed, one, two, staff, temporary, staffPatch, makeStaff, setTime, correctDni,
    request, takeMail, assignTrainerFixture
  };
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

test('only Admin can correct a unique member DNI with a reason', async t => {
  const { patch, one, two, makeStaff, correctDni } = await fixture(t);
  const reception = await makeStaff('Reception');
  const input = { dni: '00882211', reason: 'Correction after document review' };
  await expect(await correctDni(one.profile.id, input, ''), 401, unauthorized);
  await expect(await correctDni(one.profile.id, input, one.cookie), 401, unauthorized);
  await expect(await correctDni(one.profile.id, input, reception), 403,
    { code: 'forbidden', message: 'Administrator access required.' });
  for (const body of [{ dni: input.dni }, { ...input, reason: ' ' }, { ...input, dni: 'invalid' }]) {
    await expect(await correctDni(one.profile.id, body), 400, invalid);
  }
  const conflict = { code: 'conflict', message: 'Member DNI could not be changed.' };
  await expect(await correctDni(one.profile.id, { ...input, dni: two.profile.dni }), 409, conflict);
  await expect(await correctDni('missing', input), 409, conflict);
  await expect(await patch({}), 200, one.profile);
  await expect(await patch({}, two.cookie), 200, two.profile);
  const revised = await correctDni(one.profile.id, input);
  assert.equal(revised.status, 204);
  assert.equal(await revised.text(), '');
  assert.equal(revised.headers.get('cache-control'), 'no-store');
  assert.equal(revised.headers.get('set-cookie'), null);
  await expect(await patch({}), 200, { ...one.profile, dni: input.dni });
  await expect(await patch({}, two.cookie), 200, two.profile);
});

test('email verification is bound to the current account and email generation', async t => {
  const { patch, one, two, request, takeMail } = await fixture(t);
  const issue = cookie => request('/me/email-verification/requests', undefined, cookie);
  const complete = (token, cookie) => request('/me/email-verification/completions', { token }, cookie);
  const empty = async (response, status) => {
    assert.equal(response.status, status);
    assert.equal(await response.text(), '');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
  };
  const invalidToken = { code: 'invalid_verification', message: 'Invalid verification credential.' };
  async function issuedToken() {
    await empty(await issue(one.cookie), 202);
    const [message, ...others] = await takeMail();
    assert.deepEqual(others, []);
    assert.equal(message.to, one.profile.email);
    assert.equal(message.kind, 'email_verification');
    assert.equal(typeof message.token, 'string');
    return message.token;
  }
  await expect(await issue(''), 401, unauthorized);
  const stale = await issuedToken();
  await expect(await complete(stale, two.cookie), 400, invalidToken);
  await expect(await patch({ email: 'changed@example.test' }), 200, { ...one.profile, email: 'changed@example.test' });
  await expect(await patch({ email: one.profile.email }), 200, one.profile);
  await expect(await complete(stale, one.cookie), 400, invalidToken);
  const current = await issuedToken();
  await empty(await complete(current, one.cookie), 204);
  await expect(await complete(current, one.cookie), 400, invalidToken);
  await empty(await issue(one.cookie), 202);
  assert.deepEqual(await takeMail(), []);
});

test('assisted member recovery revokes the target session and consumes the credential once', async t => {
  const { patch, one, two, request, makeStaff } = await fixture(t);
  const reception = await makeStaff('Reception');
  const path = `/members/${one.profile.id}/assisted-recovery`;
  const checked = { originalDocumentChecked: true };
  await expect(await request(path, checked, one.cookie), 401, unauthorized);
  await expect(await request(path, { originalDocumentChecked: false }, reception), 400, invalid);
  const issued = await request(path, checked, reception);
  assert.equal(issued.status, 200);
  assert.equal(issued.headers.get('cache-control'), 'no-store');
  const credential = await issued.json();
  assert.equal(credential.memberId, one.profile.id);
  assert.ok(Date.parse(credential.expiresAt) > Date.now());
  assert.equal(typeof credential.token, 'string');
  const replacement = 'synthetic-member-replacement';
  const payload = { token: credential.token, newPassword: replacement };
  const completed = await request('/recovery/completions', payload);
  assert.equal(completed.status, 204);
  assert.equal(await completed.text(), '');
  assert.equal(completed.headers.get('set-cookie'), null);
  await expect(await request('/recovery/completions', payload), 401,
    { code: 'invalid_recovery', message: 'Invalid recovery credential.' });
  await expect(await patch({}, one.cookie), 401, unauthorized);
  await expect(await patch({}, two.cookie), 200, two.profile);
  await expect(await request('/sessions/member', { dni: one.profile.dni, password }), 401,
    { code: 'invalid_credentials', message: 'Invalid credentials.' });
  const login = await request('/sessions/member', { dni: one.profile.dni, password: replacement });
  assert.equal(login.status, 204);
  assert.equal(await login.text(), '');
});

test('email recovery responds uniformly and only delivers to a verified current address', async t => {
  const { one, request, patch, takeMail } = await fixture(t);
  const recover = email => request('/recovery/requests', { email });
  const accepted = async response => {
    assert.equal(response.status, 202);
    assert.equal(await response.text(), '');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
  };
  await accepted(await recover('unknown@example.test'));
  await accepted(await recover(one.profile.email));
  assert.deepEqual(await takeMail(), []);
  await accepted(await request('/me/email-verification/requests', undefined, one.cookie));
  const [confirmation] = await takeMail();
  const confirmed = await request('/me/email-verification/completions', { token: confirmation.token }, one.cookie);
  assert.equal(confirmed.status, 204);
  assert.equal(await confirmed.text(), '');
  await accepted(await recover(one.profile.email));
  const [recovery] = await takeMail();
  assert.equal(recovery.kind, 'password_recovery');
  assert.equal(recovery.to, one.profile.email);
  await expect(await patch({ email: 'new@example.test' }), 200, { ...one.profile, email: 'new@example.test' });
  await expect(await request('/recovery/completions', {
    token: recovery.token, newPassword: 'synthetic-unaccepted-password'
  }), 401, { code: 'invalid_recovery', message: 'Invalid recovery credential.' });
  await accepted(await recover(one.profile.email));
  assert.deepEqual(await takeMail(), []);
  const login = await request('/sessions/member', { dni: one.profile.dni, password });
  assert.equal(login.status, 204);
  assert.equal(await login.text(), '');
});

test('verified staff self-recovery uses simulated email but never grants sole Admin recovery', async t => {
  const { request, takeMail, staff, makeStaff } = await fixture(t);
  const trainer = await makeStaff('Trainer');
  const verify = async (cookie, email) => {
    assert.equal((await request('/me/email-verification/requests', undefined, cookie)).status, 202);
    const [message] = await takeMail();
    assert.equal(message.to, email);
    assert.equal((await request('/me/email-verification/completions', { token: message.token }, cookie)).status, 204);
  };
  await verify(staff, admin.email);
  await verify(trainer, 'trainer@example.test');
  const sole = await request('/recovery/requests', { email: admin.email });
  assert.equal(sole.status, 202);
  assert.equal(await sole.text(), '');
  assert.deepEqual(await takeMail(), []);
  const accepted = await request('/recovery/requests', { email: 'trainer@example.test' });
  assert.equal(accepted.status, 202);
  assert.equal(await accepted.text(), '');
  const [message] = await takeMail();
  assert.equal(message.to, 'trainer@example.test');
  assert.equal(message.kind, 'password_recovery');
  const replacement = 'synthetic-trainer-replacement';
  const result = await request('/recovery/completions', { token: message.token, newPassword: replacement });
  assert.equal(result.status, 204);
  assert.equal(await result.text(), '');
  assert.equal((await request('/sessions/staff', { email: 'trainer@example.test', password: replacement })).status, 204);
});

test('members change only their own password and must sign in again', async t => {
  const { one, two, request, patch } = await fixture(t);
  const replacement = 'synthetic-new-member-password';
  const update = { currentPassword: password, newPassword: replacement };
  const change = (body, auth = one.cookie, headers = {}) => request('/me/password', body, auth, 'PATCH', headers);
  await expect(await change(update, ''), 401, unauthorized);
  await expect(await change({ ...update, memberId: two.profile.id }), 400, invalid);
  await expect(await change({ ...update, currentPassword: 'wrong' }), 401,
    { code: 'invalid_credentials', message: 'Invalid credentials.' });
  await expect(await change(update, one.cookie, { origin: 'https://other.example.test' }), 403,
    { code: 'cross_origin', message: 'Cross-origin request denied.' });
  await expect(await patch({}, one.cookie), 200, one.profile);
  const changed = await change(update);
  assert.equal(changed.status, 204);
  assert.equal(await changed.text(), '');
  assert.equal(changed.headers.get('cache-control'), 'no-store');
  assert.equal(changed.headers.get('set-cookie'), 'session=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
  await expect(await patch({}, one.cookie), 401, unauthorized);
  await expect(await patch({}, two.cookie), 200, two.profile);
  await expect(await request('/sessions/member', { dni: one.profile.dni, password }), 401,
    { code: 'invalid_credentials', message: 'Invalid credentials.' });
  const login = await request('/sessions/member', { dni: one.profile.dni, password: replacement });
  assert.equal(login.status, 204);
  assert.equal(await login.text(), '');
});

test('medical data requires separate consent and only assigned Trainers may read', async t => {
  const { one, two, staff, request, makeStaff, assignTrainerFixture } = await fixture(t);
  const trainer = await makeStaff('Trainer');
  const reception = await makeStaff('Reception');
  const path = `/members/${one.profile.id}/medical`;
  const read = cookie => request(path, undefined, cookie, 'GET');
  const write = (data, cookie) => request(path, data, cookie, 'PUT');
  const data = { information: 'Synthetic restriction', medicalConsent: true };
  const forbidden = { code: 'forbidden', message: 'Medical access denied.' };
  await expect(await read(''), 401, unauthorized);
  await expect(await read(one.cookie), 200, { information: null, medicalConsent: false });
  await expect(await read(trainer), 403, forbidden);
  await expect(await write({ ...data, medicalConsent: false }, one.cookie), 400, invalid);
  await expect(await read(one.cookie), 200, { information: null, medicalConsent: false });
  await expect(await write(data, one.cookie), 200, data);
  await assignTrainerFixture(one.profile.id);
  await expect(await read(trainer), 200, data);
  for (const cookie of [two.cookie, reception]) await expect(await read(cookie), 403, forbidden);
  const revised = { ...data, information: 'Synthetic correction' };
  for (const cookie of [trainer, two.cookie, reception]) await expect(await write(revised, cookie), 403, forbidden);
  await expect(await read(staff), 200, data);
  await expect(await write(revised, staff), 200, revised);
  await expect(await read(one.cookie), 200, revised);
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
