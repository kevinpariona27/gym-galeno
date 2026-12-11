import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const staffAdmin = {
  name: 'Synthetic Admin', email: 'admin@example.test', dni: '00001111', password: 'synthetic-temporary-password'
};
const permanent = 'synthetic-permanent-password';
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const forbidden = { code: 'forbidden', message: 'Financial operation denied.' };

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gym-u4-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migrated = spawnSync(process.execPath, ['scripts/identity-operator.mjs', 'migrate', '--state-dir', dir], {
    encoding: 'utf8'
  });
  assert.deepEqual([migrated.status, migrated.stdout, migrated.stderr], [0, '{"migrated":true}\n', '']);
  let adminId;
  {
    const bootstrapped = spawnSync(process.execPath, ['scripts/identity-operator.mjs', 'bootstrap', '--state-dir', dir], {
      input: JSON.stringify(staffAdmin), encoding: 'utf8'
    });
    assert.equal(bootstrapped.status, 0, bootstrapped.stderr);
    assert.equal(bootstrapped.stderr, '');
    const data = JSON.parse(bootstrapped.stdout);
    assert.equal(data.created, true);
    adminId = data.staffId;
  }
  const bundle = await build({
    stdin: {
      contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
        export default { fetch: (req, env) => createStaffIdentityApp({
          now: () => Date.parse(req.headers.get('test-clock'))
        }).fetch(req, env) };`,
      resolveDir: process.cwd(), loader: 'ts'
    },
    bundle: true, format: 'esm', platform: 'browser', write: false
  });
  worker = new Miniflare(convertV4MiniflareOptions({
    name: 'local-identity', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir
  }));
  const clock = { now: '2026-02-01T04:59:59Z' };
  const request = (path, method = 'GET', body, cookie) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
    method, headers: { 'test-clock': clock.now, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const signIn = async (email, password) => {
    const response = await request('/sessions/staff', 'POST', { email, password });
    assert.equal(response.status, 204);
    return response.headers.get('set-cookie').split(';')[0];
  };
  const temporary = await signIn(staffAdmin.email, staffAdmin.password);
  const changed = await request('/me/password', 'PATCH', {
    currentPassword: staffAdmin.password, newPassword: permanent
  }, temporary);
  assert.equal(changed.status, 204);
  const admin = await signIn(staffAdmin.email, permanent);
  async function createStaff(role, dni) {
    const email = `${role.toLowerCase()}@example.test`;
    const created = await request('/staff', 'POST', { role, dni, email, name: `Synthetic ${role}` }, admin);
    assert.equal(created.status, 201);
    const { staffId } = await created.json();
    const issued = await request(`/staff/${staffId}/assisted-recovery`, 'POST', {
      originalDocumentChecked: true, observedDni: dni
    }, admin);
    assert.equal(issued.status, 200);
    const { token } = await issued.json();
    const completed = await request('/recovery/completions', 'POST', { token, newPassword: permanent });
    assert.equal(completed.status, 204);
    return { id: staffId, cookie: await signIn(email, permanent) };
  }
  async function createMember(dni) {
    const response = await request('/members', 'POST', {
      dni, name: 'Synthetic Member', phone: '5551000', emergencyContact: { name: 'Contact', phone: '5552000' },
      registrationConsent: true
    }, admin);
    assert.equal(response.status, 201);
    return (await response.json()).id;
  }
  const memberSession = async (id, dni) => {
    const issued = await request(`/members/${id}/activation`, 'POST', { originalDocumentChecked: true }, admin);
    assert.equal(issued.status, 200);
    const { code } = await issued.json();
    assert.equal((await request('/activation', 'POST', { dni, code, password: permanent })).status, 204);
    const login = await request('/sessions/member', 'POST', { dni, password: permanent });
    assert.equal(login.status, 204);
    return login.headers.get('set-cookie').split(';')[0];
  };
  async function sale(reception = admin, dni = '00011222') {
    const memberId = await createMember(dni);
    const result = await request('/members/' + memberId + '/memberships', 'POST', {
      plan: 'monthly', paymentDeadline: '2026-01-31'
    }, reception);
    assert.equal(result.status, 201);
    const { id } = await result.json();
    assert.equal(typeof id, 'string');
    return { id, memberId };
  }
  return { request, admin, adminId, createStaff, sale, memberSession, clock };
}

async function expectJson(response, status, body) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), body);
}

const date = '2026-01-31';
const close = `/cash-sessions/${date}/close`;
const conflict = { code: 'financial_conflict', message: 'Financial operation conflicts with current state.' };
const reason = { justification: 'Synthetic operator correction' };
const cash = amountCentimos => ({ paymentId: randomUUID(), amountCentimos, method: 'cash' });
const digital = (method, reference, amountCentimos) => ({ ...cash(amountCentimos), method, reference, fundsVerified: true });

function postWith(request, cookie) {
  return (path, body, actor = cookie) => request(path, 'POST', body, actor);
}

function snapshot(date, openedBy, countedBy, closedBy, countedCentimos, expectedCentimos, yapeCentimos = 0,
  plinCentimos = 0) {
  return { date, openedBy, countedBy, closedBy, countedCentimos, expectedCentimos,
    differenceCentimos: countedCentimos - expectedCentimos, yapeCentimos, plinCentimos };
}

test('cash and verified digital payments are authorized, distinct, partial and duplicate-safe', async t => {
  const { request, admin, adminId, sale, createStaff, memberSession } = await fixture(t);
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const { id, memberId } = await sale(reception.cookie);
  const member = await memberSession(memberId, '00011222');
  const post = postWith(request, admin);
  const pay = `/memberships/${id}/payments`;
  const openInput = { openingFloatCentimos: 5000 };
  const balance = async () => (await request(`/members/${memberId}/balance`, 'GET', undefined, admin)).json();
  const start = await balance();
  await expectJson(await request('/cash-sessions', 'POST', openInput), 401, unauthorized);
  for (const [denied, status, body] of [[trainer.cookie, 403, forbidden], [member, 401, unauthorized]]) {
    await expectJson(await post('/cash-sessions', openInput, denied), status, body);
    await expectJson(await post(close, { countedCentimos: 0 }, denied), status, body);
    await expectJson(await post(pay, cash(100), denied), status, body);
  }
  await expectJson(await post('/cash-sessions', openInput, reception.cookie), 201, { date, openedBy: reception.id });
  await expectJson(await post('/cash-sessions', openInput), 409, conflict);
  const yape = digital('yape', 'synthetic-reference', 1000);
  await expectJson(await post(pay, { ...yape, fundsVerified: false }, reception.cookie), 400, invalid);
  await expectJson(await post(pay, cash(0)), 400, invalid);
  await expectJson(await post(pay, cash(7001)), 409, conflict);
  assert.deepEqual(await balance(), start);
  for (const [payment, actor] of [[cash(4000), reception.cookie], [yape, reception.cookie],
    [digital('plin', yape.reference, 2000), admin]]) {
    await expectJson(await post(pay, payment, actor), 201, { paymentId: payment.paymentId });
    await expectJson(await post(pay, payment, actor), 409, conflict);
    if (payment.method === 'cash') assert.equal((await balance()).outstandingCentimos, 3000);
  }
  await expectJson(await post(pay, digital('yape', yape.reference, 1)), 409, conflict);
  assert.deepEqual(await balance(), { ...start, outstandingCentimos: 0,
    memberships: [{ ...start.memberships[0], paidCentimos: 7000, balanceCentimos: 0 }] });
  await expectJson(await post(close, { countedCentimos: 9000 }), 200,
    snapshot(date, reception.id, adminId, adminId, 9000, 9000, 1000, 2000));
});

for (const difference of [-1001, -1000, 1000, 1001]) {
  test(`blind close threshold: ${difference} céntimos`, async t => {
    const { request, admin, adminId, sale } = await fixture(t);
    const post = postWith(request, admin);
    const { id } = await sale();
    await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201, { date, openedBy: adminId });
    const countedCentimos = 5000 + difference;
    const count = { countedCentimos };
    const expected = snapshot(date, adminId, adminId, adminId, countedCentimos, 5000);
    if (Math.abs(difference) > 1000) {
      await expectJson(await post(close, count), 202, { status: 'justification_required' });
      await expectJson(await post(close, { countedCentimos: 5000, ...reason }), 409, conflict);
      await expectJson(await post(`/memberships/${id}/payments`, cash(10)), 409, conflict);
      await expectJson(await post(close, reason), 200, expected);
    } else {
      await expectJson(await post(close, count), 200, expected);
    }
    await expectJson(await post(close, { ...count, ...reason }), 409, conflict);
  });
}

test('concurrent financial commands have one winner and preserve balances and cash totals', async t => {
  const { request, admin, adminId, sale } = await fixture(t);
  const { id, memberId } = await sale();
  const post = postWith(request, admin);
  const pay = `/memberships/${id}/payments`;
  const balance = async () => (await request(`/members/${memberId}/balance`, 'GET', undefined, admin)).json();
  const start = await balance();
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201, { date, openedBy: adminId });
  const payment = cash(1000);
  const duplicate = await Promise.all([post(pay, payment), post(pay, payment)]);
  assert.deepEqual(duplicate.map(r => r.status).sort(), [201, 409]);
  for (const r of duplicate) await expectJson(r, r.status, r.status === 201 ? { paymentId: payment.paymentId } : conflict);
  assert.deepEqual(await balance(), { ...start, outstandingCentimos: 6000,
    memberships: [{ ...start.memberships[0], paidCentimos: 1000, balanceCentimos: 6000 }] });
  const reverse = `/payments/${payment.paymentId}/reversal`;
  const reversals = await Promise.all([post(reverse, reason), post(reverse, reason)]);
  assert.deepEqual(reversals.map(r => r.status).sort(), [204, 409]);
  for (const r of reversals) {
    if (r.status === 204) assert.deepEqual([r.headers.get('cache-control'), r.headers.get('set-cookie'), await r.text()],
      ['no-store', null, '']);
    else await expectJson(r, 409, conflict);
  }
  assert.deepEqual(await balance(), start);
  const next = cash(1000);
  const [closing, collecting] = await Promise.all([post(close, { countedCentimos: 5000 }), post(pay, next)]);
  assert.equal(closing.status, 200);
  assert.ok([201, 409].includes(collecting.status));
  const won = collecting.status === 201;
  await expectJson(collecting, won ? 201 : 409, won ? { paymentId: next.paymentId } : conflict);
  await expectJson(closing, 200, snapshot(date, adminId, adminId, adminId, 5000, won ? 6000 : 5000));
  assert.deepEqual(await balance(), won ? { ...start, outstandingCentimos: 6000,
    memberships: [{ ...start.memberships[0], paidCentimos: 1000, balanceCentimos: 6000 }] } : start);
});

test('payment ID retries with a changed payload conflict without a second effect', async t => {
  const { request, admin, adminId, sale } = await fixture(t);
  const { id, memberId } = await sale();
  const post = postWith(request, admin);
  const pay = `/memberships/${id}/payments`;
  const balance = async () => (await request(`/members/${memberId}/balance`, 'GET', undefined, admin)).json();
  const start = await balance();
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201,
    { date, openedBy: adminId });

  const payment = cash(1000);
  await expectJson(await post(pay, payment), 201, { paymentId: payment.paymentId });
  await expectJson(await post(pay, payment), 409, conflict);
  await expectJson(await post(pay, { ...payment, amountCentimos: 2000 }), 409, conflict);

  assert.deepEqual(await balance(), { ...start, outstandingCentimos: 6000,
    memberships: [{ ...start.memberships[0], paidCentimos: 1000, balanceCentimos: 6000 }] });
  await expectJson(await post(close, { countedCentimos: 6000 }), 200,
    snapshot(date, adminId, adminId, adminId, 6000, 6000));
});

test('a recorded payment ID cannot collect against a different membership', async t => {
  const { request, admin, adminId, sale } = await fixture(t);
  const first = await sale();
  const second = await sale(admin, '00011333');
  const post = postWith(request, admin);
  const balance = async memberId => {
    const response = await request(`/members/${memberId}/balance`, 'GET', undefined, admin);
    assert.equal(response.status, 200);
    return response.json();
  };
  const firstBefore = await balance(first.memberId);
  const secondBefore = await balance(second.memberId);
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201,
    { date, openedBy: adminId });

  const payment = cash(1000);
  await expectJson(await post(`/memberships/${first.id}/payments`, payment), 201,
    { paymentId: payment.paymentId });
  await expectJson(await post(`/memberships/${second.id}/payments`, payment), 409, conflict);

  assert.deepEqual(await balance(second.memberId), secondBefore);
  assert.deepEqual(await balance(first.memberId), { ...firstBefore, outstandingCentimos: 6000,
    memberships: [{ ...firstBefore.memberships[0], paidCentimos: 1000, balanceCentimos: 6000 }] });
  await expectJson(await post(close, { countedCentimos: 6000 }), 200,
    snapshot(date, adminId, adminId, adminId, 6000, 6000));
});

test('digital reference uniqueness is enforced while another membership still has debt', async t => {
  const { request, admin, adminId, sale } = await fixture(t);
  const first = await sale();
  const second = await sale(admin, '00011333');
  const post = postWith(request, admin);
  const balance = async () => (await request(`/members/${second.memberId}/balance`, 'GET', undefined, admin)).json();
  const start = await balance();
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201, { date, openedBy: adminId });
  const payment = digital('yape', 'shared-reference', 1000);
  await expectJson(await post(`/memberships/${first.id}/payments`, payment), 201, { paymentId: payment.paymentId });
  await expectJson(await post(`/memberships/${second.id}/payments`, digital('yape', payment.reference, 1000)), 409, conflict);
  assert.deepEqual(await balance(), start);
  await expectJson(await post(close, { countedCentimos: 5000 }), 200,
    snapshot(date, adminId, adminId, adminId, 5000, 5000, 1000));
});

test('post-close reversal restores debt immediately and adjusts the next drawer once', async t => {
  const { request, admin, adminId, createStaff, sale, clock } = await fixture(t);
  const reception = await createStaff('Reception', '00002222');
  const { id, memberId } = await sale();
  const post = postWith(request, admin);
  const payment = cash(7000);
  const pay = `/memberships/${id}/payments`;
  const reverse = `/payments/${payment.paymentId}/reversal`;
  const balance = async () => (await request(`/members/${memberId}/balance`, 'GET', undefined, admin)).json();
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 5000 }), 201, { date, openedBy: adminId });
  await expectJson(await post(pay, payment), 201, { paymentId: payment.paymentId });
  await expectJson(await post(close, { countedCentimos: 12000 }, reception.cookie), 200,
    snapshot(date, adminId, reception.id, reception.id, 12000, 12000));
  clock.now = '2026-02-01T05:00:01Z';
  const paid = await balance();
  await expectJson(await post(reverse, reason, reception.cookie), 403, forbidden);
  assert.deepEqual(await balance(), paid);
  const reversed = await post(reverse, reason);
  assert.deepEqual([reversed.status, await reversed.text()], [204, '']);
  assert.deepEqual(await balance(), { ...paid, outstandingCentimos: 7000, overdueCentimos: 7000,
    memberships: [{ ...paid.memberships[0], paidCentimos: 0, balanceCentimos: 7000, overdue: true }] });
  await expectJson(await post(reverse, reason), 409, conflict);
  await expectJson(await post(close, { countedCentimos: 12000 }), 409, conflict);
  const next = '2026-02-01';
  await expectJson(await post('/cash-sessions', { openingFloatCentimos: 10000 }), 201, { date: next, openedBy: adminId });
  await expectJson(await post(`/cash-sessions/${next}/close`, { countedCentimos: 3000 }), 200,
    snapshot(next, adminId, adminId, adminId, 3000, 3000));
});
