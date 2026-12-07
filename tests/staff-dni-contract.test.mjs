import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const contract = () => JSON.parse(readFileSync(new URL('../docs/api/identity.openapi.json', import.meta.url), 'utf8'));

test('B77 requires staff DNI at creation and first-admin bootstrap', () => {
  const api = contract();
  const staff = api.components.schemas.StaffCreation;
  assert.ok(staff.required.includes('dni'), 'staff creation must require DNI');
  assert.equal(staff.properties.dni.type, 'string');
  assert.equal(staff.properties.dni.pattern, '^[0-9]{8}$');
  const pattern = new RegExp(staff.properties.dni.pattern);
  assert.equal(pattern.test('00000001'), true);
  for (const invalid of ['1234567', '123456789', '1234567x', '']) {
    assert.equal(pattern.test(invalid), false, `reject ${JSON.stringify(invalid)}`);
  }
  assert.equal(api['x-identity-policy'].staffIdentity.requiredOnCreate, true);
  assert.equal(api['x-identity-policy'].staffIdentity.firstAdminCliRequired, true);
  assert.equal(api['x-identity-policy'].staffIdentity.documentType, 'Peruvian DNI');
  assert.equal(staff.additionalProperties, false);
});

test('technical password policy is specified separately from existing credential input', () => {
  const api = contract();
  const policy = api['x-identity-policy'].password;
  assert.deepEqual(policy, { classification: 'technical choice, not business policy', minLength: 15, maxLength: 128, algorithm: 'PBKDF2-SHA256', iterations: 100000, randomSalt: true });
  for (const name of ['PasswordChange', 'RecoveryCompletion']) {
    const password = api.components.schemas[name].properties.newPassword;
    assert.equal(password.minLength, 15);
    assert.equal(password.maxLength, 128);
  }
  assert.equal(api.components.schemas.StaffLogin.properties.password.minLength, 1);
  assert.equal(api.components.schemas.PasswordChange.properties.currentPassword.minLength, 1);
});

test('staff assisted recovery requires the observed DNI and original document check', () => {
  const api = contract();
  const operation = api.paths['/staff/{staffId}/assisted-recovery'].post;
  const reference = operation.requestBody.content['application/json'].schema.$ref;
  assert.equal(reference, '#/components/schemas/StaffIdentityCheck');
  const check = api.components.schemas.StaffIdentityCheck;
  assert.equal(check.additionalProperties, false);
  assert.deepEqual(check.required, ['originalDocumentChecked', 'observedDni']);
  assert.equal(check.properties.originalDocumentChecked.const, true);
  assert.equal(check.properties.observedDni.pattern, '^[0-9]{8}$');
  assert.match(operation.description, /observed DNI.*staff record/i);
});
