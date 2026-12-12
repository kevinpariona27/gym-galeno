import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const run = (...args) => spawnSync(process.execPath, ['scripts/synthetic-restore-drill.mjs', ...args], { encoding: 'utf8', timeout: 120000 });

test('fixed synthetic archive restores and matches independently', () => {
  const result = run();
  assert.deepEqual([result.status, result.stderr, result.stdout], [0, '', '{"scope":"fixed synthetic fixture only","archiveVersion":1,"integrity":"sha256 verified","match":true,"counts":{"staff":1,"members":1,"memberships":1,"cashSessions":1,"payments":1,"photos":1}}\n']);
});

test('help describes operator-only synthetic scope', () => {
  const result = run('--help');
  assert.deepEqual([result.status, result.stderr, result.stdout], [0, '', 'Usage: node scripts/synthetic-restore-drill.mjs [--help]\nSynthetic fixed-fixture operator drill only; accepts no state paths or real data.\nNot a production or generic backup/restore tool.\n']);
});

test('rejects a corrupted synthetic archive without a success report', () => {
  // Run the unmodified CLI with a child-only filesystem fault on its fixed fixture.
  const corruptFixture = `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    import { basename } from 'node:path';
    const writeFile = fs.writeFile;
    fs.writeFile = (path, data, ...options) => {
      if (typeof path === 'string' && basename(path) === 'archive.json') {
        const archive = JSON.parse(data);
        archive.payload.rows.members[0].name = 'Corrupted synthetic member';
        data = JSON.stringify(archive);
      }
      return writeFile(path, data, ...options);
    };
    syncBuiltinESMExports();
  `;
  const result = spawnSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(corruptFixture)}`,
    'scripts/synthetic-restore-drill.mjs'
  ], { encoding: 'utf8', timeout: 120000 });
  assert.deepEqual([result.status, result.stdout, result.stderr],
    [1, '', 'Synthetic drill failed: Archive integrity failed\n']);
});

test('all arguments other than help reject before accessing state', t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-drill-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'sentinel'), 'untouched');
  for (const args of [['--unknown'], ['--state-dir', dir], [dir], ['--help', dir], ['--role', 'Admin']]) {
    const result = run(...args);
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', 'Error: arguments are not accepted; use --help.\n']);
    assert.deepEqual(readdirSync(dir), ['sentinel']);
    assert.equal(readFileSync(join(dir, 'sentinel'), 'utf8'), 'untouched');
  }
});
