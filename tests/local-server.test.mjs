import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const server = 'scripts/dev-api.mjs';
const account = { name: 'Synthetic Admin', dni: '00123456', email: 'admin@example.test', password: 'synthetic-password-12345' };
const cli = (dir, command, input = '') => spawnSync(process.execPath, ['scripts/identity-operator.mjs', command, '--state-dir', dir], { input, encoding: 'utf8' });
const run = args => spawnSync(process.execPath, [server, ...args], { encoding: 'utf8' });
const status = '{"migrated":true,"staff":1,"admins":1,"audits":1}\n';

test('server validates arguments before opening state', () => {
  const help = run(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--state-dir/);
  assert.equal(help.stderr, '');
  for (const args of [[], ['--remote'], ['--state-dir', 'absent', '--remote'], ['--state-dir', 'absent', '--state-dir', 'absent'], ['--state-dir', 'absent', '--port', '65536'], ['--state-dir', 'absent', '--port', '-1'], ['--state-dir', 'absent', '--port', '1', '--port', '2']]) {
    const result = run(args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'Invalid arguments.\n');
  }
});

test('server refuses unmigrated state and serves migrated state under shared lock', { timeout: 30000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-local-server-'));
  let child, exited = false, exitCode;
  t.after(async () => {
    if (child && !exited) {
      if (child.connected) child.send({ type: 'shutdown' });
      await new Promise(resolve => child.once('close', resolve));
    }
    if (!child || exitCode === 0) rmSync(dir, { recursive: true, force: true });
  });
  const missing = run(['--state-dir', dir, '--port', '0']);
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /Migration required/);
  const unmigrated = cli(dir, 'status');
  assert.deepEqual([unmigrated.status, unmigrated.stdout, unmigrated.stderr], [0, '{"migrated":false,"staff":0,"admins":0,"audits":0}\n', '']);
  assert.equal(cli(dir, 'migrate').status, 0);
  const created = cli(dir, 'bootstrap', JSON.stringify(account));
  assert.equal(created.status, 0, created.stderr);
  assert.equal(JSON.parse(created.stdout).created, true);
  child = spawn(process.execPath, [server, '--state-dir', dir, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let stderr = '', stdout = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
  const close = new Promise(resolve => child.once('close', code => { exited = true; exitCode = code; resolve(code); }));
  const url = await new Promise((resolve, reject) => {
    child.stdout.on('data', () => { if (stdout.includes('\n')) resolve(stdout.trim()); });
    child.once('error', reject);
    child.once('close', code => reject(new Error(`server exited ${code}: ${stderr}`)));
  });
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const login = await fetch(new URL('/api/v1/sessions/staff', url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: account.email, password: account.password }) });
  assert.equal(login.status, 204);
  assert.match(login.headers.get('set-cookie'), /;\s*Secure/i);
  const unsupported = await fetch(new URL('/api/v1/bootstrap', url), { method: 'POST' });
  assert.equal(unsupported.status, 404);
  assert.equal(unsupported.headers.get('cache-control'), 'no-store');
  const locked = cli(dir, 'status');
  assert.deepEqual([locked.status, locked.stdout, locked.stderr], [1, '', 'Local identity operation failed.\n']);
  child.send({ type: 'shutdown' });
  assert.equal(await close, 0);
  assert.equal(stderr, '');
  assert.equal(stdout, url + '\n');
  const after = cli(dir, 'status');
  assert.deepEqual([after.status, after.stdout, after.stderr], [0, status, '']);
  child = spawn(process.execPath, [server, '--state-dir', dir, '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  exited = false; exitCode = undefined;
  const startupClose = new Promise(resolve => child.once('close', code => { exited = true; exitCode = code; resolve(code); }));
  child.send({ type: 'shutdown' });
  assert.equal(await startupClose, 0);
  const finalStatus = cli(dir, 'status');
  assert.deepEqual([finalStatus.status, finalStatus.stdout, finalStatus.stderr], [0, status, '']);
});
