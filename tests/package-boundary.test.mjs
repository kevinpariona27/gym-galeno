import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkApiImports } from '../scripts/check-api-imports.mjs';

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

const apiSource = fileURLToPath(new URL('../apps/api/src/', import.meta.url));
const apiSources = new Map(globSync('**/*.ts', { cwd: apiSource }).sort().map(file => [
  file.replaceAll('\\', '/'),
  readFileSync(join(apiSource, file), 'utf8'),
]));

function withImports(file, imports) {
  return new Map(apiSources).set(file, `${imports}\n${apiSources.get(file)}`);
}

test('API source uses approved interfaces and matches the recorded internal import exceptions', () => {
  const errors = checkApiImports(apiSources);
  assert.deepEqual(errors, [], errors.join('\n'));
});

test('API import check permits same-domain imports and shared platform interfaces', () => {
  const sources = withImports('workout-history.ts', `
    import { registerTrainingRoutines } from './training-routines.js';
    import { type AppEnv as LocalEnv } from './index.js';
    import { apiResponseHeaders } from './response-headers.js';
    import { verifyPassword } from '@gym/db';
    // import { adminGuard } from './memberships.js';
  `);
  assert.deepEqual(checkApiImports(sources), []);
});

test('type references, re-exports and literal dynamic imports also respect the API boundary', () => {
  const sources = withImports('memberships.ts', [
    `import type { WorkoutRow } from './workout-sessions.js';`,
    `type Foreign = import('./workout-sessions.js').WorkoutRow;`,
    `export { dates as entryDates } from './entry-preflight.js';`,
    'const loadEntry = () => import(`./entry-preflight.js`);',
    `import { createStaffIdentityApp } from './index.js';`,
  ].join('\n'));
  const errors = checkApiImports(sources);
  assert.equal(errors.length, 5, errors.join('\n'));
  assert.match(errors[0], /memberships\.ts:1:.*workout-sessions\.ts \(type WorkoutRow\)/);
  assert.match(errors[1], /memberships\.ts:2:.*workout-sessions\.ts \(type WorkoutRow\)/);
  assert.match(errors[2], /memberships\.ts:3:.*entry-preflight\.ts \(dates\)/);
  assert.match(errors[3], /memberships\.ts:4:.*entry-preflight\.ts \(\*\)/);
  assert.match(errors[4], /memberships\.ts:5:.*index\.ts \(createStaffIdentityApp\)/);
});

test('API import check reports the location, target and binding of a new internal dependency', () => {
  const sources = withImports('training-routines.ts', `import { dates } from './entry-preflight.js';`);
  const errors = checkApiImports(sources);
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /^apps\/api\/src\/training-routines\.ts:1:.*entry-preflight\.ts.*dates.*public interface/);
});

test('a recorded exception does not allow another binding from the same file', () => {
  const sources = withImports('workout-sessions.ts', `import { eligibilityReasonSql } from './entry-preflight.js';`);
  const errors = checkApiImports(sources);
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /workout-sessions\.ts:1:.*entry-preflight\.ts.*eligibilityReasonSql/);
});

test('removing an internal import requires removing its stale exception', () => {
  const sources = new Map(apiSources);
  sources.set('workout-sessions.ts', sources.get('workout-sessions.ts').replace(/^import \{ dates \}.*\r?\n/m, ''));
  const errors = checkApiImports(sources);
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /Stale.*workout-sessions\.ts.*entry-preflight\.ts.*dates/);
});
