import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openCdpBrowser } from '../tests/browser/fixtures/accessibility-cdp.mjs';
import { buildWebApp, createSyntheticPng, startE2eStack } from '../tests/browser/fixtures/e2e-stack.mjs';
const adminSeed = { name: 'Admin Galeno', dni: '00000001', email: 'admin@example.test', password: 'Admin-Temp-Password-01' };
const adminPass = 'Admin-Permanent-Password-01';
const trainerPass = 'Trainer-Permanent-Password-03';
const memberPass = 'Member-Lucia-Password-04';
async function seedStack(stack) {
  async function call(jar, method, path, body, rawBody, contentType) {
    const headers = {};
    if (jar.cookie) headers.cookie = jar.cookie;
    if (contentType) headers['content-type'] = contentType;
    else if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${stack.webUrl}/api/v1${path}`, {
      method, headers, body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined)
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    if (setCookie.length) jar.cookie = setCookie.map(c => c.split(';')[0]).join('; ');
    assert.ok(res.ok, `${method} ${path} failed (${res.status})`);
    return res.status === 204 ? null : res.json();
  }

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());

  const adminJar = {};
  await call(adminJar, 'POST', '/sessions/staff', { email: adminSeed.email, password: adminSeed.password });
  await call(adminJar, 'PATCH', '/me/password', { currentPassword: adminSeed.password, newPassword: adminPass });
  await call(adminJar, 'POST', '/sessions/staff', { email: adminSeed.email, password: adminPass });

  const { staffId: trId } = await call(adminJar, 'POST', '/staff', {
    name: 'Diego Entrenador', dni: '00000003', email: 'entrenador@example.test', role: 'Trainer'
  });
  const { token: trToken } = await call(adminJar, 'POST', `/staff/${trId}/assisted-recovery`, {
    originalDocumentChecked: true, observedDni: '00000003'
  });
  await call({}, 'POST', '/recovery/completions', { token: trToken, newPassword: trainerPass });

  await call(adminJar, 'POST', '/promotions', {
    name: 'Promo Prueba', plan: 'monthly', priceCentimos: 5900, startDate: today, endDate: today
  });
  await call(adminJar, 'POST', '/cash-sessions', { openingFloatCentimos: 5000 });

  const lucia = await call(adminJar, 'POST', '/members', {
    dni: '44556677', name: 'Lucía Quispe', phone: '999111222', registrationConsent: true,
    emergencyContact: { name: 'Rosa Quispe', phone: '999333444' }
  });
  const { code } = await call(adminJar, 'POST', `/members/${lucia.id}/activation`, { originalDocumentChecked: true });
  await call(adminJar, 'PUT', `/members/${lucia.id}/photo`, undefined, createSyntheticPng(16, 16), 'image/png');
  const sold = await call(adminJar, 'POST', `/members/${lucia.id}/memberships`, {
    plan: 'monthly', startDate: today, paymentDeadline: today
  });
  await call(adminJar, 'POST', `/memberships/${sold.id}/payments`, {
    paymentId: crypto.randomUUID(), amountCentimos: 7000, method: 'cash'
  });
  const { checkId } = await call(adminJar, 'POST', '/entry/dni-lookups', { dni: '44556677' });
  await call(adminJar, 'POST', `/entry/checks/${checkId}/confirmation`, { physicalIdentityConfirmed: true });
  const assignment = await call(adminJar, 'GET', `/members/${lucia.id}/trainer-assignment`);
  await call(adminJar, 'PUT', `/members/${lucia.id}/trainer-assignment`, {
    trainerId: trId, expectedRevision: assignment.revision
  });

  const trJar = {};
  await call(trJar, 'POST', '/sessions/staff', { email: 'entrenador@example.test', password: trainerPass });
  const ex1 = (await call(trJar, 'POST', '/exercises', { name: 'Sentadilla', measurementType: 'weight_repetitions' })).id;
  const ex2 = (await call(trJar, 'POST', '/exercises', { name: 'Press de banca', measurementType: 'weight_repetitions' })).id;
  await call(trJar, 'PUT', `/members/${lucia.id}/routine`, {
    name: 'Fuerza A', days: [{ day: 1, exerciseIds: [ex1, ex2] }], templateId: null, expectedActiveId: null
  });

  const memJar = {};
  await call(memJar, 'POST', '/activation', { dni: '44556677', code, password: memberPass });
  await call(memJar, 'POST', '/sessions/member', { dni: '44556677', password: memberPass });
  const workout = await call(memJar, 'POST', '/me/workouts');
  await call(memJar, 'PUT', `/me/workouts/${workout.id}/sets`, {
    expectedRevision: workout.revision,
    sets: [{ exerciseId: ex1, type: 'weight_repetitions', weightGrams: 40000, repetitions: 10 }]
  });
  await call(memJar, 'POST', `/me/workouts/${workout.id}/finish`, { expectedRevision: workout.revision + 1 });
}

test('local synthetic interaction timings', { timeout: 180_000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'gym-perf-web-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await buildWebApp(dir);
  const stack = await startE2eStack(dir, adminSeed);
  t.after(() => stack.stop());
  await seedStack(stack);
  const page = await openCdpBrowser(t);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const results = {};
  async function login(route, selector, user, pass, marker, label) {
    results[label] = [];
    for (let i = 0; i < 5; i++) {
      await page.goto(stack.webUrl + route);
      await page.waitFor(sel => !!document.querySelector(sel), [selector], 'login form');
      const start = performance.now();
      await page.evaluate((sel, user, pass) => {
        const set = (s, v) => { const el = document.querySelector(s); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
        set(sel, user); set('input[type="password"]', pass); document.querySelector('form').requestSubmit();
      }, selector, user, pass);
      await page.waitFor(m => !!document.querySelector(m), [marker], label);
      results[label].push(Math.round((performance.now() - start) * 10) / 10);
      await page.evaluate(async () => { await fetch('/api/v1/sessions/current', { method: 'DELETE' }); });
    }
  }
  await login('/socios', 'input[autocomplete="username"]', '44556677', memberPass, 'output', 'member login to routine');
  await login('/staff', 'input[type="email"]', adminSeed.email, adminPass, 'a[href="/admin"]', 'admin login to summary');
  await login('/staff', 'input[type="email"]', 'entrenador@example.test', trainerPass, 'main button[aria-label="Abrir a Lucía Quispe"]', 'trainer login to assigned member');
  // Admin is authorized to access reception; measure the read-only lookup there.
  await page.goto(stack.webUrl + '/staff');
  await page.waitFor(() => !!document.querySelector('input[type="email"]'));
  await page.evaluate((u, p) => { const set = (s,v) => { const e=document.querySelector(s); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v); e.dispatchEvent(new Event('input',{bubbles:true})); }; set('input[type="email"]',u); set('input[type="password"]',p); document.querySelector('form').requestSubmit(); }, adminSeed.email, adminPass);
  await page.waitFor(() => !!document.querySelector('a[href="/reception"]'));
  results['reception lookup after ready'] = [];
  for (let i=0; i<5; i++) {
    await page.goto(stack.webUrl + '/reception');
    await page.waitFor(() => !!document.querySelector('#rx-dni'));
    const start = performance.now();
    await page.evaluate(() => { const e=document.querySelector('#rx-dni'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'44556677'); e.dispatchEvent(new Event('input',{bubbles:true})); e.form.requestSubmit(); });
    await page.waitFor(() => document.body.innerText.includes('Lucía Quispe'));
    results['reception lookup after ready'].push(Math.round((performance.now()-start)*10)/10);
  }
  console.log('TIMINGS_JSON ' + JSON.stringify(results));
});
