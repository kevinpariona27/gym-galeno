import test from 'node:test';
import assert from 'node:assert/strict';
import { format } from 'node:util';
import { createLocalWorkerAlertsFixture, LATENCY_THRESHOLD_MS } from './fixtures/local-worker-alerts.mjs';

const sentinels = {
  identifier: 'SYNTHETIC-PRIVATE-IDENTIFIER',
  query: 'SYNTHETIC-PRIVATE-QUERY',
  body: '00000000',
  header: 'SYNTHETIC-PRIVATE-HEADER',
  cookie: '0123456789abcdef'.repeat(4),
  exception: 'SYNTHETIC-PRIVATE-EXCEPTION'
};
const privatePath = `/api/v1/staff/${sentinels.identifier}/assisted-recovery`;
const query = `private-query=${sentinels.query}`;

function clock() {
  let value = 1000;
  return { now: () => value, advance: ms => { value += ms; } };
}

function request(path, method = 'GET') {
  return new Request(`http://fixture.invalid${path}?${query}`, {
    method,
    headers: { cookie: `session=${sentinels.cookie}`, 'x-private-header': sentinels.header,
      ...(method === 'GET' ? {} : { 'content-type': 'application/json' }) },
    ...(method === 'GET' ? {} : { body: JSON.stringify({ originalDocumentChecked: true, observedDni: sentinels.body }) })
  });
}

function catalogDatabase(time, elapsedMs) {
  const statements = [];
  return { statements, prepare(sql) {
    statements.push(sql);
    return { async all() {
      time.advance(elapsedMs);
      return { results: [
        { code: 'daily', base_price_centimos: 700 },
        { code: 'traveler', base_price_centimos: 3000 },
        { code: 'monthly', base_price_centimos: 7000 }
      ] };
    } };
  } };
}

async function captureConsole(run) {
  const output = [];
  const channels = ['log', 'info', 'warn', 'error', 'debug'];
  const original = channels.map(channel => console[channel]);
  try {
    channels.forEach(channel => { console[channel] = (...args) => output.push({ channel, text: format(...args) }); });
    return { response: await run(), output };
  } finally {
    channels.forEach((channel, index) => { console[channel] = original[index]; });
  }
}

function assertSafe(notifications, output) {
  const observable = JSON.stringify({ notifications, output });
  for (const value of [...Object.values(sentinels), privatePath, '/api/v1/plans', query]) {
    assert.equal(observable.includes(value), false, `observable output contains ${value}`);
  }
}

async function assertCatalog(response, database) {
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).plans.map(({ code, priceCentimos }) => [code, priceCentimos]), [
    ['daily', 700], ['traveler', 3000], ['monthly', 7000], ['quarterly', 18900], ['annual', 67200]
  ]);
  assert.deepEqual(database.statements, ['SELECT code, base_price_centimos FROM membership_catalog_prices']);
}

test('a real Worker error response produces exactly one safe local error notification', async () => {
  const time = clock();
  const statements = [];
  let faults = 0;
  const database = { prepare(sql) {
    statements.push(sql);
    if (statements.length === 1) return { bind() { return { async first() {
      return { id: 'synthetic-admin', name: 'Synthetic', role: 'Admin',
        password_salt: 'synthetic-salt', password_hash: 'synthetic-hash', must_change_password: 0 };
    } }; } };
    time.advance(1);
    faults++;
    throw new Error(sentinels.exception);
  } };
  const fixture = createLocalWorkerAlertsFixture({ now: time.now });
  const input = request(privatePath, 'POST');
  assert.ok(input.url.includes(sentinels.identifier));
  assert.ok(input.url.includes(sentinels.query));
  assert.equal(input.headers.get('x-private-header'), sentinels.header);
  assert.equal(input.headers.get('cookie'), `session=${sentinels.cookie}`);
  assert.equal(await input.clone().text(), JSON.stringify({ originalDocumentChecked: true, observedDni: sentinels.body }));

  const { response, output } = await captureConsole(() => fixture.fetch(input, { DB: database }));
  assert.equal(faults, 1);
  assert.equal(statements.length, 2);
  assert.match(statements[0], /FROM staff_sessions/);
  assert.match(statements[1], /FROM staff WHERE id = \?/);
  assert.equal(response.status, 500);
  assert.equal(await response.text(), '{"code":"internal_error","message":"Request failed."}');
  assert.deepEqual(fixture.notifications, [{ type: 'error' }]);
  assert.deepEqual(output, [{ channel: 'log', text: '{"type":"error"}' }]);
  assertSafe(fixture.notifications, output);
});

test('a separate successful Worker request above the fixture-only threshold produces one safe latency notification', async () => {
  assert.equal(LATENCY_THRESHOLD_MS, 100);
  const time = clock();
  const database = catalogDatabase(time, LATENCY_THRESHOLD_MS + 1);
  const fixture = createLocalWorkerAlertsFixture({ now: time.now });
  const { response, output } = await captureConsole(() => fixture.fetch(request('/api/v1/plans'), { DB: database }));
  await assertCatalog(response, database);
  assert.equal(time.now(), 1101);
  assert.deepEqual(fixture.notifications, [{ type: 'latency' }]);
  assert.deepEqual(output, [{ channel: 'log', text: '{"type":"latency"}' }]);
  assertSafe(fixture.notifications, output);
});

test('separate successful Worker requests below and at the threshold produce no notifications or output', async () => {
  for (const elapsedMs of [LATENCY_THRESHOLD_MS - 1, LATENCY_THRESHOLD_MS]) {
    const time = clock();
    const database = catalogDatabase(time, elapsedMs);
    const fixture = createLocalWorkerAlertsFixture({ now: time.now });
    const { response, output } = await captureConsole(() => fixture.fetch(request('/api/v1/plans'), { DB: database }));
    await assertCatalog(response, database);
    assert.equal(time.now(), 1000 + elapsedMs);
    assert.deepEqual(fixture.notifications, []);
    assert.deepEqual(output, []);
    assertSafe(fixture.notifications, output);
  }
});
