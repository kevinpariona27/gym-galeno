import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const api = () => JSON.parse(readFileSync(new URL('../docs/api/identity.openapi.json', import.meta.url), 'utf8'));
const operation = (doc, path, method) => doc.paths[path][method];
const schema = (doc, name) => doc.components.schemas[name];

const bodySchema = (op, status) => op.responses[status].content['application/json'].schema.$ref;

test('B1 in-person credential issuance delivers bound expiring secrets safely', () => {
  const doc = api();
  for (const [path, roles, name, target, secret] of [
    ['/members/{memberId}/activation', ['Admin', 'Reception'], 'IssuedActivation', 'memberId', 'code'],
    ['/members/{memberId}/assisted-recovery', ['Admin', 'Reception'], 'IssuedMemberRecovery', 'memberId', 'token'],
    ['/staff/{staffId}/assisted-recovery', ['Admin'], 'IssuedStaffRecovery', 'staffId', 'token']
  ]) {
    const op = operation(doc, path, 'post');
    assert.ok(op.responses['200']?.content, `${path} must return a credential body`);
    assert.deepEqual(op['x-authorization'].roles, roles);
    assert.match(op['x-authorization'].scope, /identified in person/i);
    assert.equal(bodySchema(op, '200'), `#/components/schemas/${name}`);
    const s = schema(doc, name);
    assert.equal(s.additionalProperties, false);
    assert.deepEqual(s.required, secret === 'code' ? [target, 'dni', secret, 'expiresAt'] : [target, secret, 'expiresAt']);
    if (secret === 'code') assert.equal(s.properties.dni.pattern, '^[0-9]{8}$');
    assert.equal(s.properties[target].type, 'string');
    assert.equal(s.properties[secret].type, 'string');
    assert.equal(s.properties[secret].minLength, secret === 'code' ? 8 : 1);
    if (secret === 'code') assert.equal(s.properties.code.maxLength, 8);
    assert.equal(s.properties.expiresAt.format, 'date-time');
    assert.equal(op.responses['200'].headers['Cache-Control'].schema.const, 'no-store');
    assert.match(op.description, /only hashes.*stored/i);
    assert.match(op.description, /never log/i);
  }
});

test('B2 created staff can be identified and complete first credential setup', () => {
  const doc = api();
  const staff = operation(doc, '/staff', 'post');
  assert.equal(bodySchema(staff, '201'), '#/components/schemas/StaffCreated');
  assert.deepEqual(schema(doc, 'StaffCreated').required, ['staffId']);
  assert.equal(schema(doc, 'StaffCreated').properties.staffId.type, 'string');
  assert.match(staff.description, /assisted-recovery.*recovery\/completions/i);
  assert.match(operation(doc, '/staff/{staffId}/assisted-recovery', 'post').description, /first.*password/i);
  assert.deepEqual(operation(doc, '/staff/{staffId}/assisted-recovery', 'post')['x-authorization'].roles, ['Admin']);
});

test('B3 authenticated current-email verification closes recovery prerequisite', () => {
  const doc = api();
  const request = operation(doc, '/me/email-verification/requests', 'post');
  const confirm = operation(doc, '/me/email-verification/completions', 'post');
  assert.ok(request && confirm, 'own email verification request and completion must exist');
  for (const op of [request, confirm]) {
    assert.deepEqual(op.security, [{ sessionCookie: [] }]);
    assert.deepEqual(op['x-authorization'].roles, ['Admin', 'Reception', 'Trainer', 'Member']);
    assert.match(op['x-authorization'].scope, /own.*current email/i);
    assert.ok(op['x-traceability'].rules.includes('B24'));
    assert.ok(op['x-traceability'].acceptance.includes('A17'));
  }
  assert.match(request.responses['202'].description, /identical/i);
  assert.match(request.description, /technical choice.*30 minutes/i);
  assert.match(request.description, /provider.*not.*ready/i);
  assert.equal(confirm.requestBody.content['application/json'].schema.$ref, '#/components/schemas/EmailVerificationCompletion');
  assert.deepEqual(schema(doc, 'EmailVerificationCompletion').required, ['token']);
  assert.match(confirm.description, /invalid, expired, reused or mismatched/i);
  assert.match(confirm.description, /account.*current email/i);
  assert.match(confirm.description, /only.*email.verified/i);
  assert.match(confirm.description, /no.*account or session/i);
});

test('existing schema closure, public route and cookie protections are explicit', () => {
  const doc = api();
  for (const name of ['MemberRegistration', 'MemberProfile', 'ProfileUpdate', 'OwnProfileUpdate', 'MedicalUpdate', 'EmergencyContact', 'DniCorrection', 'StaffCreation']) assert.equal(schema(doc, name).additionalProperties, false, name);
  for (const key of ['medical', 'medicalInformation', 'password', 'passwordHash']) assert.equal(schema(doc, 'MemberProfile').properties[key], undefined);
  assert.equal(schema(doc, 'MemberRegistration').properties.role, undefined);
  for (const name of ['MemberRegistration', 'MemberProfile', 'DniCorrection', 'MemberLogin', 'Activation']) assert.equal(schema(doc, name).properties.dni.pattern, '^[0-9]{8}$');
  const publicRoutes = Object.entries(doc.paths).flatMap(([path, methods]) => Object.entries(methods).filter(([, op]) => op.security.length === 0).map(([method]) => `${method} ${path}`)).sort();
  assert.deepEqual(publicRoutes, ['post /activation', 'post /recovery/completions', 'post /recovery/requests', 'post /sessions/member', 'post /sessions/staff']);
  assert.match(doc.info.description, /cookie transport is a technical design choice/i);
});

test('contract establishes protected registration and required profile fields', () => {
  const doc = api();
  assert.equal(doc.openapi, '3.1.0');
  assert.equal(doc.servers[0].url, '/api/v1');
  assert.deepEqual(operation(doc, '/members', 'post')['x-authorization'].roles, ['Admin', 'Reception']);
  assert.deepEqual(schema(doc, 'MemberRegistration').required, ['name', 'dni', 'phone', 'emergencyContact', 'registrationConsent']);
  assert.deepEqual(schema(doc, 'EmergencyContact').required, ['name', 'phone']);
  assert.ok(!schema(doc, 'EmergencyContact').required.includes('relationship'));
  assert.deepEqual(operation(doc, '/staff', 'post')['x-authorization'].roles, ['Admin']);
  assert.deepEqual(schema(doc, 'StaffCreation').properties.role.enum, ['Admin', 'Reception', 'Trainer']);
  assert.deepEqual(schema(doc, 'MemberRegistration').properties.dni.pattern, '^[0-9]{8}$');
  assert.ok(!schema(doc, 'MemberRegistration').required.includes('email'));
  assert.ok(!schema(doc, 'MemberRegistration').required.includes('birthDate'));
  assert.ok(!schema(doc, 'MemberRegistration').required.includes('photo'));
  assert.ok(!schema(doc, 'MemberRegistration').properties.medicalInformation);
  assert.equal(schema(doc, 'MemberRegistration').properties.registrationConsent.const, true);
  assert.deepEqual(operation(doc, '/members/{memberId}/profile', 'patch')['x-authorization'].roles, ['Admin', 'Reception']);
  assert.ok(!schema(doc, 'ProfileUpdate').properties.dni);
});

test('identity flows specify credentials, expiry, lockout and non-enumeration', () => {
  const doc = api();
  assert.deepEqual(schema(doc, 'MemberLogin').required, ['dni', 'password']);
  assert.deepEqual(schema(doc, 'StaffLogin').required, ['email', 'password']);
  const rules = doc['x-identity-policy'];
  assert.deepEqual(rules.activation, { codeLength: 8, lifetimeHours: 72, singleUse: true, failedAttemptLimit: 5, reissueInvalidates: true });
  assert.deepEqual(rules.recovery, { lifetimeMinutes: 30, singleUse: true, failedAttemptLimit: 5, lockoutMinutes: 15, nonEnumeration: true });
  assert.deepEqual(rules.login, { failedAttemptLimit: 5, lockoutMinutes: 15, nonEnumeration: true });
  assert.match(operation(doc, '/recovery/requests', 'post').responses['202'].description, /identical/i);
  assert.equal(schema(doc, 'Activation').properties.code.minLength, 8);
  assert.equal(schema(doc, 'Activation').properties.code.maxLength, 8);
  assert.deepEqual(operation(doc, '/members/{memberId}/activation', 'post')['x-authorization'].roles, ['Admin', 'Reception']);
  assert.deepEqual(operation(doc, '/members/{memberId}/assisted-recovery', 'post')['x-authorization'].roles, ['Admin', 'Reception']);
  assert.deepEqual(operation(doc, '/staff/{staffId}/assisted-recovery', 'post')['x-authorization'].roles, ['Admin']);
  assert.equal(schema(doc, 'IdentityCheck').properties.originalDocumentChecked.const, true);
  assert.match(operation(doc, '/sessions/member', 'post').description, /unknown DNI and wrong password have identical responses/i);
  assert.match(operation(doc, '/sessions/staff', 'post').description, /unknown email and wrong password have identical responses/i);
  assert.match(operation(doc, '/recovery/requests', 'post').description, /known and unknown email, whether verified or not/i);
  assert.match(operation(doc, '/sessions/staff', 'post').description, /first administrator must change/i);
});

test('member activation acceptance and password schema match identity policy', () => {
  const doc = api();
  const requirements = readFileSync(new URL('../docs/requirements.md', import.meta.url), 'utf8');
  const acceptance = requirements.split('\n').find(line => line.startsWith('| A46 |'));
  assert.match(acceptance, /the fifth failed attempt locks the code; the sixth attempt is rejected even with the correct code/);
  assert.equal(doc['x-identity-policy'].activation.failedAttemptLimit, 5);
  const password = schema(doc, 'Activation').properties.password;
  assert.equal(password.minLength, doc['x-identity-policy'].password.minLength);
  assert.equal(password.maxLength, doc['x-identity-policy'].password.maxLength);
});

test('medical writes require separate consent, audited changes and authorized ownership', () => {
  const doc = api();
  const write = operation(doc, '/members/{memberId}/medical', 'put');
  assert.ok(write, 'medical create/update operation must exist');
  assert.deepEqual(write.security, [{ sessionCookie: [] }]);
  assert.deepEqual(write['x-authorization'].roles, ['Admin', 'Member']);
  assert.match(write['x-authorization'].scope, /Member own only/);
  assert.match(write.description, /trainer and reception.*denied/i);
  assert.match(write.description, /other member.*denied/i);
  assert.match(write.description, /audit.*actor.*member.*timestamp.*changed fields/i);
  assert.match(write.responses['403'].description, /unchanged/i);
  assert.ok(write['x-traceability'].rules.includes('B76'));
  assert.ok(write['x-traceability'].acceptance.includes('A57'));
  const input = write.requestBody.content['application/json'].schema;
  assert.equal(input.$ref, '#/components/schemas/MedicalUpdate');
  assert.equal(write.requestBody.required, true);
  assert.deepEqual(schema(doc, 'MedicalUpdate').required, ['information', 'medicalConsent']);
  assert.equal(schema(doc, 'MedicalUpdate').properties.medicalConsent.const, true);
  assert.match(schema(doc, 'MedicalUpdate').properties.medicalConsent.description, /distinct from registration consent/i);
  assert.equal(write.responses['200'].content['application/json'].schema.$ref, '#/components/schemas/MedicalInformation');
  assert.ok(write.responses['400']);
  assert.ok(write.responses['401']);
});

test('ownership, sensitive data and operator separation are explicit', () => {
  const doc = api();
  const own = operation(doc, '/me/profile', 'patch');
  assert.deepEqual(own['x-authorization'].roles, ['Member']);
  assert.equal(own['x-authorization'].scope, 'own');
  assert.deepEqual(Object.keys(schema(doc, 'OwnProfileUpdate').properties), ['phone', 'email', 'emergencyContact']);
  assert.deepEqual(operation(doc, '/members/{memberId}/dni', 'patch')['x-authorization'].roles, ['Admin']);
  assert.deepEqual(schema(doc, 'DniCorrection').required, ['dni', 'reason']);
  const medical = operation(doc, '/members/{memberId}/medical', 'get')['x-authorization'];
  assert.deepEqual(medical.roles, ['Admin', 'Trainer', 'Member']);
  assert.match(medical.scope, /assigned/);
  assert.match(medical.scope, /own/);
  assert.ok(schema(doc, 'MemberRegistration').properties.registrationConsent);
  assert.ok(schema(doc, 'MedicalInformation').properties.medicalConsent);
  assert.ok(!Object.keys(doc.paths).some(p => /bootstrap|sole.admin/i.test(p)));
  assert.match(doc.info.description, /operator.only/i);
  for (const [path, methods] of Object.entries(doc.paths)) for (const [method, op] of Object.entries(methods)) {
    assert.ok(op['x-authorization'], `${method} ${path} authorization`);
    assert.ok(op['x-traceability'].rules.length && op['x-traceability'].acceptance.length, `${method} ${path} traceability`);
    assert.ok(Array.isArray(op.security), `${method} ${path} security`);
  }
});
