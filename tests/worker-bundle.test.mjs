import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// npm test's build prerequisite must create the standalone Worker artifact.
test('build emits a standalone Worker with no HTTP bootstrap or implicit DB access', async () => {
  const artifact = new URL('../apps/api/dist/worker.mjs', import.meta.url);
  assert.ok(existsSync(artifact), 'npm run build must emit apps/api/dist/worker.mjs');
  const { default: worker } = await import(artifact.href);
  assert.equal(typeof worker.fetch, 'function');
  const db = { prepare() { throw new Error('Unexpected database access from an unsupported route'); } };
  const response = await worker.fetch(new Request('http://127.0.0.1/api/v1/bootstrap', { method: 'POST' }), { DB: db });
  assert.equal(response.status, 404);
  assert.equal(await response.text(), '404 Not Found');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Set-Cookie'), null);
});
