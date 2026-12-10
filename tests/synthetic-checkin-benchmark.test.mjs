import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const run = (...args) => spawnSync(process.execPath, ['scripts/synthetic-checkin-benchmark.mjs', ...args],
  { encoding: 'utf8', timeout: 180000 });

test('help and invalid arguments are bounded', () => {
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--smoke/);
  assert.equal(help.stderr, '');
  for (const args of [['--smoke', '--help'], ['https://example.test'], ['--unknown'], ['file'], ['--smoke', 'x']]) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /invalid/i);
  }
});

test('smoke completes real bounded QR and DNI flows', () => {
  const result = run('--smoke');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  assert.match(report.scope, /local simulator/);
  assert.equal(report.runs.length, 1);
  const measured = report.runs[0];
  assert.equal(measured.count, 10);
  assert.equal(measured.errors, 0);
  assert.equal(measured.peak, 5);
  assert.equal(measured.methods.qr.count, 5);
  assert.equal(measured.methods.dni.count, 5);
  assert.equal(measured.warmup, 5);
  assert.equal(measured.attendanceVerified, true);
  assert.deepEqual(measured.statuses, { 'qr:200': 5, 'dni:200': 5, 'photo:200': 5, 'confirm:201': 10 });
  assert.match(report.throughputDenominator, /excludes QR issuance and warm-up/);
  assert.ok(measured.methods.qr.p95 >= 0);
  assert.ok(measured.methods.dni.p95 >= 0);
  assert.equal(measured.serverFlow.count, measured.count);
  assert.ok(measured.serverFlow.p95 > 0);
  assert.equal(measured.serverMethods.qr.count, 5);
  assert.equal(measured.serverMethods.dni.count, 5);
  assert.match(report.serverTimingScope, /excludes browser, network/);
});
