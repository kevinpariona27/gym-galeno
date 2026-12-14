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

async function fixture(t, authenticated = false, instant = '2026-02-01T04:59:59Z', beforePasswordChange) {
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
        export default createStaffIdentityApp({ now: () => Date.parse(${JSON.stringify(instant)}) });`,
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
  if (beforePasswordChange) await beforePasswordChange(request, temporary);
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
  const database = () => worker.getD1Database('DB', 'local-identity');
  return { request, admin, createStaff, createMember, memberSession, seedPriorPayment, database };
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

test('the price editor previews the same centimos that the catalog API saves', async t => {
  const { catalogPricePreview } = await import('../apps/web/src/reception-utils.ts');
  assert.equal(typeof catalogPricePreview, 'function', 'The editor provides a live price preview');
  const { request, admin } = await fixture(t, true);
  let { plans } = await (await request('/plans')).json();
  for (const [code, draft, centimos, affected] of [
    ['monthly', '70,05', 7005, ['monthly', 'quarterly', 'annual']],
    ['monthly', '7505999378950.82', 750599937895082, ['monthly', 'quarterly', 'annual']],
    ['daily', '0.01', 1, ['daily']],
    ['traveler', '29.99', 2999, ['traveler']]
  ]) {
    const preview = catalogPricePreview(plans, code, draft);
    assert.deepEqual(preview.map(row => row.code), affected);
    const saved = await request(`/plans/${code}/price`, 'PATCH', { basePriceCentimos: centimos }, admin);
    assert.equal(saved.status, 200);
    const next = (await saved.json()).plans;
    for (const row of preview) {
      const previous = plans.find(plan => plan.code === row.code);
      const current = next.find(plan => plan.code === row.code);
      assert.equal(row.previousCentimos, previous.priceCentimos);
      assert.equal(row.nextCentimos, current.priceCentimos, row.code);
      assert.equal(row.fixedDiscountPercent, current.fixedDiscountPercent);
    }
    plans = next;
  }
  for (const draft of ['', '0', '70.005', '7505999378950.83']) {
    assert.equal(catalogPricePreview(plans, 'monthly', draft), null);
  }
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
  const { request, admin, createStaff, createMember, memberSession } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const memberDni = '00004444';
  const member = await memberSession(await createMember(memberDni), memberDni);
  const original = await (await request('/plans')).json();
  const change = (body, cookie, code = 'monthly') => request(`/plans/${code}/price`, 'PATCH', body, cookie);
  const input = { basePriceCentimos: 7005 };
  await expectJson(await change(input), 401, unauthorized);
  await expectJson(await change(input, reception), 403, forbidden);
  await expectJson(await change(input, trainer), 403, forbidden);
  await expectJson(await change(input, member), 401, unauthorized);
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

test('expiring plans respect Lima boundaries, continuity and staff-only access', async t => {
  const { request, admin, createMember, createStaff, memberSession, database } =
    await fixture(t, true, '2026-12-12T04:59:59Z', async (request, temporary) => {
      await expectJson(await request('/memberships/expiring', 'GET', undefined, temporary), 403,
        { code: 'password_change_required', message: 'Password change required.' });
    });
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const id = await createMember('00004444');
  const member = await memberSession(id, '00004444');
  const list = cookie => request('/memberships/expiring', 'GET', undefined, cookie);
  const denied = async () => {
    await expectJson(await list(), 401, unauthorized);
    await expectJson(await list(member), 401, unauthorized);
    await expectJson(await list(trainer), 403, forbidden);
  };
  await denied();
  const asOfDate = '2026-12-11';
  const expected = plans => ({ asOfDate, plans, hasMore: false });
  await expectJson(await list(admin), 200, expected([]));
  const db = await database();
  const sale = (memberId, plan, startDate) => request(`/members/${memberId}/memberships`, 'POST',
    { plan, startDate, paymentDeadline: asOfDate }, admin);
  const period = await responseBody(await sale(id, 'monthly', asOfDate), 201);
  const row = { memberId: id, memberName: 'Synthetic Member', planCode: 'monthly', endDateExclusive: '2026-12-18' };
  for (const [start, end, visible] of [
    ['2026-11-11', '2026-12-11', false],
    ['2026-11-19', '2026-12-19', false],
    ['2026-11-12', '2026-12-12', true],
    ['2026-11-18', '2026-12-18', true]
  ]) {
    await db.prepare('UPDATE memberships SET start_date = ?, end_date_exclusive = ? WHERE id = ?')
      .bind(start, end, period.id).run();
    await expectJson(await list(reception), 200, expected(visible ? [{ ...row, endDateExclusive: end }] : []));
  }
  const balance = async () => responseBody(await request(`/members/${id}/balance`, 'GET', undefined, admin), 200);
  const original = await balance();
  await denied();
  assert.deepEqual(await balance(), original);
  const adjacent = await responseBody(await sale(id, 'daily', '2026-12-18'), 201);
  await expectJson(await list(admin), 200, expected([]));
  await responseBody(await request(`/memberships/${adjacent.id}/cancellation`, 'POST',
    { reason: 'Synthetic cancellation' }, admin), 200);
  await expectJson(await list(admin), 200, expected([row]));
  const renewal = await responseBody(await request(`/members/${id}/memberships/renewals`, 'POST',
    { plan: 'daily', paymentDeadline: asOfDate }, admin), 201);
  await expectJson(await list(reception), 200, expected([]));
  await responseBody(await request(`/memberships/${renewal.id}/cancellation`, 'POST',
    { reason: 'Synthetic cancellation' }, admin), 200);
  await responseBody(await sale(id, 'daily', '2026-12-19'), 201);
  await expectJson(await list(reception), 200, expected([row]));
});

test('expiring plans paginate 50 then 1 in exclusive-end and member order', async t => {
  const { request, admin, createStaff, createMember, database } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const asOfDate = '2026-01-31';
  const plans = [];
  for (let i = 0; i < 51; i++) {
    const memberId = await createMember(String(10000000 + i));
    await responseBody(await request(`/members/${memberId}/memberships`, 'POST',
      { plan: 'daily', paymentDeadline: asOfDate }, admin), 201);
    plans.push({ memberId, memberName: 'Synthetic Member', planCode: 'daily', endDateExclusive: '2026-02-01' });
  }
  plans.sort((a, b) => a.memberId < b.memberId ? -1 : 1);
  const last = plans.shift();
  const db = await database();
  await db.prepare("UPDATE memberships SET plan = 'monthly', start_date = '2026-01-02', end_date_exclusive = '2026-02-02' WHERE member_id = ?")
    .bind(last.memberId).run();
  for (const cookie of [admin, reception]) {
    const list = query => request('/memberships/expiring' + query, 'GET', undefined, cookie);
    await expectJson(await list(''), 200, { asOfDate, plans, hasMore: true });
    await expectJson(await list('?page=2'), 200, {
      asOfDate, plans: [{ ...last, planCode: 'monthly', endDateExclusive: '2026-02-02' }], hasMore: false
    });
    await expectJson(await list('?page=3'), 200, { asOfDate, plans: [], hasMore: false });
    for (const query of ['?page=0', '?page=1.5', '?page=1&page=2']) {
      await expectJson(await list(query), 400, invalid);
    }
  }
});

const promotionUnavailable = { code: 'promotion_unavailable', message: 'Promotion cannot be used for this sale.' };
const promotionInput = {
  name: 'Synthetic promo', plan: 'monthly', priceCentimos: 5500, startDate: '2026-01-31', endDate: '2026-01-31',
  condition: 'Synthetic purchase of S/ 100'
};

test('A80 only Admin creates and ends promotions; Reception lists them; invalid ones are never stored', async t => {
  const { request, admin, createStaff, createMember, memberSession } = await fixture(t, true);
  const reception = await createStaff('Reception', '00002222');
  const trainer = await createStaff('Trainer', '00003333');
  const member = await memberSession(await createMember('00004444'), '00004444');
  const create = (body, cookie) => request('/promotions', 'POST', body, cookie);
  const list = cookie => request('/promotions', 'GET', undefined, cookie);
  for (const cookie of [undefined, member]) {
    await expectJson(await create(promotionInput, cookie), 401, unauthorized);
    await expectJson(await list(cookie), 401, unauthorized);
  }
  for (const cookie of [reception, trainer]) await expectJson(await create(promotionInput, cookie), 403, forbidden);
  await expectJson(await list(trainer), 403, forbidden);
  for (const change of [{ name: ' ' }, { name: 'x'.repeat(81) }, { plan: 'weekly' }, { priceCentimos: 0 }, { priceCentimos: 55.5 },
    { startDate: '2026-02-30' }, { startDate: '2026-02-01' }, { startDate: '2026-01-01', endDate: '2026-01-30' },
    { condition: '' }, { extra: true }]) {
    await expectJson(await create({ ...promotionInput, ...change }, admin), 400, invalid);
  }
  const notCheaper = { code: 'promotion_not_cheaper', message: 'Promotion price must be below the current plan price.' };
  await expectJson(await create({ ...promotionInput, priceCentimos: 7000 }, admin), 409, notCheaper);
  // Quarterly already costs 18900 after its fixed discount, below its 21000 list price.
  await expectJson(await create({ ...promotionInput, plan: 'quarterly', priceCentimos: 18900 }, admin), 409, notCheaper);
  await expectJson(await list(admin), 200, { canManage: true, promotions: [] });

  const { condition: _, ...plain } = promotionInput;
  const later = await responseBody(await create({ ...plain, startDate: '2026-02-01', endDate: '2026-02-10' }, admin), 201);
  assert.deepEqual(later, { ...plain, id: later.id, currency: 'PEN', startDate: '2026-02-01', endDate: '2026-02-10',
    condition: null, status: 'scheduled' });
  const current = await responseBody(await create(promotionInput, admin), 201);
  assert.deepEqual(current, { ...promotionInput, id: current.id, currency: 'PEN', status: 'active' });
  await expectJson(await list(reception), 200, { canManage: false, promotions: [current, later] });

  const end = (id, cookie) => request(`/promotions/${id}/end`, 'POST', undefined, cookie);
  await expectJson(await end(current.id), 401, unauthorized);
  for (const cookie of [reception, trainer]) await expectJson(await end(current.id, cookie), 403, forbidden);
  await expectJson(await list(admin), 200, { canManage: true, promotions: [current, later] });
  assert.equal((await end('unknown', admin)).status, 404);
  assert.equal((await end(later.id, admin)).status, 204);
  assert.equal((await end(later.id, admin)).status, 409);
  await expectJson(await list(admin), 200, { canManage: true, promotions: [current] });
});

test('A81–A84 Reception sells at the promotion price only for new sales while it applies, and sold prices never change', async t => {
  const { request, admin, createStaff, createMember, memberSession, database } = await fixture(t, true);
  const db = await database();
  const reception = await createStaff('Reception', '00002222');
  const id = await createMember('00004444');
  const another = await createMember('00005555');
  const promote = async change => (await responseBody(
    await request('/promotions', 'POST', { ...promotionInput, ...change }, admin), 201)).id;
  const promotionId = await promote({});
  const tomorrow = await promote({ startDate: '2026-02-01', endDate: '2026-02-10' });
  const passed = await promote({ startDate: '2026-01-01' });
  await db.prepare("UPDATE promotions SET end_date = '2026-01-30' WHERE id = ?").bind(passed).run();
  const ended = await promote({});
  assert.equal((await request(`/promotions/${ended}/end`, 'POST', undefined, admin)).status, 204);
  const input = { plan: 'monthly', paymentDeadline: '2026-02-03', promotionId };
  const sell = (body, cookie = reception, memberId = id) => request(`/members/${memberId}/memberships`, 'POST', body, cookie);
  const renew = body => request(`/members/${id}/memberships/renewals`, 'POST', body, reception);
  const stored = async () => (await db.prepare(`SELECT (SELECT count(*) FROM memberships) AS sold,
    (SELECT count(*) FROM membership_promotions) AS linked`).first());

  for (const other of [tomorrow, passed, ended, 'unknown']) {
    await expectJson(await sell({ ...input, promotionId: other }), 409, promotionUnavailable);
  }
  await expectJson(await sell({ ...input, plan: 'traveler' }), 409, promotionUnavailable);
  await expectJson(await sell({ ...input, manualDiscount: { percent: 5, reason: 'Synthetic' } }, admin), 400, invalid);
  await expectJson(await renew(input), 400, invalid);
  assert.deepEqual({ ...await stored() }, { sold: 0, linked: 0 });

  const fields = { plan: 'monthly', listPriceCentimos: 7000, totalCentimos: 5500, promotionName: promotionInput.name };
  await createdMembership(await sell(input), membership(id, { ...fields, startDate: '2026-01-31', endDateExclusive: '2026-02-28' }));
  const newSalesOnly = { code: 'promotion_new_sales_only', message: 'Promotions are for members without a current or scheduled membership.' };
  await expectJson(await sell(input), 409, newSalesOnly);
  // A later start avoids the overlap, but it is still a renewal.
  await expectJson(await sell({ ...input, startDate: '2026-02-28' }), 409, newSalesOnly);
  await expectJson(await renew(input), 400, invalid);
  assert.deepEqual({ ...await stored() }, { sold: 1, linked: 1 });
  const { promotionId: _, ...regular } = input;
  await createdMembership(await renew(regular), membership(id, {
    plan: 'monthly', status: 'scheduled', startDate: '2026-02-28', endDateExclusive: '2026-03-28',
    listPriceCentimos: 7000, totalCentimos: 7000
  }));
  assert.deepEqual({ ...await stored() }, { sold: 2, linked: 1 });

  // The sale happens inside the promotion even though the period starts after it.
  const later = await createMember('00006666');
  const laterFields = { ...fields, status: 'scheduled', startDate: '2026-03-01', endDateExclusive: '2026-04-01' };
  await createdMembership(await sell({ ...input, startDate: '2026-03-01' }, reception, later), membership(later, laterFields));
  await expectJson(await sell(input, reception, later), 409, newSalesOnly);
  // Cancelled or expired memberships do not stop a new sale.
  const { memberships: [scheduled] } = await responseBody(await request(`/members/${later}/balance`, 'GET', undefined, reception), 200);
  assert.equal((await request(`/memberships/${scheduled.id}/cancellation`, 'POST', { reason: 'Synthetic' }, admin)).status, 200);
  const current = { ...fields, startDate: '2026-01-31', endDateExclusive: '2026-02-28' };
  await createdMembership(await sell(input, reception, later), membership(later, current));
  await db.prepare("UPDATE memberships SET start_date = '2025-12-31', end_date_exclusive = '2026-01-31' WHERE member_id = ?").bind(later).run();
  await createdMembership(await sell(input, reception, later), membership(later, current));

  const annual = await promote({ plan: 'annual', priceCentimos: 50000 });
  await createdMembership(await sell({ ...input, plan: 'annual', promotionId: annual }, reception, another), membership(another, {
    plan: 'annual', startDate: '2026-01-31', endDateExclusive: '2027-01-31', listPriceCentimos: 84000,
    fixedDiscountPercent: 20, totalCentimos: 50000, promotionName: promotionInput.name
  }));

  const read = async () => responseBody(await request(`/members/${id}/balance`, 'GET', undefined, reception), 200);
  const before = await read();
  assert.deepEqual(before.memberships.map(row => [row.totalCentimos, row.promotionName]),
    [[5500, promotionInput.name], [7000, undefined]]);
  assert.equal((await request('/plans/monthly/price', 'PATCH', { basePriceCentimos: 5500 }, admin)).status, 200);
  const fresh = await createMember('00007777');
  await expectJson(await sell(input, reception, fresh), 409, promotionUnavailable);
  assert.equal((await request('/plans/monthly/price', 'PATCH', { basePriceCentimos: 7000 }, admin)).status, 200);
  assert.equal((await request(`/promotions/${promotionId}/end`, 'POST', undefined, admin)).status, 204);
  await expectJson(await sell(input, reception, fresh), 409, promotionUnavailable);
  assert.deepEqual(await read(), before);
  assert.deepEqual(await responseBody(await request('/me/balance', 'GET', undefined, await memberSession(id, '00004444')), 200), before);

  const [first] = before.memberships;
  const moved = await responseBody(await request(`/memberships/${first.id}/payment-deadline`, 'PATCH',
    { paymentDeadline: '2026-02-05', reason: 'Synthetic' }, admin), 200);
  assert.deepEqual(moved, { ...first, paymentDeadline: '2026-02-05' });
  const cancelled = await responseBody(await request(`/memberships/${first.id}/cancellation`, 'POST', { reason: 'Synthetic' }, admin), 200);
  assert.equal(cancelled.membership.promotionName, promotionInput.name);
  assert.equal(cancelled.membership.voidedCentimos, 5500);
});
