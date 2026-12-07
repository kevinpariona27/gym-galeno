import assert from 'node:assert/strict';
import test from 'node:test';
import { accessToken, explain, parsePercent, paymentArrived, salePrice } from '../apps/web/src/reception-utils.ts';

const monthly = { listPriceCentimos: 7000, fixedDiscountPercent: 0 };
const quarterly = { listPriceCentimos: 21000, fixedDiscountPercent: 10 };
const annual = { listPriceCentimos: 84000, fixedDiscountPercent: 20 };

test('A93 the screen shows the price that the server will book', () => {
  assert.equal(salePrice(monthly, 15), 5950);
  assert.equal(salePrice(quarterly, 15), 17850);
  assert.equal(salePrice(annual, 15), 67200);
  assert.equal(salePrice(quarterly, 0), 18900);
  assert.equal(salePrice({ listPriceCentimos: 3050, fixedDiscountPercent: 0 }, 1), 3020);
});

test('A93 a manual discount is a whole percentage from 1 to 15', () => {
  assert.equal(parsePercent('1'), 1);
  assert.equal(parsePercent(' 15 '), 15);
  for (const text of ['', '0', '16', '7.5', '-3', '1e1', 'diez']) assert.equal(parsePercent(text), null);
});

test('A93 cancelling a plan never makes an unconfirmed payment look recorded', () => {
  const attempt = { periodId: 'p', amountCentimos: 7000, paidBefore: 0 };
  assert.equal(paymentArrived(attempt, [{ id: 'p', paidCentimos: 0, balanceCentimos: 0 }]), false);
  assert.equal(paymentArrived(attempt, [{ id: 'p', paidCentimos: 7000, balanceCentimos: 0 }]), true);
  assert.equal(paymentArrived(attempt, [{ id: 'other', paidCentimos: 7000 }]), false);
});

test('A92 only a staff access key is read from the link', () => {
  const key = `${'a1'.repeat(16)}.${'b2'.repeat(32)}`;
  assert.equal(accessToken(`#${key}`), key);
  for (const hash of ['', '#', key, `#member.${key}`, `#${key}0`, `#${key.toUpperCase()}`]) assert.equal(accessToken(hash), null);
});

test('A92 and A93 refusals say what to do next', () => {
  assert.match(explain('createStaff', { status: 409, code: 'duplicate_email' }), /correo/);
  assert.match(explain('staffAccess', { status: 403, code: 'identity_mismatch' }), /DNI/);
  assert.match(explain('staffAccess', { status: 403, code: 'operator_required' }), /única cuenta de administración/);
  assert.match(explain('newPassword', { status: 401, code: 'invalid_recovery' }), /enlace/);
  assert.match(explain('newPassword', { status: 400, code: 'invalid_request' }), /entre 15 y 128 caracteres/);
  assert.match(explain('reversePayment', { status: 409, code: 'financial_conflict' }), /caja/);
  assert.match(explain('cancelPlan', { status: 409, code: 'conflict' }), /cancelado/);
  for (const task of ['cancelPlan', 'reversePayment']) assert.match(explain(task, null), /pudo/);
});
