import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { hashPassword, verifyPassword, validNewPassword } from '@gym/db';
import { openLocalIdentity } from '../scripts/local-identity.mjs';

const run = (state, args, input = '', splitAt = 0) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['scripts/identity-operator.mjs', ...args, '--state-dir', state], { stdio: 'pipe' });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  child.on('error', reject);
  child.on('close', code => resolve({ code, stdout, stderr }));
  if (splitAt) {
    child.stdin.write(input.subarray(0, splitAt));
    setTimeout(() => child.stdin.end(input.subarray(splitAt)), 1500);
  } else child.stdin.end(input);
});
const account = { name: 'Synthetic Admin', dni: '00123456', email: 'ADMIN@example.test', password: 'synthetic-password-12345' };
const ok = text => ({ code: 0, stdout: text + '\n', stderr: '' });
const fail = text => ({ code: 1, stdout: '', stderr: text + '\n' });
const status = (staff, admins, audits) => JSON.stringify({ migrated: true, staff, admins, audits });
function assertCreated(result) {
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  const value = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(value), ['created', 'staffId']);
  assert.equal(value.created, true);
  assert.match(value.staffId, /^[0-9a-f-]{36}$/);
  assert.equal(result.stdout, JSON.stringify(value) + '\n');
}

test('public password primitives use distinct salts, verify credentials and preserve exact password characters', async () => {
  const password = '  synthetic pass word  ';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
  assert.equal(await verifyPassword(password, first.salt, first.hash), true);
  assert.equal(await verifyPassword(password.trim(), first.salt, first.hash), false);
  assert.equal(await verifyPassword(password, first.salt, 'bad'), false);
  assert.equal(await verifyPassword(password, 'bad', first.hash), false);
  assert.equal(validNewPassword('x'.repeat(14)), false);
  assert.equal(validNewPassword('x'.repeat(15)), true);
  assert.equal(validNewPassword('x'.repeat(128)), true);
  assert.equal(validNewPassword('x'.repeat(129)), false);
});

test('local operator validates input, bootstraps once, and preserves counts on rejection', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-operator-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  assert.deepEqual(await run(dir, ['status']), ok(status(0, 0, 0)));
  for (const dni of [undefined, '1234567', '1234567x', '123456789']) {
    assert.deepEqual(await run(dir, ['bootstrap'], JSON.stringify({ ...account, dni })), fail('Invalid bootstrap input.'));
  }
  for (const input of [
    { ...account, password: 'x'.repeat(14) },
    { ...account, password: 'x'.repeat(129) },
    { ...account, email: 'not-an-email' },
    { ...account, role: 'Admin' },
    { ...account, name: '   ' }
  ]) assert.deepEqual(await run(dir, ['bootstrap'], JSON.stringify(input)), fail('Invalid bootstrap input.'));
  assert.deepEqual(await run(dir, ['bootstrap'], '{'), fail('Invalid bootstrap input.'));
  assert.deepEqual(await run(dir, ['bootstrap', '--remote'], JSON.stringify(account)), fail('Invalid command or arguments.'));
  assert.deepEqual(await run(dir, ['status', '--unknown']), fail('Invalid command or arguments.'));
  assert.deepEqual(await run(dir, ['status']), ok(status(0, 0, 0)));
  const created = await run(dir, ['bootstrap'], JSON.stringify(account));
  assertCreated(created);
  assert.ok(!JSON.stringify(created).includes(account.password));
  assert.deepEqual(await run(dir, ['bootstrap'], JSON.stringify({ ...account, email: 'other@example.test' })), fail('An administrator already exists.'));
  assert.deepEqual(await run(dir, ['status']), ok(status(1, 1, 1)));
});

test('split UTF-8 bootstrap password authenticates through the Worker', { timeout: 20000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-operator-utf8-'));
  let opening, closing;
  const closeWorker = () => closing ??= (async () => {
    const worker = await opening?.catch(() => undefined);
    if (worker) await worker.close();
  })();
  t.after(async () => {
    // A timed-out test can still have Worker startup in flight.
    await closeWorker();
    rmSync(dir, { recursive: true, force: true });
  });
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  const identity = { ...account, password: 'synthetic-password-é-12345' };
  const bytes = Buffer.from(JSON.stringify(identity));
  const splitAt = bytes.indexOf(Buffer.from('é')) + 1;
  const created = await run(dir, ['bootstrap'], bytes, splitAt);
  assertCreated(created);
  assert.ok(!created.stdout.includes(identity.password));
  assert.deepEqual(await run(dir, ['bootstrap'], JSON.stringify(identity)), fail('An administrator already exists.'));
  t.signal.throwIfAborted();
  opening = openLocalIdentity(dir, { scriptPath: join(process.cwd(), 'apps/api/dist/worker.mjs') });
  const worker = await opening;
  const response = await fetch(new URL('/api/v1/sessions/staff', await worker.ready), {
    method: 'POST', signal: t.signal, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: identity.email, password: identity.password })
  });
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.match(response.headers.get('set-cookie') || '', /^session=[^;]+;.*Secure;.*HttpOnly;.*SameSite=/i);
  await closeWorker();
  assert.deepEqual(await run(dir, ['status']), ok(status(1, 1, 1)));
});

test('sole Admin recovery is operator-only, checks identity and revokes the prior session', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-operator-recovery-'));
  let worker;
  t.after(async () => { if (worker) await worker.close(); rmSync(dir, { recursive: true, force: true }); });
  const recover = (body, ...flags) => run(dir, ['recover-sole-admin', ...flags], JSON.stringify(body));
  const temporaryPassword = 'synthetic-recovery-secret';
  const input = { email: account.email, observedDni: account.dni, originalDocumentChecked: true, temporaryPassword };
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  const refused = fail('Sole administrator recovery refused.');
  assert.deepEqual(await recover(input), refused);
  assertCreated(await run(dir, ['bootstrap'], JSON.stringify(account)));
  assert.deepEqual(await recover(input, '--remote'), fail('Invalid command or arguments.'));
  assert.deepEqual(await recover({ ...input, originalDocumentChecked: false }), fail('Invalid recovery input.'));
  const malformedUtf8 = Buffer.from(JSON.stringify({ ...input, temporaryPassword: `${temporaryPassword}\u00e9` }));
  malformedUtf8[malformedUtf8.indexOf(Buffer.from('\u00e9'))] = 0xff;
  assert.deepEqual(await run(dir, ['recover-sole-admin'], malformedUtf8), fail('Invalid recovery input.'));
  assert.deepEqual(await recover({ ...input, observedDni: '00000000' }), refused);
  assert.deepEqual(await recover({ ...input, email: 'other@example.test' }), refused);
  assert.deepEqual(await recover({ ...input, temporaryPassword: account.password }), refused);
  assert.deepEqual(await run(dir, ['status']), ok(status(1, 1, 1)));
  const open = async () => { worker = await openLocalIdentity(dir, { scriptPath: join(process.cwd(), 'apps/api/dist/worker.mjs') }); };
  const call = async (path, body, cookie, method = 'POST') => fetch(new URL(`/api/v1${path}`, await worker.ready), {
    method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body)
  });
  const login = password => call('/sessions/staff', { email: account.email.toLowerCase(), password });
  await open();
  const initial = await login(account.password);
  assert.equal(initial.status, 204);
  const oldCookie = initial.headers.get('set-cookie').split(';')[0];
  const absent = await call('/recover-sole-admin', input);
  assert.equal(absent.status, 404);
  assert.equal(await absent.text(), '404 Not Found');
  assert.equal(absent.headers.get('set-cookie'), null);
  await worker.close(); worker = null;
  assert.deepEqual(await recover(input), ok('{"recovered":true}'));
  assert.deepEqual(await run(dir, ['status']), ok(status(1, 1, 2)));
  await open();
  const oldPassword = await login(account.password);
  assert.equal(oldPassword.status, 401);
  assert.deepEqual(await oldPassword.json(), { code: 'invalid_credentials', message: 'Invalid credentials.' });
  const revoked = await call('/me/password', { currentPassword: temporaryPassword, newPassword: 'synthetic-next-password' }, oldCookie, 'PATCH');
  assert.equal(revoked.status, 401);
  assert.deepEqual(await revoked.json(), { code: 'unauthorized', message: 'Authentication required.' });
  const recovered = await login(temporaryPassword);
  assert.equal(recovered.status, 204);
  assert.equal(await recovered.text(), '');
  const newCookie = recovered.headers.get('set-cookie').split(';')[0];
  const gated = await call('/staff', {}, newCookie);
  assert.equal(gated.status, 403);
  assert.deepEqual(await gated.json(), { code: 'password_change_required', message: 'Password change required.' });
  const changed = await call('/me/password', {
    currentPassword: temporaryPassword, newPassword: 'synthetic-next-password'
  }, newCookie, 'PATCH');
  assert.equal(changed.status, 204);
  assert.equal(await changed.text(), '');
  assert.equal((await login('synthetic-next-password')).status, 204);
});

test('a pending Admin does not block recovery, but a second credentialed Admin does', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-operator-recovery-admins-'));
  let worker;
  t.after(async () => { if (worker) await worker.close(); rmSync(dir, { recursive: true, force: true }); });
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  assertCreated(await run(dir, ['bootstrap'], JSON.stringify(account)));
  const replacement = 'synthetic-recovered-password';
  const input = { email: account.email, observedDni: account.dni, originalDocumentChecked: true };
  const recover = temporaryPassword => run(dir, ['recover-sole-admin'], JSON.stringify({ ...input, temporaryPassword }));
  const open = async () => { worker = await openLocalIdentity(dir, { scriptPath: join(process.cwd(), 'apps/api/dist/worker.mjs') }); };
  const close = async () => { await worker.close(); worker = null; };
  const call = async (path, body, cookie, method = 'POST') => fetch(new URL(`/api/v1${path}`, await worker.ready), {
    method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body)
  });
  const login = async password => {
    const response = await call('/sessions/staff', { email: account.email.toLowerCase(), password });
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');
    return response.headers.get('set-cookie').split(';')[0];
  };
  const change = async (currentPassword, newPassword) => {
    const response = await call('/me/password', { currentPassword, newPassword }, await login(currentPassword), 'PATCH');
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');
    return login(newPassword);
  };
  await open();
  const first = await change(account.password, 'first-permanent-password');
  const pending = { name: 'Pending Admin', dni: '00444555', email: 'pending@example.test', role: 'Admin' };
  const created = await call('/staff', pending, first);
  assert.equal(created.status, 201);
  const { staffId } = await created.json();
  await close();
  assert.deepEqual(await recover(replacement), ok('{"recovered":true}'));
  await open();
  const recovered = await change(replacement, 'recovered-permanent-password');
  const issued = await call(`/staff/${staffId}/assisted-recovery`, {
    originalDocumentChecked: true, observedDni: pending.dni
  }, recovered);
  assert.equal(issued.status, 200);
  const { token } = await issued.json();
  const completed = await call('/recovery/completions', { token, newPassword: 'pending-permanent-password' });
  assert.equal(completed.status, 204);
  assert.equal(await completed.text(), '');
  await close();
  const before = await run(dir, ['status']);
  assert.deepEqual(await recover('synthetic-refused-password'), fail('Sole administrator recovery refused.'));
  assert.deepEqual(await run(dir, ['status']), before);
  await open();
  assert.ok(await login('recovered-permanent-password'));
});

test('concurrent bootstrap creates exactly one administrator and audit', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-operator-race-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(await run(dir, ['migrate']), ok('{"migrated":true}'));
  const results = await Promise.all([
    run(dir, ['bootstrap'], JSON.stringify(account)),
    run(dir, ['bootstrap'], JSON.stringify({ ...account, email: 'second@example.test' }))
  ]);
  const sorted = results.sort((a, b) => a.code - b.code);
  assertCreated(sorted[0]);
  assert.deepEqual(sorted[1], fail('An administrator already exists.'));
  assert.deepEqual(await run(dir, ['status']), ok(status(1, 1, 1)));
});
