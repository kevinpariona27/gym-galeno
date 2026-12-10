import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Pages sends the original API request and Worker response through the service binding', async () => {
  const { onRequest } = await import('../apps/web/functions/api/v1/[[path]].js');
  const photo = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const origin = 'https://gym-preview.example.test';
  const cookie = 'session=synthetic';
  const routes = [
    ['GET', '/plans?test=1', undefined, 200, null],
    ['POST', '/sessions/staff', '{}', 204, 'session=synthetic; Path=/api/v1; Secure; HttpOnly; SameSite=Strict'],
    ['PUT', '/members/fictitious/photo', photo, 204, null],
    ['POST', '/entry/checks/fictitious/photo', undefined, 200, null],
    ['DELETE', '/sessions/current', undefined, 204, 'session=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict'],
    ['PATCH', '/plans/monthly/price', '{}', 403, null]
  ];
  for (const [method, path, body, status, setCookie] of routes) {
    const request = new Request(`${origin}/api/v1${path}`, { method, body, headers: {
      origin: status === 403 ? 'https://unrelated.example.test' : origin, cookie,
      ...(body instanceof Uint8Array ? { 'content-type': 'image/png' } : {})
    } });
    const payload = path.includes('/checks/') ? photo : status === 204 ? null : '{}';
    const headers = { 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}),
      ...(payload === photo ? { 'content-type': 'image/png' } : {}) };
    let calls = 0;
    const response = await onRequest({ request, env: { GYM_API: { async fetch(forwarded) {
      calls++;
      assert.equal(forwarded.url, request.url);
      assert.equal(forwarded.method, method);
      assert.deepEqual([...forwarded.headers], [...request.headers]);
      if (body instanceof Uint8Array) assert.deepEqual(new Uint8Array(await forwarded.arrayBuffer()), body);
      return new Response(payload, { status, headers });
    } } } });
    assert.equal(calls, 1);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('set-cookie'), setCookie);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (payload === photo) {
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), photo);
    }
  }
});

test('only the API namespace invokes Pages Functions', async () => {
  const routes = JSON.parse(await readFile(new URL('../apps/web/public/_routes.json', import.meta.url), 'utf8'));
  assert.deepEqual(routes, { version: 1, include: ['/api/v1', '/api/v1/*'], exclude: [] });
});
