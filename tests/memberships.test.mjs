import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const staffAdmin = {
  name: 'Synthetic Admin', email: 'admin@example.test', dni: '00001111', password: 'synthetic-temporary-password'
};
const permanent = 'synthetic-permanent-password';
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const forbidden = { code: 'forbidden', message: 'Membership operation denied.' };

async function fixture(t, authenticated = false) {
  const dir = mkdtempSync(join(tmpdir(), 'gym-u3-'));
  let worker;
  t.after(async () => { if (worker) await worker.dispose(); rmSync(dir, { recursive: true, force: true }); });
  const migrated = spawnSync(process.execPath, ['scripts/identity-operator.mjs', 'migrate', '--state-dir', dir], {
    encoding: 'utf8'
  });
  assert.deepEqual([migrated.status, migrated.stdout, migrated.stderr], [0, '{"migrated":true}\n', '']);
  if (authenticated) {
    const bootstrapped = spawnSync(process.execPath, ['scripts/identity-operator.mjs', 'bootstrap', '--state-dir', dir], {
      input: JSON.stringify(staffAdmin), encoding: 'utf8'
    });
    assert.equal(bootstrapped.status, 0, bootstrapped.stderr);
    assert.equal(bootstrapped.stderr, '');
    assert.equal(JSON.parse(bootstrapped.stdout).created, true);
  }
  const bundle = await build({
    stdin: {
      contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
        export default createStaffIdentityApp({ now: () => Date.parse('2026-02-01T04:59:59Z') });`,
      resolveDir: process.cwd(), loader: 'ts'
    },
    bundle: true, format: 'esm', platform: 'browser', write: false
  });
  worker = new Miniflare(convertV4MiniflareOptions({
    name: 'local-identity', modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: dir
  }));
  const request = (path, method = 'GET', body, cookie) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!authenticated) return { request };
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
    return signIn(email, permanent);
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
  const seedPriorPayment = async (id, amount) => {
    // U4 owns payment recording; this setup supplies a synthetic partial-balance fixture only.
    const db = await worker.getD1Database('DB', 'local-identity');
    await db.prepare('UPDATE memberships SET paid_centimos = ? WHERE id = ?').bind(amount, id).run();
  };
  return { request, admin, createStaff, createMember, memberSession, seedPriorPayment };
}

async function expectJson(response, status, body) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual(await response.json(), body);
}

const plan = (code, calendarDays, calendarMonths, listPriceCentimos, fixedDiscountPercent, priceCentimos,
  weeklyEntryDays = null) => ({
  code, currency: 'PEN', calendarDays, calendarMonths, weeklyEntryDays,
  listPriceCentimos, fixedDiscountPercent, priceCentimos
});

test('public plan catalog discloses only the five current plan prices and durations', async t => {
  const { request } = await fixture(t);
  const result = await request('/plans');
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('set-cookie'), null);
  assert.deepEqual(await result.json(), { plans: [
    plan('daily', 1, 0, 700, 0, 700),
    plan('traveler', 0, 1, 3000, 0, 3000, 3),
    plan('monthly', 0, 1, 7000, 0, 7000),
    plan('quarterly', 0, 3, 21000, 10, 18900),
    plan('annual', 0, 12, 84000, 20, 67200)
  ] });
});

test('only Admin edits base prices and derived prices round half-up without altering other plans', async t => {
  const { request, admin, createStaff } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const original = await (await request('/plans')).json();
  const change = (body, cookie, code = 'monthly') => request(`/plans/${code}/price`, 'PATCH', body, cookie);
  const input = { basePriceCentimos: 7005 };
  await expectJson(await change(input), 401, unauthorized);
  await expectJson(await change(input, reception), 403, forbidden);
  for (const [code, body] of [['quarterly', input], ['monthly', { basePriceCentimos: 0 }],
    ['monthly', { basePriceCentimos: 12.5 }], ['monthly', { ...input, currency: 'USD' }]]) {
    await expectJson(await change(body, admin, code), 400, invalid);
  }
  await expectJson(await request('/plans'), 200, original);
  const expected = { plans: [
    ...original.plans.slice(0, 2),
    plan('monthly', 0, 1, 7005, 0, 7005),
    plan('quarterly', 0, 3, 21015, 10, 18914),
    plan('annual', 0, 12, 84060, 20, 67248)
  ] };
  await expectJson(await change(input, admin), 200, expected);
  await expectJson(await request('/plans'), 200, expected);
});

async function createdMembership(response, expected) {
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(body, { id: body.id, ...expected });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
}

const membership = (memberId, fields) => ({
  memberId, currency: 'PEN', status: 'active', balanceCentimos: fields.totalCentimos,
  fixedDiscountPercent: 0, appliedDiscountPercent: 0,
  paidCentimos: 0, voidedCentimos: 0, paymentDeadline: '2026-02-03', overdue: false, ...fields
});

const saleConflict = { code: 'conflict', message: 'Membership state changed or periods overlap.' };

async function responseBody(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  return response.json();
}

test('individual balances are private and a price change never rewrites an existing sale', async t => {
  const { request, admin, createStaff, createMember, memberSession } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const id = await createMember('00004444');
  const other = await createMember('00005555');
  const own = await memberSession(id, '00004444');
  const otherCookie = await memberSession(other, '00005555');
  const input = { plan: 'daily', paymentDeadline: '2026-01-30' };
  const sold = await responseBody(await request(`/members/${id}/memberships`, 'POST', input, reception), 201);
  const balance = { memberId: id, currency: 'PEN', outstandingCentimos: 700, overdueCentimos: 700, memberships: [sold] };
  assert.deepEqual(sold, { id: sold.id, ...membership(id, {
    plan: 'daily', startDate: '2026-01-31', endDateExclusive: '2026-02-01',
    listPriceCentimos: 700, totalCentimos: 700, paymentDeadline: '2026-01-30', overdue: true
  }) });
  const staffBalance = `/members/${id}/balance`;
  await expectJson(await request(staffBalance), 401, unauthorized);
  await expectJson(await request(staffBalance, 'GET', undefined, trainer), 403, forbidden);
  await expectJson(await request(staffBalance, 'GET', undefined, otherCookie), 401, unauthorized);
  await expectJson(await request('/me/balance', 'GET', undefined, admin), 401, unauthorized);
  await expectJson(await request('/me/balance', 'GET', undefined, otherCookie), 200, {
    memberId: other, currency: 'PEN', outstandingCentimos: 0, overdueCentimos: 0, memberships: []
  });
  await expectJson(await request('/me/balance', 'GET', undefined, own), 200, balance);
  await expectJson(await request(staffBalance, 'GET', undefined, reception), 200, balance);
  await responseBody(await request('/plans/daily/price', 'PATCH', { basePriceCentimos: 999 }, admin), 200);
  await expectJson(await request(staffBalance, 'GET', undefined, admin), 200, balance);
  const newSale = await responseBody(await request(`/members/${other}/memberships`, 'POST', input, reception), 201);
  assert.equal(newSale.totalCentimos, 999);
});

test('only Admin can change a debt deadline or cancel a membership without undoing payments or renewals', async t => {
  const { request, admin, createStaff, createMember, seedPriorPayment } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const id = await createMember('00004444');
  const input = { plan: 'monthly', paymentDeadline: '2026-01-31' };
  const salePath = `/members/${id}/memberships`;
  const original = await responseBody(await request(salePath, 'POST', input, reception), 201);
  const future = await responseBody(await request(`${salePath}/renewals`, 'POST', input, reception), 201);
  await seedPriorPayment(original.id, 4000);
  const change = (body, cookie) => request(`/memberships/${original.id}/payment-deadline`, 'PATCH', body, cookie);
  const cancel = (body, cookie) => request(`/memberships/${original.id}/cancellation`, 'POST', body, cookie);
  const deadline = { paymentDeadline: '2026-01-30', reason: 'Synthetic deadline correction' };
  const cancellation = { reason: 'Synthetic cancellation' };
  await expectJson(await change(deadline, reception), 403, forbidden);
  await expectJson(await cancel(cancellation, reception), 403, forbidden);
  await expectJson(await change({ paymentDeadline: deadline.paymentDeadline }, admin), 400, invalid);
  await expectJson(await cancel({ reason: ' ' }, admin), 400, invalid);
  const balance = async () => responseBody(await request(`/members/${id}/balance`, 'GET', undefined, admin), 200);
  const unchanged = await balance();
  const prior = { ...original, paidCentimos: 4000, balanceCentimos: 3000 };
  assert.deepEqual(unchanged.memberships, [prior, future]);
  assert.equal(unchanged.overdueCentimos, 0);
  const updated = { ...prior, paymentDeadline: deadline.paymentDeadline, overdue: true };
  assert.deepEqual(await responseBody(await change(deadline, admin), 200), updated);
  assert.equal((await balance()).overdueCentimos, 3000);
  const outcome = await responseBody(await cancel(cancellation, admin), 200);
  const voided = { ...updated, status: 'cancelled', balanceCentimos: 0, voidedCentimos: 3000, overdue: false };
  assert.deepEqual(outcome, {
    membership: voided, cancelledAt: '2026-02-01T04:59:59.000Z', cancelledBy: outcome.cancelledBy,
    reason: cancellation.reason, hasScheduledMemberships: true
  });
  assert.match(outcome.cancelledBy, /^[0-9a-f-]{36}$/);
  const final = { memberId: id, currency: 'PEN', outstandingCentimos: 7000, overdueCentimos: 0, memberships: [voided, future] };
  assert.deepEqual(await balance(), final);
  await expectJson(await cancel(cancellation, admin), 409, saleConflict);
  await expectJson(await change(deadline, admin), 409, saleConflict);
  assert.deepEqual(await balance(), final);
});

test('sales use Lima dates and authorized discounts; renewals append without overlap', async t => {
  const { request, admin, createStaff, createMember } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const id = await createMember('00004444');
  const another = await createMember('00005555');
  const third = await createMember('00006666');
  const fourth = await createMember('00007777');
  const sell = (body, cookie, memberId = id) => request(`/members/${memberId}/memberships`, 'POST', body, cookie);
  const renew = (body, cookie) => request(`/members/${id}/memberships/renewals`, 'POST', body, cookie);
  const input = { plan: 'monthly', paymentDeadline: '2026-02-03' };
  const discount = { percent: 15, reason: 'Synthetic approval' };
  await expectJson(await sell(input), 401, unauthorized);
  await expectJson(await sell(input, trainer), 403, forbidden);
  await expectJson(await sell({ ...input, startDate: '2026-01-30' }, reception), 400, invalid);
  await expectJson(await sell({ ...input, startDate: '2026-01-30' }, admin), 400, invalid);
  await expectJson(await renew({ ...input, startDate: '2026-01-30' }, reception), 400, invalid);
  await expectJson(await sell({ ...input, manualDiscount: discount }, reception), 403, forbidden);
  for (const body of [{ ...input, plan: 'weekly' }, { ...input, startDate: '2026-02-30' },
    { ...input, manualDiscount: { ...discount, percent: 16 } },
    { ...input, manualDiscount: { ...discount, percent: 12.5 } },
    { ...input, manualDiscount: { percent: 15 } }]) {
    await expectJson(await sell(body, admin), 400, invalid);
  }
  await createdMembership(await sell(input, reception), membership(id, {
    plan: 'monthly', startDate: '2026-01-31', endDateExclusive: '2026-02-28',
    listPriceCentimos: 7000, totalCentimos: 7000
  }));
  await expectJson(await sell(input, reception), 409, saleConflict);
  await createdMembership(await renew({ ...input, plan: 'traveler' }, reception), membership(id, {
    plan: 'traveler', status: 'scheduled', startDate: '2026-02-28', endDateExclusive: '2026-03-28',
    listPriceCentimos: 3000, totalCentimos: 3000
  }));
  const manual = { ...input, manualDiscount: discount };
  await createdMembership(await sell({ ...manual, plan: 'annual' }, admin, another), membership(another, {
    plan: 'annual', startDate: '2026-01-31', endDateExclusive: '2027-01-31', listPriceCentimos: 84000,
    fixedDiscountPercent: 20, appliedDiscountPercent: 20, totalCentimos: 67200
  }));
  await createdMembership(await sell({ ...manual, plan: 'quarterly' }, admin, third), membership(third, {
    plan: 'quarterly', startDate: '2026-01-31', endDateExclusive: '2026-04-30', listPriceCentimos: 21000,
    fixedDiscountPercent: 10, appliedDiscountPercent: 15, totalCentimos: 17850
  }));
  await createdMembership(await sell(manual, admin, fourth), membership(fourth, {
    plan: 'monthly', startDate: '2026-01-31', endDateExclusive: '2026-02-28', listPriceCentimos: 7000,
    appliedDiscountPercent: 15, totalCentimos: 5950
  }));
});
