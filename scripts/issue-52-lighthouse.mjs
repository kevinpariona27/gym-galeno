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
const { default: lighthouse } = await import(pathToFileURL(requireTool.resolve('lighthouse')));
const { default: puppeteer } = await import(pathToFileURL(requireTool.resolve('puppeteer-core')));
const buildDir = await mkdtemp(join(tmpdir(), 'gym-lighthouse-'));
const seed = { name: 'Synthetic admin', dni: '00000001', email: 'lighthouse@example.test', password: 'Lighthouse-Admin-Temp-2026' };
const password = 'Lighthouse-Permanent-2026';
let browser, stack;
const measurements = [];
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
  async function audit(page, route, label, marker) {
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
      route, label, displayed: new URL(result.lhr.finalDisplayedUrl).pathname,
      performance: Math.round(categories.performance.score * 100),
      accessibility: Math.round(categories.accessibility.score * 100),
      lcpMs: Math.round(audits['largest-contentful-paint'].numericValue),
      cls: audits['cumulative-layout-shift'].numericValue
    };
    console.log(JSON.stringify(row));
    measurements.push(row);
  }
  await audit(publicPage, '/', 'Public catalog', 'Gym Galeno');
  await audit(publicPage, '/inicio', 'Public catalog alias', 'Gym Galeno');
  await audit(publicPage, '/socios', 'Member sign-in', 'Inicia sesión');
  await audit(publicPage, '/staff', 'Staff sign-in', 'Inicia sesión');
  await audit(publicPage, '/clave', 'Recovery without token', 'Falta el enlace');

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
    const page = await fresh();
    await page.goto(stack.webUrl + '/staff');
    await request(page, '/recovery/completions', { token, newPassword: password });
    await login(page, email, password);
    staff.push({ page, route, role, marker });
  }
  await audit(admin, '/resumen', 'Authenticated Admin dashboard', 'Panel de Administración');
  await audit(admin, '/admin', 'Authenticated Administration', 'Precios de planes');
  for (const { page, route, role, marker } of staff) await audit(page, route, 'Authenticated ' + role, marker);
} finally {
  await writeFile(output, JSON.stringify(measurements, null, 2) + '\n');
  await browser?.close();
  await stack?.stop();
  await rm(buildDir, { recursive: true, force: true });
}
