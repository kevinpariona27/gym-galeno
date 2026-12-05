import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const json = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('operator and tests consume the built public DB boundary with fresh-build prerequisites', () => {
  const db = json('packages/db/package.json');
  assert.equal(db.exports?.['.']?.import, './dist/index.js');
  assert.equal(db.exports['.'].types, './dist/index.d.ts');
  const api = json('apps/api/tsconfig.json');
  assert.ok(api.references?.some(ref => ref.path === '../../packages/db'));
  const root = json('package.json');
  assert.equal(root.scripts.pretest, 'npm run build');
  assert.equal(root.scripts.pretypecheck, 'tsc -b packages/db --pretty false');
  for (const file of ['scripts/identity-operator.mjs', 'tests/local-operator.test.mjs']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.ok(!source.includes('../packages/db/src/index.ts'), `${file} must not require Node TypeScript stripping`);
    assert.match(source, /@gym\/db/);
  }
});
