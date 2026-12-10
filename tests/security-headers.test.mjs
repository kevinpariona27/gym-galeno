import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { onRequest } from '../apps/web/functions/api/v1/[[path]].js';
import { migrateIdentity } from '../scripts/local-identity.mjs';

const origin = 'http://127.0.0.1';
const compatibilityDate = '2026-12-04';
const apiCsp = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function assertSecurityHeaders(response) {
  assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
}

test('Worker and Pages API responses enforce the policy on success, denial and errors', async t => {
  const worker = new Miniflare(convertV4MiniflareOptions({
    compatibilityDate, modules: true,
    scriptPath: fileURLToPath(new URL('../apps/api/dist/worker.mjs', import.meta.url)),
    d1Databases: { DB: 'headers-synthetic-db' }
  }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  const direct = request => worker.dispatchFetch(request.url, { method: request.method, headers: request.headers });
  const gateway = request => onRequest({ request, env: { GYM_API: { fetch: direct } } });

  // The unmigrated fixture exercises the existing generic 500 path.
  for (const send of [direct, gateway]) {
    const response = await send(new Request(`${origin}/api/v1/plans`));
    assert.equal(response.status, 500);
    assert.equal((await response.json()).code, 'internal_error');
    assertApiHeaders(response);
  }

  await migrateIdentity(db);
  for (const send of [direct, gateway]) {
    const catalog = await send(new Request(`${origin}/api/v1/plans`));
    assert.equal(catalog.status, 200);
    assertApiHeaders(catalog);
    const denied = await send(new Request(`${origin}/api/v1/plans/monthly/price`, { method: 'PATCH' }));
    assert.equal(denied.status, 401);
    assertApiHeaders(denied);
    const unchanged = await send(new Request(`${origin}/api/v1/plans`));
    assert.deepEqual(await unchanged.json(), await catalog.json());
    const missing = await send(new Request(`${origin}/api/v1/unknown`));
    assert.equal(missing.status, 404);
    assertApiHeaders(missing);
  }
});

test('Pages applies the API policy if the service binding fails', async () => {
  const response = await onRequest({ request: new Request(`${origin}/api/v1/plans`), env: {
    GYM_API: { async fetch() { throw new Error('Synthetic service failure'); } }
  } });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { code: 'internal_error', message: 'Request failed.' });
  assertApiHeaders(response);
});

test('public static responses enforce CSP while allowing the PWA, camera and private photo previews', async t => {
  const assets = new Miniflare(convertV4MiniflareOptions({ compatibilityDate, modules: true,
    script: 'export default { fetch() { return new Response(null, { status: 404 }); } };',
    assets: { directory: fileURLToPath(new URL('../apps/web/public', import.meta.url)) }
  }));
  t.after(() => assets.dispose());
  for (const path of ['/manifest.webmanifest', '/sw.js', '/icon.svg']) {
    const response = await assets.dispatchFetch(`${origin}${path}`);
    assert.equal(response.status, 200);
    assertSecurityHeaders(response);
    assert.equal(response.headers.get('permissions-policy'), 'camera=(self), microphone=(), geolocation=()');
    const csp = response.headers.get('content-security-policy').split('; ');
    for (const directive of ["default-src 'none'", "script-src 'self'", "connect-src 'self'",
      "style-src-elem 'self' 'unsafe-inline'", "style-src-attr 'none'", "img-src 'self' blob:",
      "worker-src 'self'", "manifest-src 'self'", "frame-ancestors 'none'"]) {
      assert.ok(csp.includes(directive), directive);
    }
    await response.body.cancel();
  }
});

function assertApiHeaders(response) {
  assertSecurityHeaders(response);
  assert.equal(response.headers.get('content-security-policy'), apiCsp);
  assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(response.headers.get('cache-control'), 'no-store');
}
