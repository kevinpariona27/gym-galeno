import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';
import { launchBrowser } from './fixtures/browser-cdp.mjs';
import { buildWebApp, startE2eStack } from './fixtures/e2e-stack.mjs';

test('A102: an anonymous visitor can read the catalog API reference from the public home', { timeout: 60000 }, async t => {
  const out = mkdtempSync(join(tmpdir(), 'gym-api-docs-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  await buildWebApp(out);
  const stack = await startE2eStack(out, {
    name: 'Admin Synthetic',
    dni: '00000001',
    email: 'admin@example.test',
    password: 'Synthetic-Admin-Password-01'
  });
  t.after(() => stack.stop());
  const browser = await launchBrowser();
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.setViewport({ width: 390, height: 844, mobile: true });
  await page.goto(stack.webUrl);
  await page.waitForLocator({ role: 'link', name: 'Documentación de la API' }, { timeout: 4000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.click({ role: 'link', name: 'Documentación de la API' }, { timeout: 4000 });
  await page.waitForLocator({ role: 'heading', name: 'Catálogo de planes y precios' });
  assert.equal(await page.evaluate(() => location.pathname), '/api-docs');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'es-PE');
  await page.waitForText('GET /api/v1/plans');
  await page.waitForText('No necesitas iniciar sesión.');
  await page.waitForLocator({ role: 'link', name: 'Ver respuesta actual' });
  await page.assertNoOverflow('Public catalog API reference on mobile');

  const contract = parse(readFileSync('docs/api/memberships.openapi.yaml', 'utf8'));
  const { Catalog, Plan, PlanCode, Centimos } = contract.components.schemas;
  const expected = structuredClone(Catalog);
  expected.properties.plans.items = structuredClone(Plan);
  Object.assign(expected.properties.plans.items.properties, {
    code: PlanCode, listPriceCentimos: Centimos, priceCentimos: Centimos
  });
  await page.click({ text: 'Esquema de respuesta', tag: 'summary' });
  const shown = await page.evaluate(() => JSON.parse(document.querySelector('details[open] pre').textContent));
  assert.deepEqual(shown, expected);
  await page.assertNoOverflow('Expanded response schema on mobile');

  const paths = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname));
  assert.ok(paths.every(path => !path.startsWith('/api/v1/') && !path.includes('.openapi.')));
  const builtFiles = readdirSync(out, { recursive: true });
  assert.ok(builtFiles.every(path => !path.includes('.openapi.')));
  const scripts = (await Promise.all(paths.filter(path => path.endsWith('.js'))
    .map(async path => (await fetch(stack.webUrl + path)).text()))).join('\n');
  for (const item of Object.values(contract.paths)) {
    for (const { operationId } of Object.values(item)) {
      if (operationId && operationId !== 'readPlanCatalog') assert.ok(!scripts.includes(operationId), operationId);
    }
  }
  for (const schema of Object.keys(contract.components.schemas)) {
    if (!['Catalog', 'Plan', 'PlanCode', 'Centimos'].includes(schema)) {
      assert.ok(!scripts.includes(`#/components/schemas/${schema}`), schema);
    }
  }

  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${stack.webUrl}/api-docs?url=/docs/api/memberships.openapi.yaml&operationId=changeCatalogPrice#/promotions`);
  await page.waitForLocator({ role: 'heading', name: 'Catálogo de planes y precios' });
  await page.assertNoOverflow('Public catalog API reference on desktop');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main h2')].map(el => el.textContent)), ['GET /api/v1/plans']);

  const endpoint = await page.evaluate(() => [...document.links].find(link => link.textContent === 'Ver respuesta actual').href);
  assert.equal(endpoint, `${stack.webUrl}/api/v1/plans`);
  const response = await fetch(endpoint);
  assert.equal(response.status, 200);
  const { plans } = await response.json();
  assert.deepEqual(plans.map(plan => plan.code), PlanCode.enum);
  assert.equal((await fetch(`${stack.webUrl}/api/v1/promotions`)).status, 401);
});
