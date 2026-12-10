import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPeriodEnd, explain, limaDate, oldestUnpaid, parseSoles, solesInput } from '../apps/web/src/reception-utils.ts';

const period = (id, startDate, endDateExclusive, balanceCentimos, status = 'active') => ({ id, startDate, endDateExclusive, balanceCentimos, status });

test('typed soles become exact centimos or are refused', () => {
  for (const [text, expected] of [['70', 7000], ['70.5', 7050], ['70,50', 7050], [' 0.29 ', 29], ['1.15', 115], ['0', 0]]) {
    assert.equal(parseSoles(text), expected, text);
  }
  for (const text of ['', '.', '70.', '70.555', '-1', '1e3', '1,000.00', 'S/ 70', '99999999999999999']) assert.equal(parseSoles(text), null, text);
  for (const centimos of [0, 5, 7000, 18900]) assert.equal(parseSoles(solesInput(centimos)), centimos);
});

test('B57 charges default to the oldest unpaid membership', () => {
  const paid = period('paid', '2026-01-01', '2026-02-01', 0, 'expired');
  const old = period('old', '2026-02-01', '2026-03-01', 500, 'expired');
  const recent = period('recent', '2026-12-01', '2027-01-01', 7000);
  assert.equal(oldestUnpaid([recent, paid, old]).id, 'old');
  assert.equal(oldestUnpaid([paid]), undefined);
});

test('B06 a sale continues after the last unfinished, uncancelled period', () => {
  const active = period('a', '2026-12-01', '2027-01-01', 0);
  const scheduled = period('b', '2027-01-01', '2027-02-01', 0, 'scheduled');
  const cancelled = period('c', '2027-02-01', '2027-03-01', 0, 'cancelled');
  const expired = period('d', '2026-01-01', '2026-02-01', 0, 'expired');
  assert.equal(currentPeriodEnd([active, scheduled, cancelled, expired]), '2027-02-01');
  assert.equal(currentPeriodEnd([cancelled, expired]), null);
});

test('business dates follow Lima, not the device', () => {
  assert.equal(limaDate(Date.parse('2026-12-07T04:59:00Z')), '2026-12-06');
  assert.equal(limaDate(Date.parse('2026-12-07T05:00:00Z')), '2026-12-07');
});

test('a payment with no answer stays unconfirmed and directs staff to the payment register', () => {
  assert.match(explain('charge', null), /sigue sin confirmar.*revisa el registro con Administración/i);
  assert.match(explain('charge', { status: 409, code: 'financial_conflict' }), /caja/i);
  assert.match(explain('signIn', { status: 401, code: 'invalid_credentials' }), /correo o contraseña/i);
  assert.match(explain('signIn', { status: 429, code: 'locked' }), /15 minutos/);
  assert.match(explain('sell', { status: 403, code: 'forbidden' }), /no tiene permiso/i);
  assert.match(explain('sell', { status: 500, code: 'internal_error' }), /500/);
});

test('B97 refused promotions say what to do next', () => {
  assert.match(explain('sell', { status: 409, code: 'promotion_unavailable' }), /promoción ya no se puede usar/i);
  assert.match(explain('sell', { status: 409, code: 'promotion_new_sales_only' }), /solo para ventas nuevas/i);
  assert.match(explain('createPromotion', { status: 409, code: 'promotion_not_cheaper' }), /menor que el precio actual/i);
  assert.match(explain('endPromotion', { status: 409, code: 'conflict' }), /ya había terminado/i);
  assert.match(explain('sell', { status: 409, code: 'conflict' }), /precio o los planes/i);
});
