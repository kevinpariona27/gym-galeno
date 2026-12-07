import assert from 'node:assert/strict';
import test from 'node:test';
import { gramsFromKilos, kilosFromGrams } from '../apps/web/src/weight.ts';

test('A89 weight typed in kilos is saved as exact whole grams', () => {
  for (const [typed, grams] of [['0', 0], ['40', 40000], ['2.5', 2500], ['1.25', 1250], ['1.005', 1005], ['8.2', 8200], ['10000', 10000000]]) {
    assert.equal(gramsFromKilos(typed), grams);
    assert.equal(kilosFromGrams(grams), Number(typed));
  }
});

test('A89 an empty or too precise weight never becomes a valid one', () => {
  assert.ok(Number.isNaN(gramsFromKilos('')));
  assert.equal(Number.isInteger(gramsFromKilos('2.5005')), false);
  assert.equal(Number.isInteger(gramsFromKilos('2.5000000001')), false);
});
