import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const check = file => spawnSync(process.execPath, ['scripts/check-api.mjs', ...(file ? [`tests/fixtures/openapi/${file}`] : [])], { encoding: 'utf8', timeout: 25000 });

test('local validator accepts the contract and a 3.1-only nullable type array', () => {
  for (const fixture of [undefined, 'valid-3.1.json']) {
    const result = check(fixture);
    assert.equal(result.status, 0, `${fixture ?? 'contract'}: ${result.stdout}\n${result.stderr}`);
  }
});

test('local validator rejects invalid structure, version and unresolved references with diagnostics', () => {
  for (const fixture of ['invalid-schema.json', 'invalid-version.json', 'unresolved-ref.json']) {
    const result = check(fixture);
    assert.notEqual(result.status, 0, fixture);
    assert.ok(result.status !== null, `${fixture}: validator timed out or failed to launch`);
    assert.match(result.stdout + result.stderr, /error|invalid|unresolved|resolve/i, fixture);
    assert.doesNotMatch(result.stdout + result.stderr, /not installed/i, fixture);
  }
});
