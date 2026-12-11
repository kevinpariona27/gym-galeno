import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { launchBrowser } from './fixtures/browser-cdp.mjs';
import { buildWebApp, startE2eStack } from './fixtures/e2e-stack.mjs';

const admin = { name: 'Admin de prueba', dni: '00000001', email: 'admin@example.test', password: 'synthetic-temporary-password' };
const member = { name: 'Socio de prueba', dni: '00000002', phone: '5550101', emergencyContact: { name: 'Contacto', phone: '5550102' }, registrationConsent: true };
const password = 'synthetic-original-password';
const nextPassword = 'synthetic-replacement-password';
const accountButton = { role: 'button', name: 'Mi cuenta' };
const signInButton = { role: 'button', name: 'Iniciar sesión' };

test('A105 staff and members manage sessions and change a password from their own account', { timeout: 75_000 }, async t => {
  const out = mkdtempSync(join(tmpdir(), 'gym-sessions-web-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  await buildWebApp(out);
  const stack = await startE2eStack(out, admin);
  t.after(() => stack.stop());
  const browser = await launchBrowser();
  t.after(() => browser.close());

  const open = async (path, mobile = false) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setViewport(mobile ? { width: 390, height: 844, mobile: true } : { width: 1280, height: 900, mobile: false });
    await page.goto(stack.webUrl + path);
    return page;
  };
  async function signIn(page, label, name, secret) {
    await page.fill({ label }, name);
    await page.fill({ label: 'Contraseña' }, secret);
    await page.click(signInButton);
  }
  const staff = await open('/staff');
  await signIn(staff, 'Correo', admin.email, admin.password);
  await staff.waitForText('Elige tu contraseña');
  assert.equal(await staff.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Mi cuenta')), false);
  await staff.fill({ label: 'Contraseña temporal' }, admin.password);
  await staff.fill({ label: 'Contraseña nueva' }, password);
  await staff.click({ role: 'button', name: 'Cambiar contraseña' });
  await staff.waitForText('Contraseña cambiada. Inicia sesión con la nueva.');
  await signIn(staff, 'Correo', admin.email, password);
  await staff.waitForLocator(accountButton);

  const code = await staff.evaluate(async profile => {
    const post = async (path, body) => {
      const response = await fetch('/api/v1' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) throw Error('Synthetic member setup failed: ' + response.status);
      return response.status === 204 ? null : response.json();
    };
    const { id } = await post('/members', profile);
    return (await post('/members/' + id + '/activation', { originalDocumentChecked: true })).code;
  }, member);
  const staffOther = await open('/staff');
  await signIn(staffOther, 'Correo', admin.email, password);
  await staffOther.waitForLocator(accountButton);

  const current = await open('/socios', true);
  const activation = await current.evaluate(async input => (await fetch('/api/v1/activation', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input)
  })).status, { dni: member.dni, code, password });
  assert.equal(activation, 204);
  await signIn(current, 'DNI', member.dni, password);
  const other = await open('/socios', true);
  await signIn(other, 'DNI', member.dni, password);
  await other.waitForLocator(accountButton);

  async function revokeAnother(page, label) {
    await page.click(accountButton);
    const dialog = { role: 'dialog', name: 'Mi cuenta' };
    await page.waitForLocator(dialog);
    await page.waitForText('Sesión actual');
    const details = await page.evaluate(() => ({
      times: [...document.querySelectorAll('[role="dialog"] time')].map(time => time.dateTime),
      current: [...document.querySelectorAll('[role="dialog"] li')].filter(li => li.textContent.includes('Sesión actual')).length,
      canCloseCurrent: [...document.querySelectorAll('[role="dialog"] li')].find(li => li.textContent.includes('Sesión actual')).querySelector('button') !== null
    }));
    assert.equal(details.times.length, 2);
    assert.ok(details.times.every(instant => Number.isFinite(Date.parse(instant))));
    assert.equal(details.current, 1);
    assert.equal(details.canCloseCurrent, false);
    await page.assertNoOverflow(label);
    await page.click({ role: 'button', name: 'Cerrar esta sesión' });
    await page.click({ role: 'button', name: 'Cancelar' });
    await page.click({ role: 'button', name: 'Cerrar esta sesión' });
    await page.click({ role: 'button', name: 'Confirmar cierre' });
    await page.waitForText('Cerraste la otra sesión.');
    assert.equal(await page.evaluate(() => document.querySelectorAll('[role="dialog"] time').length), 1);
  }
  await revokeAnother(current, 'member account mobile');
  await other.click(accountButton);
  await other.waitForText('Tu sesión terminó. Inicia sesión otra vez.');
  await revokeAnother(staff, 'staff account desktop');
  await staffOther.click(accountButton);
  await staffOther.waitForText('Tu sesión terminó. Inicia sesión otra vez.');

  await current.fill({ label: 'Contraseña actual' }, password);
  await current.fill({ label: 'Contraseña nueva' }, nextPassword);
  await current.click({ role: 'button', name: 'Cambiar contraseña' });
  await current.waitForText('Contraseña cambiada. Inicia sesión con la nueva.');
  await signIn(current, 'DNI', member.dni, nextPassword);
  await current.waitForLocator(accountButton);
  assert.equal(await staff.evaluate(async () => (await fetch('/api/v1/sessions/current')).status), 200);
});
