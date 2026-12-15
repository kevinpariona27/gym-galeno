import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openCdpBrowser } from './fixtures/accessibility-cdp.mjs';
import { buildWebApp, createSyntheticPng, startE2eStack } from './fixtures/e2e-stack.mjs';

const adminSeed = {
  name: 'Admin Galeno',
  dni: '00000001',
  email: 'admin@example.test',
  password: 'Admin-Temp-Password-01'
};
const adminPass = 'Admin-Permanent-Password-01';
const trainerPass = 'Trainer-Permanent-Password-03';
const memberPass = 'Member-Lucia-Password-04';

async function assertScreenAccessibility(page, label, { allowMultipleH1 = false } = {}) {
  const report = await page.evaluate(() => {
    const visible = el => {
      if (!el || !el.isConnected) return false;
      if (el.closest('[hidden]')) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter(el => visible(el) || el.classList.contains('sr-only'))
      .map(el => ({ level: Number(el.tagName[1]), text: (el.textContent || '').trim() }));

    const labelMismatches = [...document.querySelectorAll('button, a[href], [role="button"], [role="tab"]')]
      .filter(visible)
      .map(el => {
        const aria = (el.getAttribute('aria-label') || '').trim();
        const visibleText = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!aria || !visibleText) return null;
        const norm = s => s.toLowerCase().replace(/\s+/g, ' ');
        return norm(aria).includes(norm(visibleText)) ? null : { visibleText, aria };
      })
      .filter(Boolean);

    const smallControls = [...document.querySelectorAll('a[href], button, summary, [role="tab"], [role="radio"], [role="checkbox"]')]
      .filter(el => visible(el) && !el.classList.contains('sr-only') && !el.closest('p'))
      .map(el => {
        const hit = (el.matches('[role="radio"], [role="checkbox"]') && el.closest('label')) || el;
        const r = hit.getBoundingClientRect();
        return { text: (hit.textContent || el.getAttribute('aria-label') || '').trim(), w: r.width, h: r.height };
      })
      .filter(item => item.w < 24 || item.h < 24);

    return {
      title: document.title,
      hasSkipLink: !!document.querySelector('a[href="#contenido-principal"]'),
      hasMain: !!document.querySelector('main#contenido-principal'),
      headings,
      labelMismatches,
      smallControls,
      overflow: document.documentElement.scrollWidth > window.innerWidth
    };
  });

  assert.ok(report.title.length > 0, `${label}: missing document title`);
  assert.equal(report.hasSkipLink, true, `${label}: missing skip link`);
  assert.equal(report.hasMain, true, `${label}: missing main#contenido-principal`);
  assert.equal(report.overflow, false, `${label}: horizontal overflow`);
  assert.deepEqual(report.labelMismatches, [], `${label}: label-in-name mismatches`);
  assert.deepEqual(report.smallControls, [], `${label}: controls smaller than 24x24`);

  const h1Count = report.headings.filter(h => h.level === 1).length;
  if (!allowMultipleH1) {
    assert.equal(h1Count, 1, `${label}: expected exactly 1 h1, got ${JSON.stringify(report.headings)}`);
  }
  for (let i = 1; i < report.headings.length; i++) {
    const prev = report.headings[i - 1].level;
    const curr = report.headings[i].level;
    assert.ok(curr <= prev + 1, `${label}: skipped heading level h${prev} -> h${curr}: ${JSON.stringify(report.headings)}`);
  }
}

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

async function tabActivate(page, selector, name = null) {
  for (let i = 0; i < 100; i++) {
    await page.pressKey('Tab');
    const active = await page.evaluate((selector, name) => {
      const element = document.activeElement;
      return element?.matches(selector) && (name === null || element.textContent.trim() === name) && element.matches(':focus-visible');
    }, selector, name);
    if (active) {
      await page.pressKey('Enter');
      return;
    }
  }
  assert.fail(`No visible keyboard focus for ${name ?? selector}`);
}

test('public, member and staff screens satisfy keyboard, heading, landmark and label-in-name invariants', { timeout: 90_000 }, async t => {
  const webOutDir = mkdtempSync(join(tmpdir(), 'gym-a11y-web-'));
  t.after(() => rmSync(webOutDir, { recursive: true, force: true }));
  await buildWebApp(webOutDir);
  const stack = await startE2eStack(webOutDir, adminSeed);
  t.after(() => stack.stop());
  await seedStack(stack);

  const page = await openCdpBrowser(t);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  // 1. Public home: skip link, keyboard mobile menu Sheet + Escape focus return, unique region names
  await page.goto(`${stack.webUrl}/`);
  await page.waitFor(() => document.body.innerText.includes('Hoy toca'), [], 'home load');
  await assertScreenAccessibility(page, 'home-mobile');

  const regionNames = await page.evaluate(() =>
    [...document.querySelectorAll('section[aria-labelledby], [role="region"]')].map(el =>
      el.getAttribute('aria-label') || document.getElementById(el.getAttribute('aria-labelledby') || '')?.textContent?.trim()
    )
  );
  assert.equal(new Set(regionNames).size, regionNames.length, `Duplicate landmark names: ${JSON.stringify(regionNames)}`);

  await page.pressKey('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('href')), '#contenido-principal');
  await page.pressKey('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'contenido-principal');

  await tabActivate(page, 'button[aria-label="Abrir el menú"]');
  await page.waitFor(() => !!document.querySelector('[role="dialog"]'), [], 'mobile sheet');
  await page.pressKey('Escape');
  await page.waitFor(() => !document.querySelector('[role="dialog"]'), [], 'sheet closed');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Abrir el menú');

  await tabActivate(page, 'a[href="/api-docs"]');
  await page.waitFor(() => location.pathname === '/api-docs' && document.querySelector('h1')?.innerText.includes('Catálogo de planes y precios'), [], 'public API reference');
  await tabActivate(page, 'summary', 'Esquema de respuesta');
  await page.waitFor(() => !!document.querySelector('details[open] pre'), [], 'expanded schema');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Esquema de respuesta');
  await page.pressKey('Enter');
  await page.waitFor(() => !document.querySelector('details[open]'), [], 'collapsed schema');

  // 2. Member app: signed-in title, rest timer aria-live, exercise/history accessible names
  await page.goto(`${stack.webUrl}/socios`);
  await page.waitFor(() => !!document.querySelector('input[autocomplete="username"]'), [], 'member login');
  await page.evaluate(async (dni, password) => {
    const set = (sel, val) => {
      const el = document.querySelector(sel);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('input[autocomplete="username"]', dni);
    set('input[autocomplete="current-password"]', password);
    document.querySelector('form').requestSubmit();
  }, '44556677', memberPass);
  await page.waitFor(() => document.body.innerText.includes('Fuerza A'), [], 'member routine');
  assert.equal(await page.evaluate(() => document.title), 'Socios | Gym Galeno');
  assert.equal(await page.evaluate(() => document.querySelector('output')?.getAttribute('aria-live')), 'off');

  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Buscar').click());
  await page.waitFor(() => document.body.innerText.includes('Ver detalle'), [], 'member history');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Ver detalle').click());
  await page.waitFor(() => document.body.innerText.includes('Entrenamiento del día 1'), [], 'member workout detail');
  await assertScreenAccessibility(page, 'member-workout');

  const addLabels = await page.evaluate(() =>
    [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Agregar serie').map(b => b.getAttribute('aria-label'))
  );
  assert.deepEqual(addLabels, ['Agregar serie a Sentadilla', 'Agregar serie a Press de banca']);

  // 3. Admin screens: /resumen, /admin tabs (keyboard ArrowRight + Enter) & dialog Escape, /reception PlanAdmin & cash
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${stack.webUrl}/staff`);
  await page.waitFor(() => !!document.querySelector('input[type="email"]'), [], 'staff login');
  await assertScreenAccessibility(page, 'staff-login');
  await page.evaluate((email, password) => {
    const set = (sel, val) => {
      const el = document.querySelector(sel);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('input[type="email"]', email);
    set('input[type="password"]', password);
    document.querySelector('form').requestSubmit();
  }, adminSeed.email, adminPass);
  await page.waitFor(() => document.body.innerText.includes('Panel de Administración'), [], 'admin summary');
  await assertScreenAccessibility(page, 'admin-summary');

  await tabActivate(page, 'a[href="/admin"]');
  await page.waitFor(() => document.body.innerText.includes('Precios de planes'), [], 'admin prices');
  await assertScreenAccessibility(page, 'admin-prices');

  await page.evaluate(() => document.querySelector('[role="tab"]')?.focus());
  await page.waitFor(() => document.activeElement?.getAttribute('role') === 'tab', [], 'tab focus');
  await page.pressKey('ArrowRight');
  await page.waitFor(() => document.activeElement?.textContent?.trim() === 'Promociones', [], 'Promociones tab focus');
  await page.pressKey('Enter');
  await page.waitFor(() => document.body.innerText.includes('Crear una promoción'), [], 'admin promotions via keyboard');
  await assertScreenAccessibility(page, 'admin-promotions');

  await page.pressKey('ArrowRight');
  await page.waitFor(() => document.activeElement?.textContent?.trim() === 'Personal', [], 'Personal tab focus');
  await page.pressKey('Enter');
  await page.waitFor(() => document.body.innerText.includes('Cuentas del personal'), [], 'admin staff via keyboard');
  await assertScreenAccessibility(page, 'admin-staff');

  await tabActivate(page, 'button', '+ Nueva cuenta');
  await page.waitFor(() => !!document.querySelector('[role="dialog"]'), [], 'new staff dialog');
  await page.pressKey('Escape');
  await page.waitFor(() => !document.querySelector('[role="dialog"]'), [], 'new staff dialog closed');
  assert.ok(await page.evaluate(() => document.activeElement?.textContent?.includes('Nueva cuenta')));

  await page.evaluate(() => document.querySelector('a[href="/reception"]').click());
  await page.waitFor(() => !!document.querySelector('#rx-dni'), [], 'reception initial');
  await page.evaluate(() => document.querySelector('details summary').click());
  await assertScreenAccessibility(page, 'reception-initial-with-cash');

  await page.evaluate(() => {
    const el = document.querySelector('#rx-dni');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '44556677');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.form.requestSubmit();
  });
  await page.waitFor(() => document.body.innerText.includes('Lucía Quispe'), [], 'reception member');
  await assertScreenAccessibility(page, 'reception-member-with-cash');

  // 4. Trainer views + embedded Mi panel heading check
  await page.evaluate(async () => { await fetch('/api/v1/sessions/current', { method: 'DELETE' }); });
  await page.goto(`${stack.webUrl}/staff`);
  await page.waitFor(() => !!document.querySelector('input[type="email"]'), [], 'trainer login');
  await page.evaluate((email, password) => {
    const set = (sel, val) => {
      const el = document.querySelector(sel);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('input[type="email"]', email);
    set('input[type="password"]', password);
    document.querySelector('form').requestSubmit();
  }, 'entrenador@example.test', trainerPass);
  // The navigation label is visible before the trainer data and its heading load.
  await page.waitFor(() => !!document.querySelector('main button[aria-label="Abrir a Lucía Quispe"]'), [], 'assigned trainer member');
  await page.evaluate(() => document.querySelector('details summary').click());
  await assertScreenAccessibility(page, 'trainer-home-with-dashboard');

  await tabActivate(page, 'button', 'Ver panel');
  await page.waitFor(() => {
    const results = document.querySelector('#staff-results')?.closest('section');
    return results?.innerText.includes('Solo cuenta a los socios que tienes asignados ahora.') &&
      results.innerText.includes('Entrenamientos terminados');
  }, [], 'trainer dashboard results loaded using keyboard');
  assert.doesNotMatch(await page.evaluate(() =>
    document.querySelector('#staff-results')?.closest('section')?.innerText ?? ''),
  /Total vendido|Cobros por medio de pago/);

  await tabActivate(page, 'nav[aria-label="Secciones"] button', 'Plantillas');
  await assertScreenAccessibility(page, 'trainer-templates');
  await tabActivate(page, 'nav[aria-label="Secciones"] button', 'Ejercicios');
  await assertScreenAccessibility(page, 'trainer-exercises');
});
