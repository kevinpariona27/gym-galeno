import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const json = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('private workspaces and exact local toolchain', () => {
  const root = json('package.json');
  assert.equal(root.private, true);
  assert.deepEqual(root.workspaces, ['apps/web', 'apps/api', 'packages/db']);
  assert.equal(root.engines.node, '>=22.12.0');
  assert.equal(root.engines.npm, '>=10');
  assert.deepEqual(root.devDependencies, {
    '@babel/parser': '7.29.17',
    '@cloudflare/workers-types': '5.20261203.1',
    '@redocly/cli': '2.87.0',
    esbuild: '0.28.2',
    miniflare: '5.20261201.0-beta',
    typescript: '7.0.2',
    wrangler: '4.171.0'
  });
  for (const [path, name] of [['apps/web', '@gym/web'], ['apps/api', '@gym/api'], ['packages/db', '@gym/db']]) {
    const workspace = json(`${path}/package.json`);
    assert.equal(workspace.name, name);
    assert.equal(workspace.private, true);
  }
  assert.equal(json('apps/api/package.json').dependencies.hono, '4.13.23');
  assert.equal(json('apps/api/package.json').dependencies.zod, '4.6.7');
  assert.equal(json('packages/db/package.json').dependencies['drizzle-orm'], '0.45.4');
});

test('local scripts and TypeScript project references are wired', () => {
  const root = json('package.json');
  assert.deepEqual(root.scripts, {
    pretest: 'npm run build',
    pretypecheck: 'tsc -b packages/db --pretty false',
    test: 'node --test tests/*.test.mjs',
    'pretest:browser': 'npm run build',
    'test:browser': 'node --test --test-concurrency=1 "tests/browser/*.test.mjs"',
    'dev:api': 'node scripts/dev-api.mjs',
    'check:docs': 'node scripts/check-docs.mjs',
    'check:api': 'node scripts/check-api.mjs',
    typecheck: 'tsc --noEmit -p apps/web && tsc --noEmit -p apps/api && tsc --noEmit -p packages/db',
    build: 'tsc -b --pretty false && node scripts/build-api.mjs',
    'wrangler:version': 'wrangler --version'
  });
  const config = json('tsconfig.json');
  assert.deepEqual(config.references.map(ref => ref.path), ['./apps/web', './apps/api', './packages/db']);
  for (const path of ['apps/web', 'apps/api', 'packages/db']) {
    const workspace = json(`${path}/tsconfig.json`);
    assert.equal(workspace.extends, '../../tsconfig.base.json');
    assert.equal(workspace.compilerOptions.composite, true);
    assert.deepEqual(workspace.include, path === 'apps/web' ? ['src/**/*.ts', 'src/**/*.tsx'] : ['src/**/*.ts']);
    assert.equal(workspace.compilerOptions.jsx, path === 'apps/web' ? 'react-jsx' : undefined);
    const source = readFileSync(new URL(`../${path}/src/index.ts`, import.meta.url), 'utf8');
    if (path === 'packages/db') assert.match(source, /export const staff/);
    else if (path === 'apps/api') assert.match(source, /export default app/);
    else assert.match(source, /export\s*\{\s*\}/);
  }
  assert.deepEqual(json('apps/web/package.json').scripts, {
    dev: 'vite --host 127.0.0.1',
    build: 'vite build --outDir dist-pwa',
    preview: 'vite preview --host 127.0.0.1 --outDir dist-pwa'
  });
  const webHtml = readFileSync(new URL('../apps/web/index.html', import.meta.url), 'utf8');
  assert.match(webHtml, /type="module"\s+src="\/src\/main\.tsx"/);
});

test('documentation checker validates current links and baseline coverage', () => {
  const result = spawnSync(process.execPath, ['scripts/check-docs.mjs'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const requirements = readFileSync(new URL('../docs/requirements.md', import.meta.url), 'utf8');
  const count = kind => [...requirements.matchAll(new RegExp(`^\\| ${kind}\\d+ \\|`, 'gm'))].length;
  const [rules, proposals, scenarios] = ['B', 'P', 'A'].map(count);
  assert.ok(rules >= 77 && proposals >= 8 && scenarios >= 58, 'existing documented baseline is present');
  assert.match(result.stdout, new RegExp(`^Definitions: B: ${rules}, P: ${proposals}, A: ${scenarios}; ` +
    `delivery coverage: ${scenarios}; local links: [1-9]\\d*\\r?\\n$`));
});

test('documentation checker rejects missing links, undefined IDs and missing coverage', t => {
  const scratch = mkdtempSync(join(tmpdir(), 'gym-docs-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const files = ['scripts/check-docs.mjs', 'AGENTS.md', 'MEMORY.md', 'README.md', 'docs/requirements.md', 'docs/architecture.md', 'docs/permissions.md', 'docs/delivery-plan.md', 'odd/tasks/local-foundation.md'];
  for (const file of files) {
    const dest = join(scratch, file);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(new URL(`../${file}`, import.meta.url), dest);
  }
  writeFileSync(join(scratch, 'README.md'), '[missing](absent.md)\nB999\n');
  writeFileSync(join(scratch, 'docs/delivery-plan.md'), '| U1 | tooling | none | none |\n');
  const result = spawnSync(process.execPath, [join(scratch, 'scripts/check-docs.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /missing link absent\.md/);
  assert.match(result.stderr, /undefined B999/);
  assert.match(result.stderr, /Missing delivery coverage: A01/);
});
