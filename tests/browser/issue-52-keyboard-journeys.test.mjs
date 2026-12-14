import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openCdpBrowser } from './fixtures/accessibility-cdp.mjs';
import { buildWebApp, startE2eStack } from './fixtures/e2e-stack.mjs';

const admin = {
  name: 'Admin Teclado', dni: '00000001', email: 'admin@example.test', password: 'Admin-Temporary-01'
};
const reception = {
  name: 'Recepción Teclado', dni: '00000002', email: 'reception@example.test', role: 'Reception'
};
const receptionPassword = 'Reception-Keyboard-02';
const member = { name: 'Socia Teclado', dni: '00000004', password: 'Member-Keyboard-04' };

function apiClient(webUrl) {
  let cookie;
  return async (method, path, body) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(webUrl + '/api/v1' + path, {
      method, headers, body: JSON.stringify(body)
    });
    assert.ok(response.ok, `${method} ${path} failed (${response.status})`);
    const session = response.headers.get('set-cookie');
    if (session) cookie = session.split(';')[0];
    return response.status === 204 ? null : response.json();
  };
}

async function activeControl(page) {
  return page.evaluate(() => {
    const control = document.activeElement;
    const label = control.labels?.[0];
    return {
      name: control.getAttribute('aria-label') || (label?.querySelector('span') ?? label)?.innerText.trim()
        || (control.matches('a, button, summary, h1, h2') ? control.innerText.trim() : control.tagName),
      focusVisible: control.matches(':focus-visible')
    };
  });
}

async function tabTo(page, name, maxTabs = 20) {
  const visited = [];
  for (let i = 0; i < maxTabs; i++) {
    await page.pressKey('Tab');
    const focus = await activeControl(page);
    if (focus.name === name) {
      assert.ok(focus.focusVisible, `Expected keyboard focus on "${name}"`);
      return;
    }
    visited.push(focus.name);
  }
  assert.fail(`Tab did not reach "${name}". Visited ${visited.join(' → ')}`);
}

async function enterText(page, text) {
  // Insert text into the input the keyboard reached, through the browser's input pipeline.
  await page.send('Input.insertText', { text });
}

async function setupWorkout(webUrl, adminApi, today) {
  const trainer = { dni: '00000003', name: 'Entrenador Teclado', email: 'trainer@example.test', role: 'Trainer' };
  const { staffId } = await adminApi('POST', '/staff', trainer);
  const { token } = await adminApi('POST', `/staff/${staffId}/assisted-recovery`, {
    originalDocumentChecked: true, observedDni: trainer.dni
  });
  const trainerApi = apiClient(webUrl);
  const trainerPassword = 'Trainer-Keyboard-03';
  await trainerApi('POST', '/recovery/completions', { token, newPassword: trainerPassword });
  await trainerApi('POST', '/sessions/staff', { email: trainer.email, password: trainerPassword });
  const exercise = await trainerApi('POST', '/exercises', {
    name: 'Sentadilla', measurementType: 'weight_repetitions'
  });
  const { id } = await adminApi('POST', '/members', {
    dni: member.dni, name: member.name, phone: '999111222', registrationConsent: true,
    emergencyContact: { name: 'Contacto Teclado', phone: '999333444' }
  });
  const assignment = await adminApi('GET', `/members/${id}/trainer-assignment`);
  await adminApi('PUT', `/members/${id}/trainer-assignment`, { trainerId: staffId, expectedRevision: assignment.revision });
  await trainerApi('PUT', `/members/${id}/routine`, {
    name: 'Rutina Teclado', days: [{ day: 1, exerciseIds: [exercise.id] }], templateId: null, expectedActiveId: null
  });
  const sale = await adminApi('POST', `/members/${id}/memberships`, {
    plan: 'monthly', startDate: today, paymentDeadline: today
  });
  return { memberId: id, saleId: sale.id };
}

test('local keyboard journeys for token recovery, Reception and member workouts', { timeout: 90_000 }, async t => {
  const webOutDir = mkdtempSync(join(tmpdir(), 'gym-keyboard-web-'));
  t.after(() => rmSync(webOutDir, { recursive: true, force: true }));
  await buildWebApp(webOutDir);
  const { webUrl, stop } = await startE2eStack(webOutDir, admin);
  t.after(stop);

  await t.test('the catalog brings the Gym heading into view on a direct link', async t => {
    for (const [route, width] of [['/', 390], ['/inicio', 1280]]) {
      const page = await openCdpBrowser(t);
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width === 390 });
      await page.goto(webUrl + route);
      await page.waitFor(() => !!document.querySelector('#planes li'), [], 'catalog ready without a fragment');
      assert.deepEqual(await page.evaluate(() => [location.hash, scrollY]), ['', 0]);

      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const request = window.fetch.bind(window);
        window.fetch = (input, options) => {
          const response = request(input, options);
          if (new URL(input, location.href).pathname !== '/api/v1/plans') return response;
          return Promise.all([response, new Promise(resolve => { window.releaseCatalog = resolve; })])
            .then(([result]) => result);
        };
      ` });
      await page.goto(`${webUrl}${route}?entry=direct#gym`);
      await page.waitFor(() => typeof window.releaseCatalog === 'function', [], 'catalog response is held');
      assert.equal(await page.evaluate(() => scrollY), 0, 'wait for the catalog before scrolling');
      await page.evaluate(() => window.releaseCatalog());
      await page.waitFor(() => !!document.querySelector('#planes li'), [], 'catalog ready on direct entry');
      await page.waitFor(() => {
        const heading = document.querySelector('#gym-titulo')?.getBoundingClientRect();
        return scrollY > 0 && !!heading && heading.top >= 0 && heading.bottom <= innerHeight;
      }, [], `Gym heading is in view on ${route}#gym`);
      assert.equal(await page.evaluate(() => location.hash), '#gym');
    }
  });

  const adminApi = apiClient(webUrl);
  const adminPassword = 'Admin-Keyboard-01';
  await adminApi('POST', '/sessions/staff', { email: admin.email, password: admin.password });
  await adminApi('PATCH', '/me/password', { currentPassword: admin.password, newPassword: adminPassword });
  await adminApi('POST', '/sessions/staff', { email: admin.email, password: adminPassword });
  const { staffId } = await adminApi('POST', '/staff', reception);
  const { token } = await adminApi('POST', `/staff/${staffId}/assisted-recovery`, {
    originalDocumentChecked: true, observedDni: reception.dni
  });
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());

  await t.test('a token recipient signs in, opens cash, records a payment and closes cash by keyboard', async t => {
    const page = await openCdpBrowser(t);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${webUrl}/clave#${token}`);
    await page.waitFor(() => document.querySelector('h1')?.innerText === 'Crea tu contraseña', [], 'token recovery form');
    assert.equal(await page.evaluate(() => location.hash), '', 'The recovery token should be removed from the URL');

    await tabTo(page, 'Saltar al contenido', 1);
    await page.pressKey('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'contenido-principal');
    await tabTo(page, 'Contraseña nueva', 1);
    await enterText(page, receptionPassword);
    await tabTo(page, 'Repite la contraseña', 1);
    await enterText(page, receptionPassword.slice(0, -1));
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-invalid')), 'true');
    await enterText(page, receptionPassword.slice(-1));
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-invalid')), 'false');
    await tabTo(page, 'Guardar contraseña', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.activeElement.matches('h1') && document.activeElement.innerText === 'Ya puedes entrar',
      [], 'focus on recovery success heading');
    await tabTo(page, 'Iniciar sesión', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => location.pathname === '/staff' && !!document.querySelector('input[type="email"]'), [], 'staff sign-in');
    await tabTo(page, 'Correo');
    await enterText(page, reception.email);
    await tabTo(page, 'Contraseña', 1);
    await enterText(page, receptionPassword);
    await tabTo(page, 'Iniciar sesión', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => location.pathname === '/reception' && document.activeElement.id === 'rx-dni', [], 'Reception landing and DNI focus');
    assert.deepEqual(await page.evaluate(async () => {
      const response = await fetch('/api/v1/sessions/current');
      const { role, name } = await response.json();
      return { role, name };
    }), { role: 'Reception', name: reception.name });

    await tabTo(page, 'Caja del día: abrir o cerrar');
    await page.pressKey('Enter');
    await tabTo(page, 'Efectivo en caja ahora, en soles', 1);
    await enterText(page, '50');
    await tabTo(page, 'Abrir caja', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Caja abierta. Ya puedes cobrar.'), [], 'cash opening success');

    await tabTo(page, 'Caja del día: abrir o cerrar');
    await page.pressKey('Enter');
    const { memberId, saleId } = await setupWorkout(webUrl, adminApi, today);
    await tabTo(page, 'DNI del socio');
    await enterText(page, member.dni);
    await tabTo(page, 'Buscar socio', 1);
    await page.pressKey('Enter');
    await page.waitFor(name => document.querySelector('main h1')?.innerText === name, [member.name], 'DNI lookup result');
    await page.waitFor(() => [...document.querySelectorAll('label')].some(label =>
      label.querySelector('span')?.innerText === 'Monto en soles' && label.querySelector('input')), [], 'cash payment form');
    await tabTo(page, 'Monto en soles');
    assert.equal(await page.evaluate(() => document.activeElement.value), '70.00');
    const selectAll = { key: 'a', code: 'KeyA', modifiers: process.platform === 'darwin' ? 4 : 2,
      windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 };
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...selectAll });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...selectAll });
    await enterText(page, '70');
    assert.equal(await page.evaluate(() => document.activeElement.value), '70');
    await tabTo(page, 'Cobrar S/ 70.00');
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Cobraste S/ 70.00. Medio de pago: Efectivo.') &&
      document.body.innerText.includes('Este socio no debe nada.'), [], 'cash payment confirmation and refreshed balance');
    const { payments } = await adminApi('GET', `/memberships/${saleId}/payments`);
    assert.deepEqual(payments.map(({ amountCentimos, method, recordedBy, reversal }) =>
      ({ amountCentimos, method, recordedBy, reversal })),
    [{ amountCentimos: 7000, method: 'cash', recordedBy: staffId, reversal: null }]);

    const { checkId } = await adminApi('POST', '/entry/dni-lookups', { dni: member.dni });
    await adminApi('POST', `/entry/checks/${checkId}/confirmation`, { physicalIdentityConfirmed: true });
    const { code } = await adminApi('POST', `/members/${memberId}/activation`, { originalDocumentChecked: true });
    await apiClient(webUrl)('POST', '/activation', { dni: member.dni, code, password: member.password });

    await tabTo(page, 'Caja del día: abrir o cerrar');
    await page.pressKey('Enter');
    await tabTo(page, 'Efectivo contado, en soles');
    await enterText(page, '12');
    await tabTo(page, 'Cerrar caja', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => !!document.querySelector('[role="dialog"]'), [], 'cash confirmation');
    assert.equal((await activeControl(page)).name, 'Cancelar');
    assert.equal(await page.evaluate(() => document.body.innerText.includes('Esperado')), false);
    await tabTo(page, 'Confirmar conteo', 1);
    await tabTo(page, 'Cancelar', 1);
    await page.pressKey('Escape');
    await page.waitFor(() => !document.querySelector('[role="dialog"]') && document.activeElement.innerText === 'Cerrar caja',
      [], 'cash dialog dismissed and trigger focus restored');

    // A different, correct count can still close the same session after cancellation.
    // This would fail if Escape had saved the earlier count and locked it for justification.
    await page.pressKey('Shift+Tab');
    assert.equal((await activeControl(page)).name, 'Efectivo contado, en soles');
    await page.pressKey('End');
    await enterText(page, '0');
    assert.equal(await page.evaluate(() => document.activeElement.value), '120');
    await tabTo(page, 'Cerrar caja', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.querySelector('[role="dialog"]')?.innerText.includes('S/ 120.00'), [], 'corrected cash confirmation');
    await tabTo(page, 'Confirmar conteo', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Caja cerrada.'), [], 'completed blind close');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('dt')].some(term =>
      term.innerText === 'Esperado' && /^S\/\s*120\.00$/.test(term.nextElementSibling.innerText))));
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('dt')].some(term =>
      term.innerText === 'Diferencia' && /^S\/\s*0\.00$/.test(term.nextElementSibling.innerText))));
  });

  await t.test('a used staff recovery link is rejected by keyboard in a fresh browser', async t => {
    const page = await openCdpBrowser(t);
    await page.goto(`${webUrl}/clave#${token}`);
    await page.waitFor(() => document.querySelector('h1')?.innerText === 'Crea tu contraseña', [], 'recovery form');
    assert.equal(await page.evaluate(() => location.hash === ''), true);
    await tabTo(page, 'Contraseña nueva');
    await enterText(page, receptionPassword + '2');
    await tabTo(page, 'Repite la contraseña', 1);
    await enterText(page, receptionPassword + '2');
    await tabTo(page, 'Guardar contraseña', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Este enlace ya se usó o venció. Pide otro a administración.'),
      [], 'used recovery link refusal');
    assert.equal(await page.evaluate(() => document.querySelector('h1')?.innerText), 'Crea tu contraseña');
    assert.equal(await page.evaluate(() => location.hash === ''), true);
  });

  await t.test('an authenticated member saves a set and finishes a workout by keyboard', async t => {
    const page = await openCdpBrowser(t);
    await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await page.goto(`${webUrl}/socios`);
    await page.waitFor(() => !!document.querySelector('input[autocomplete="username"]'), [], 'member sign-in');
    await tabTo(page, 'Saltar al contenido', 1);
    await page.pressKey('Enter');
    await tabTo(page, 'DNI', 1);
    await enterText(page, member.dni);
    await tabTo(page, 'Contraseña', 1);
    await enterText(page, member.password);
    await tabTo(page, 'Iniciar sesión', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Rutina Teclado'), [], 'member routine');
    await tabTo(page, 'Empezar o continuar entrenamiento');
    await page.pressKey('Enter');
    await page.waitFor(() => document.activeElement.id === 'workout-title', [], 'focus on workout heading');
    assert.equal(await page.evaluate(() => document.querySelector('[aria-labelledby="workout-title"]')
      ?.previousElementSibling?.querySelector('h2')?.innerText), 'Descanso entre series',
    'Opening the workout must not insert the editor above the rest timer');
    await tabTo(page, 'Volver a cargar', 1);
    await tabTo(page, 'Agregar serie a Sentadilla', 1);
    await page.pressKey('Enter');
    await tabTo(page, 'Quitar serie 1 de Sentadilla', 1);
    await tabTo(page, 'Peso (kg)', 1);
    await enterText(page, '22.5');
    await tabTo(page, 'Repeticiones', 1);
    await enterText(page, '10');
    await tabTo(page, 'Guardar series', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Cambios guardados.') &&
      [...document.querySelectorAll('[aria-labelledby="workout-title"] button')]
        .some(button => button.innerText === 'Terminar entrenamiento' && !button.disabled), [], 'saved workout set');
    await tabTo(page, 'Terminar entrenamiento', 1);
    await page.pressKey('Enter');
    await page.waitFor(() => document.body.innerText.includes('Entrenamiento terminado.'), [], 'finished workout');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[aria-labelledby="workout-title"] input[type="number"]')].map(input => input.value)), ['22.5', '10']);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('[aria-labelledby="workout-title"] button')]
      .some(button => button.innerText === 'Terminar entrenamiento')), false);

    await tabTo(page, 'Buscar');
    await page.pressKey('Enter');
    await page.waitFor(() => [...document.querySelectorAll('button')].some(button =>
      button.innerText === 'Ver detalle' && !button.disabled), [], 'saved workout is listed in history');
    const detailName = await page.evaluate(() =>
      document.querySelector('button[aria-label^="Ver detalle del día 1,"]')?.getAttribute('aria-label'));
    assert.match(detailName ?? '', /^Ver detalle del día 1, .+/);
    await tabTo(page, detailName);
    await page.pressKey('Enter');
    await page.waitFor(() => document.querySelector('[aria-labelledby="workout-title"] input[type="number"]')?.value === '22.5',
      [], 'history shows the previously saved set');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('[aria-labelledby="workout-title"] input[type="number"]')]
      .map(input => input.value)), ['22.5', '10']);
  });
});
