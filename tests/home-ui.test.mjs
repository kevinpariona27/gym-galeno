import test from 'node:test';
import assert from 'node:assert/strict';
import { planFacts, shortPrice } from '../apps/web/src/home-utils.ts';

const plan = (calendarMonths, listPriceCentimos, priceCentimos, weeklyEntryDays = null) =>
  ({ code: 'monthly', calendarMonths, weeklyEntryDays, listPriceCentimos, priceCentimos });

test('A85 public prices stay exact', () => {
  for (const [centimos, expected] of [[700, 'S/ 7'], [18914, 'S/ 189.14'], [7005, 'S/ 70.05'], [123400, 'S/ 1,234']]) {
    assert.equal(shortPrice(centimos), expected);
  }
});

test('A85 plan details come from the catalog and only real savings are shown', () => {
  assert.deepEqual(planFacts(plan(0, 700, 700)), ['Un día']);
  assert.deepEqual(planFacts(plan(1, 3000, 3000, 3)), ['Un mes', '3 días por semana']);
  assert.deepEqual(planFacts(plan(1, 7000, 7000)), ['Un mes']);
  assert.deepEqual(planFacts(plan(12, 84000, 67200)), ['12 meses', 'Ahorras S/ 168']);
});
