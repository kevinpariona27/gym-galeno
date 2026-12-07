import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardPath, money, errorMessage } from '../apps/web/src/staff-dashboard-utils.ts';

test('explicit roles choose only their own dashboard and reception never sends a range', () => {
  assert.equal(dashboardPath('admin', '', ''), '/api/v1/dashboards/admin');
  assert.equal(dashboardPath('trainer', '2026-12-01', '2026-12-05'), '/api/v1/dashboards/trainer?from=2026-12-01&to=2026-12-05');
  assert.equal(dashboardPath('reception', '2026-12-01', '2026-12-05'), '/api/v1/dashboards/reception');
});
test('money preserves signed centimos and errors distinguish access and password gate', () => {
  assert.equal(money(-3000), '-S/ 30.00');
  assert.equal(money(5), 'S/ 0.05');
  assert.match(errorMessage(403, 'forbidden'), /acceso/i);
  assert.match(errorMessage(403, 'password_change_required'), /cambia tu contraseña/i);
  assert.match(errorMessage(401, ''), /inicia sesión/i);
});
