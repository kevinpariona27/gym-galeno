import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildWebApp, startE2eStack } from '../tests/browser/fixtures/e2e-stack.mjs';

const output = process.argv[2];
const tools = process.env.GYM_LIGHTHOUSE_ROOT;
if (!output || !tools || !process.env.CHROME_PATH) {
  throw new Error('Set GYM_LIGHTHOUSE_ROOT and CHROME_PATH and pass an output path.');
}
const requireTool = createRequire(resolve(tools, 'package.json'));
const { default: lighthouse, startFlow, defaultConfig } = await import(pathToFileURL(requireTool.resolve('lighthouse')));
const { default: puppeteer } = await import(pathToFileURL(requireTool.resolve('puppeteer-core')));
const buildDir = await mkdtemp(join(tmpdir(), 'gym-lighthouse-'));
const seed = { name: 'Synthetic admin', dni: '00000001', email: 'lighthouse@example.test', password: 'Lighthouse-Admin-Temp-2026' };
const password = 'Lighthouse-Permanent-2026';
let browser, stack, memberWorkout;
const measurements = [];
const publicStates = [];
try {
  await buildWebApp(buildDir);
  stack = await startE2eStack(buildDir, seed);
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true,
    args: ['--disable-background-timer-throttling', '--disable-extensions'] });
  const publicPage = await browser.newPage();
  const request = (page, path, body, method = 'POST') => page.evaluate(async ({ path, body, method }) => {
    const response = await fetch('/api/v1' + path, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(path + ' returned ' + response.status + ': ' + await response.text());
    return response.status === 204 ? null : response.json();
  }, { path, body, method });
  async function audit(page, route, label, marker, rows = measurements) {
    const url = new URL(route, stack.webUrl).href;
    const result = await lighthouse(url, {
      disableStorageReset: true, onlyCategories: ['performance', 'accessibility'],
      logLevel: 'error', output: 'json'
    }, undefined, page);
    assert.ok(result?.lhr, label + ': no report');
    assert.equal(result.lhr.runtimeError, undefined, label + ': ' + result.lhr.runtimeError?.message);
    await page.waitForFunction(text => document.body?.innerText.includes(text), { timeout: 7000 }, marker);
    const { categories, audits } = result.lhr;
    const row = {
      route: new URL(url).pathname, label, displayed: new URL(result.lhr.finalDisplayedUrl).pathname,
      performance: Math.round(categories.performance.score * 100),
      accessibility: Math.round(categories.accessibility.score * 100),
      lcpMs: Math.round(audits['largest-contentful-paint'].numericValue),
      cls: audits['cumulative-layout-shift'].numericValue
    };
    console.log(JSON.stringify(row));
    rows.push(row);
  }
  await audit(publicPage, '/', 'Public catalog', 'Gym Galeno');
  await audit(publicPage, '/inicio', 'Public catalog alias', 'Gym Galeno');
  await audit(publicPage, '/socios', 'Member sign-in', 'Inicia sesión');
  await audit(publicPage, '/staff', 'Staff sign-in', 'Inicia sesión');
  await audit(publicPage, '/clave', 'Recovery without token', 'Falta el enlace');
  await audit(publicPage, '/api-docs', 'Public API reference', 'Catálogo de planes y precios', publicStates);

  async function fresh() { return (await browser.createBrowserContext()).newPage(); }
  const admin = await fresh();
  await admin.goto(stack.webUrl + '/staff');
  const login = (page, email, secret) => request(page, '/sessions/staff', { email, password: secret });
  await login(admin, seed.email, seed.password);
  await request(admin, '/me/password', { currentPassword: seed.password, newPassword: password }, 'PATCH');
  await login(admin, seed.email, password);
  const staff = [];
  for (const [role, dni, email, route, marker] of [
    ['Reception', '00000002', 'reception@example.test', '/reception', 'DNI del socio'],
    ['Trainer', '00000003', 'trainer@example.test', '/trainer', 'Mis socios']
  ]) {
    const { staffId } = await request(admin, '/staff', { role, dni, email, name: 'Synthetic ' + role });
    const { token } = await request(admin, '/staff/' + staffId + '/assisted-recovery', { observedDni: dni, originalDocumentChecked: true });
    if (role === 'Reception') {
      const recovery = await fresh();
      await audit(recovery, '/clave#' + token, 'Synthetic token recovery', 'Crea tu contraseña', publicStates);
      assert.ok(await recovery.evaluate(() => location.hash === ''), 'The recovery form must remove its token from the URL');
      await recovery.close();
    }
    const page = await fresh();
    await page.goto(stack.webUrl + '/staff');
    await request(page, '/recovery/completions', { token, newPassword: password });
    await login(page, email, password);
    staff.push({ page, route, role, marker, staffId });
  }
  await audit(admin, '/resumen', 'Authenticated Admin dashboard', 'Panel de Administración');
  await audit(admin, '/admin', 'Authenticated Administration', 'Precios de planes');
  for (const { page, route, role, marker } of staff) await audit(page, route, 'Authenticated ' + role, marker);

  // Reuse the isolated staff sessions and the public-API setup from the keyboard journey.
  const trainer = staff.find(({ role }) => role === 'Trainer');
  const member = { name: 'Synthetic member', dni: '00000004', password: 'Lighthouse-Member-2026' };
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const exercise = await request(trainer.page, '/exercises', { name: 'Sentadilla', measurementType: 'weight_repetitions' });
  const { id } = await request(admin, '/members', {
    dni: member.dni, name: member.name, phone: '999111222', registrationConsent: true,
    emergencyContact: { name: 'Synthetic contact', phone: '999333444' }
  });
  const assignment = await request(admin, `/members/${id}/trainer-assignment`, undefined, 'GET');
  await request(admin, `/members/${id}/trainer-assignment`, {
    trainerId: trainer.staffId, expectedRevision: assignment.revision
  }, 'PUT');
  await request(trainer.page, `/members/${id}/routine`, {
    name: 'Rutina Lighthouse', days: [{ day: 1, exerciseIds: [exercise.id] }], templateId: null, expectedActiveId: null
  }, 'PUT');
  const sale = await request(admin, `/members/${id}/memberships`, {
    plan: 'monthly', startDate: today, paymentDeadline: today
  });
  await request(admin, '/cash-sessions', { openingFloatCentimos: 0 });
  await request(admin, `/memberships/${sale.id}/payments`, {
    paymentId: crypto.randomUUID(), amountCentimos: 7000, method: 'cash'
  });
  const { checkId } = await request(admin, '/entry/dni-lookups', { dni: member.dni });
  await request(admin, `/entry/checks/${checkId}/confirmation`, { physicalIdentityConfirmed: true });
  const { code } = await request(admin, `/members/${id}/activation`, { originalDocumentChecked: true });

  const memberPage = await fresh();
  const { width, height, deviceScaleFactor, mobile } = defaultConfig.settings.screenEmulation;
  await memberPage.setViewport({ width, height, deviceScaleFactor, isMobile: mobile, hasTouch: mobile });
  await memberPage.goto(stack.webUrl + '/socios');
  await memberPage.waitForSelector('input[autocomplete="username"]', { visible: true });
  await request(memberPage, '/activation', { dni: member.dni, code, password: member.password });
  await memberPage.type('input[autocomplete="username"]', member.dni);
  await memberPage.type('input[autocomplete="current-password"]', member.password);
  await memberPage.keyboard.press('Enter');
  const startButton = (await memberPage.waitForFunction(() => {
    if (![...document.querySelectorAll('h3')].some(heading => heading.innerText === 'Rutina Lighthouse')) return false;
    return [...document.querySelectorAll('button')].find(button =>
      button.innerText === 'Empezar o continuar entrenamiento' && !button.disabled);
  })).asElement();
  assert.ok(startButton, 'Member workout start button is unavailable');
  await startButton.scrollIntoView();

  const flow = await startFlow(memberPage, { flags: { logLevel: 'error' } });
  await flow.startTimespan({ onlyCategories: ['performance'] });
  await startButton.click();
  await memberPage.waitForFunction(() => {
    const heading = document.querySelector('h2#workout-title');
    return heading?.innerText.startsWith('Entrenamiento del día ') &&
      heading.getBoundingClientRect().height > 0 && getComputedStyle(heading).visibility === 'visible' &&
      heading.closest('[aria-labelledby="workout-title"]')?.querySelector('button[aria-label="Agregar serie a Sentadilla"]');
  });
  await flow.endTimespan();
  await flow.snapshot({ onlyCategories: ['accessibility'] });
  const { steps } = await flow.createFlowResult();
  const [timespan, snapshot] = steps.map(step => step.lhr);
  assert.ok(timespan && snapshot, 'Member workout: missing Lighthouse report');
  assert.equal(timespan.runtimeError, undefined, 'Member workout timespan: ' + timespan.runtimeError?.message);
  assert.equal(snapshot.runtimeError, undefined, 'Member workout snapshot: ' + snapshot.runtimeError?.message);
  const accessibility = snapshot.categories.accessibility?.score;
  assert.ok(Number.isFinite(accessibility), 'Member workout: missing accessibility score');
  const cls = timespan.audits['cumulative-layout-shift']?.numericValue;
  const blockingMs = timespan.audits['total-blocking-time']?.numericValue;
  memberWorkout = {
    route: '/socios', label: 'Authenticated member workout editor',
    accessibility: { mode: 'snapshot', score: Math.round(accessibility * 100) },
    timespan: {
      ...(Number.isFinite(cls) ? { cls } : {}),
      ...(Number.isFinite(blockingMs) ? { totalBlockingTimeMs: blockingMs } : {})
    }
  };
} finally {
  await writeFile(output, JSON.stringify(measurements, null, 2) + '\n');
  await browser?.close();
  await stack?.stop();
  await rm(buildDir, { recursive: true, force: true });
}
await writeFile(`${output}.member-workout.json`, JSON.stringify(memberWorkout, null, 2) + '\n');
await writeFile(`${output}.public-states.json`, JSON.stringify(publicStates, null, 2) + '\n');
