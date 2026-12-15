import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { launchBrowser } from './fixtures/browser-cdp.mjs';
import { buildWebApp, startE2eStack } from './fixtures/e2e-stack.mjs';

const adminSeed = {
  name: 'Admin Galeno',
  dni: '00000001',
  email: 'admin@example.test',
  password: 'Admin-Temp-Password-01'
};
const adminPass = 'Admin-Permanent-Password-01';
const receptionPass = 'Reception-Permanent-Password-02';
const trainerPass = 'Trainer-Permanent-Password-03';
const memberOnePass = 'Member-Lucia-Password-04';
const memberTwoPass = 'Member-Mateo-Password-05';

let webOutDir;
let browser;

before(async () => {
  webOutDir = mkdtempSync(join(tmpdir(), 'gym-e2e-web-'));
  await buildWebApp(webOutDir);
  browser = await launchBrowser();
});

after(async () => {
  if (browser) await browser.close();
  if (webOutDir) rmSync(webOutDir, { recursive: true, force: true });
});

function cameraStubScript() {
  return `(() => {
    window.__qrSvgMarkup = '';
    const media = navigator.mediaDevices || {};
    media.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 400;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      let currentSrc = '';
      let cachedImg = null;
      let pendingUrl = null;
      const releaseImageUrl = () => {
        if (pendingUrl) URL.revokeObjectURL(pendingUrl);
        pendingUrl = null;
      };
      const normalizeSvg = markup => {
        let out = markup;
        if (!/\\bxmlns=/.test(out)) out = out.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        if (!/\\bwidth=/.test(out)) out = out.replace('<svg', '<svg width="320" height="320"');
        return out;
      };
      const draw = () => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 400, 400);
        if (window.__qrSvgMarkup) {
          if (window.__qrSvgMarkup !== currentSrc) {
            currentSrc = window.__qrSvgMarkup;
            releaseImageUrl();
            cachedImg = null;
            const img = new Image();
            const url = URL.createObjectURL(new Blob([normalizeSvg(currentSrc)], { type: 'image/svg+xml' }));
            pendingUrl = url;
            img.onload = () => {
              if (pendingUrl !== url) return;
              releaseImageUrl();
              cachedImg = img;
              ctx.drawImage(img, 40, 40, 320, 320);
            };
            img.onerror = () => { if (pendingUrl === url) releaseImageUrl(); };
            img.src = url;
          } else if (cachedImg) {
            ctx.drawImage(cachedImg, 40, 40, 320, 320);
          }
        }
      };
      draw();
      const timer = setInterval(draw, 100);
      const stream = canvas.captureStream(15);
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => { clearInterval(timer); releaseImageUrl(); stop(); };
      }
      return stream;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: media, configurable: true });
  })();`;
}

async function signInStaff(page, baseUrl, email, password, expectedText) {
  await page.goto(`${baseUrl}/staff`);
  await page.waitForText('Inicia sesión en Personal');
  await page.fill({ label: 'Correo' }, email);
  await page.fill({ label: 'Contraseña' }, password);
  await page.click({ role: 'button', name: 'Iniciar sesión' });
  await page.waitForText(expectedText);
}

async function activateAndSignInStaff(page, baseUrl, accessLink, email, password, expectedLanding) {
  await page.goto(new URL(accessLink, baseUrl).href);
  await page.waitForText('Crea tu contraseña');
  await page.fill({ label: 'Contraseña nueva' }, password);
  await page.fill({ label: 'Repite la contraseña' }, password);
  await page.click({ role: 'button', name: 'Guardar contraseña' });
  await page.waitForText('Tu contraseña quedó guardada.');
  await page.click({ role: 'link', name: 'Iniciar sesión' });
  await page.waitForText('Inicia sesión en Personal');
  await page.fill({ label: 'Correo' }, email);
  await page.fill({ label: 'Contraseña' }, password);
  await page.click({ role: 'button', name: 'Iniciar sesión' });
  await page.waitForText(expectedLanding);
}

async function createAndIssueStaff(page, account) {
  const credentials = await page.evaluate(async staff => {
    async function post(path, body) {
      const response = await fetch(path, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!response.ok) throw new Error(`Staff fixture ${path} failed: ${response.status}`);
      return response.json();
    }
    const { staffId } = await post('/api/v1/staff', staff);
    return post(`/api/v1/staff/${encodeURIComponent(staffId)}/assisted-recovery`, {
      originalDocumentChecked: true, observedDni: staff.dni
    });
  }, account);
  assert.match(credentials.token, /^[0-9a-f]{32}\.[0-9a-f]{64}$/);
  return '/clave#' + credentials.token;
}

async function activateAndSignInMember(page, baseUrl, dni, code, password) {
  await page.goto(`${baseUrl}/socios`);
  await page.waitForText('Inicia sesión');
  const openActivation = '¿Primera vez? Usa tu código de acceso';
  await page.waitForLocator({ role: 'button', name: openActivation }, { mustBeEnabled: true });
  await page.evaluate(label => {
    const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim() === label);
    if (!button || button.disabled) throw new Error('Member activation control is unavailable');
    button.click();
  }, openActivation);
  await page.waitForText('Crea tu contraseña');
  await page.fill({ label: 'DNI' }, dni);
  await page.fill({ label: 'Código de acceso' }, code);
  await page.fill({ label: 'Contraseña nueva (15 caracteres como mínimo)' }, password);
  await page.click({ role: 'button', name: 'Crear contraseña' });
  await page.waitForText('Contraseña creada. Ya puedes iniciar sesión.');
  await page.fill({ label: 'DNI' }, dni);
  await page.fill({ label: 'Contraseña' }, password);
  await page.click({ role: 'button', name: 'Iniciar sesión' });
  await page.waitForText('Entra al gym');
}

async function registerAndIssueCode(page, member) {
  await page.fill({ label: 'DNI del socio' }, member.dni);
  await page.click({ role: 'button', name: 'Buscar socio' });
  await page.waitForText(`Registrar DNI ${member.dni}`);
  await page.fill({ label: 'Nombre completo' }, member.name);
  await page.fill({ label: 'Teléfono' }, member.phone);
  await page.fill({ label: 'Contacto de emergencia' }, member.contactName);
  await page.fill({ label: 'Teléfono de emergencia' }, member.contactPhone);
  await page.click({ tag: 'label', text: 'El socio acepta que el gym guarde estos datos.' });
  await page.click({ role: 'button', name: 'Registrar socio' });
  await page.waitForText(member.name);

  const originalDni = 'Comparé el DNI original con la persona y estos datos.';
  await page.waitForLocator({ label: originalDni }, { mustBeEnabled: true });
  await page.evaluate(label => {
    const control = [...document.querySelectorAll('label')]
      .find(element => element.textContent.trim() === label)?.control;
    if (!control || control.disabled) throw new Error('Original DNI confirmation is unavailable');
    control.click();
  }, originalDni);
  const issueCode = 'Crear código de acceso';
  await page.waitForLocator({ role: 'button', name: issueCode }, { mustBeEnabled: true });
  await page.evaluate(({ label, submit }) => {
    const control = [...document.querySelectorAll('label')]
      .find(element => element.textContent.trim() === label)?.control;
    if (control?.getAttribute('aria-checked') !== 'true') throw new Error('Original DNI was not confirmed');
    const button = [...(control.form?.querySelectorAll('button[type="submit"], button:not([type])') ?? [])]
      .find(element => element.textContent.trim() === submit);
    if (!button || button.disabled) throw new Error('Access code submission is unavailable');
    control.form.requestSubmit(button);
  }, { label: originalDni, submit: issueCode });
  await page.waitForText(`Dale este código a ${member.name}:`);
  const code = await page.evaluate(() => {
    const el = [...document.querySelectorAll('strong')].find(node => /^[\w-]{8}$/.test(node.textContent?.trim() || ''));
    return el?.textContent?.trim() ?? '';
  });
  assert.match(code, /^[\w-]{8}$/);
  return code;
}

async function runFullE2e(t, viewport) {
  const stack = await startE2eStack(webOutDir, adminSeed);
  const contexts = [];
  t.after(async () => {
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await stack.stop();
  });

  const openRolePage = async ({ initScript } = {}) => {
    const ctx = await browser.newContext();
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.setViewport(viewport);
    if (initScript) await page.addInitScript(initScript);
    return page;
  };

  const adminPage = await openRolePage();
  const receptionPage = await openRolePage({ initScript: cameraStubScript() });
  const trainerPage = await openRolePage();
  const memberOnePage = await openRolePage();
  const memberTwoPage = await openRolePage();

  // 0. Public catalog check
  await memberOnePage.goto(`${stack.webUrl}/`);
  await memberOnePage.waitForText('Gym Galeno');
  for (const price of [/S\/\s*7\b/, /S\/\s*30\b/, /S\/\s*70\b/, /S\/\s*189\b/, /S\/\s*672\b/]) {
    await memberOnePage.waitForText(price);
  }
  await memberOnePage.assertNoOverflow(`${viewport.name}-home`);

  // 1. Admin first-login password gate and staff account provisioning
  await signInStaff(adminPage, stack.webUrl, adminSeed.email, adminSeed.password, 'Elige tu contraseña');
  await adminPage.goto(`${stack.webUrl}/admin`);
  await adminPage.waitForText('Elige tu contraseña');
  assert.doesNotMatch(await adminPage.evaluate(() => document.body.innerText), /Ficha del socio|DNI del socio|Planes y saldo/);
  await adminPage.fill({ label: 'Contraseña temporal' }, adminSeed.password);
  await adminPage.fill({ label: 'Contraseña nueva' }, adminPass);
  await adminPage.click({ role: 'button', name: 'Cambiar contraseña' });
  await adminPage.waitForText('Contraseña cambiada. Inicia sesión con la nueva.');
  await adminPage.fill({ label: 'Correo' }, adminSeed.email);
  await adminPage.fill({ label: 'Contraseña' }, adminPass);
  await adminPage.click({ role: 'button', name: 'Iniciar sesión' });
  await adminPage.waitForText('Panel de Administración');
  await adminPage.assertNoOverflow(`${viewport.name}-admin-summary`);

  await adminPage.click({ role: 'link', name: 'Administración' });
  await adminPage.waitForText('Planes y precios');
  await adminPage.click({ role: 'tab', name: 'Personal' });
  await adminPage.waitForText('Cuentas del personal');

  const receptionLink = await createAndIssueStaff(adminPage, {
    name: 'Carla Recepción', dni: '00000002', email: 'recepcion@example.test', role: 'Reception'
  });
  const trainerLink = await createAndIssueStaff(adminPage, {
    name: 'Diego Entrenador', dni: '00000003', email: 'entrenador@example.test', role: 'Trainer'
  });
  await adminPage.assertNoOverflow(`${viewport.name}-admin-staff`);

  await activateAndSignInStaff(receptionPage, stack.webUrl, receptionLink, 'recepcion@example.test', receptionPass, 'DNI del socio');
  await activateAndSignInStaff(trainerPage, stack.webUrl, trainerLink, 'entrenador@example.test', trainerPass, 'Mis socios');
  await receptionPage.waitForText('0 de 30');
  await receptionPage.assertNoOverflow(`${viewport.name}-reception-home`);
  await trainerPage.assertNoOverflow(`${viewport.name}-trainer-home`);

  // 2. Flow 1: Sale + Open Cash + Payments + Sale Denial
  await receptionPage.click({ tag: 'summary', text: 'Caja del día: abrir o cerrar' });
  await receptionPage.fill({ label: 'Efectivo en caja ahora, en soles' }, '50');
  await receptionPage.click({ role: 'button', name: 'Abrir caja' });
  await receptionPage.waitForText('Caja abierta. Ya puedes cobrar.');

  const lucia = {
    dni: '44556677', name: 'Lucía Quispe', phone: '999111222',
    contactName: 'Rosa Quispe', contactPhone: '999333444'
  };
  const luciaCode = await registerAndIssueCode(receptionPage, lucia);
  const photoPath = stack.writeSyntheticPng('lucia.png');
  await receptionPage.setFileInput('input[type="file"]', photoPath);
  await receptionPage.waitForText('Foto guardada.');

  // Sell Mensual (S/ 70.00) and pay in cash (S/ 70.00)
  await receptionPage.click({ role: 'button', name: 'Vender plan' });
  await receptionPage.waitForText('Plan vendido: Mensual, S/ 70.00');
  await receptionPage.click({ role: 'button', name: 'Cobrar S/ 70.00' });
  await receptionPage.waitForText('Cobraste S/ 70.00. Medio de pago: Efectivo.');
  await receptionPage.waitForText('Este socio no debe nada.');
  await receptionPage.assertNoOverflow(`${viewport.name}-reception-member`);

  // Register Mateo, sell Mensual (S/ 70.00) and pay via Yape (S/ 70.00)
  const mateo = {
    dni: '44556688', name: 'Mateo Rojas', phone: '999444555',
    contactName: 'Luis Rojas', contactPhone: '999666777'
  };
  const mateoCode = await registerAndIssueCode(receptionPage, mateo);
  await receptionPage.click({ role: 'button', name: 'Vender plan' });
  await receptionPage.waitForText('Plan vendido: Mensual, S/ 70.00');
  await receptionPage.click('[role="radio"][value="yape"]');
  await receptionPage.fill({ label: 'Número de operación' }, 'YAPE-101');
  await receptionPage.click({ within: { selector: 'form:has([name="method"])' }, role: 'checkbox' });
  await receptionPage.click({ role: 'button', name: 'Cobrar S/ 70.00' });
  await receptionPage.waitForText('Cobraste S/ 70.00. Medio de pago: Yape.');

  // Serve deterministic expiry pages, then open the real synthetic summaries by ID.
  for (const page of [adminPage, receptionPage]) {
    await page.evaluate(async people => {
      const original = window.fetch;
      const plans = await Promise.all(people.map(async person => {
        const response = await original('/api/v1/members/lookups', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dni: person.dni })
        });
        if (!response.ok) throw Error('Could not find synthetic member');
        const { id } = await response.json();
        return { memberId: id, memberName: person.name, planCode: 'monthly', endDateExclusive: '2027-01-24' };
      }));
      window.fetch = (url, ...args) => {
        const match = String(url).match(/\/memberships\/expiring\?page=([12])$/);
        if (!match) return original(url, ...args);
        return Promise.resolve(Response.json({
          asOfDate: '2027-01-18', plans: [plans[2 - Number(match[1])]], hasMore: match[1] === '1'
        }));
      };
    }, [lucia, mateo]);
  }
  await adminPage.click({ role: 'tab', name: 'Ficha del socio' });
  for (const page of [adminPage, receptionPage]) {
    await page.click({ tag: 'summary', text: 'Planes por vencer' });
    await page.waitForText('Ya no cubre desde');
    await page.click({ within: { selector: '[aria-label="Planes por vencer"]' }, role: 'button', name: 'Siguiente' });
    await page.waitForText('Página 2');
    await page.waitForText(lucia.name);
    assert.doesNotMatch(await page.evaluate(() =>
      document.querySelector('[aria-label="Planes por vencer"]').innerText), /DNI|teléfono|44556677|999111222/i);
    await page.click({ within: { selector: '[aria-label="Planes por vencer"]' }, role: 'button', name: 'Lucía Quispe · Abrir ficha' });
    const selectedHeading = page === adminPage ? '[role="tabpanel"][data-state="active"] h3' : '#rx-member-name';
    await page.waitFor((selector, name) => document.querySelector(selector)?.textContent.includes(name),
      [selectedHeading, lucia.name]);
    // Leave the expiry list closed before continuing the individual-file checks below.
    await page.evaluate(() => {
      document.querySelector('[aria-label="Planes por vencer"]').closest('details').open = false;
    });
    await page.waitFor(() => !document.querySelector('[aria-label="Planes por vencer"]'));
  }

  const openFilePayments = async () => {
    const selector = '[role=tabpanel][data-state=active] button[aria-pressed=false]';
    await adminPage.waitForLocator(selector, { mustBeEnabled: true });
    await adminPage.evaluate(target => document.querySelector(target).click(), selector);
  };
  const findFile = async dni => {
    await adminPage.fill({ label: 'DNI del socio' }, dni);
    await adminPage.evaluate(() => document.querySelector('[role="tabpanel"][data-state="active"] form').requestSubmit());
  };
  // #138: Admin can read a selected member's plan and payments outside the sales workflow.
  await adminPage.click({ role: 'tab', name: 'Ficha del socio' });
  await adminPage.fill({ label: 'DNI del socio' }, mateo.dni);
  await adminPage.click({ role: 'button', name: 'Buscar socio' });
  await adminPage.waitForText(mateo.name);
  await openFilePayments();
  await adminPage.waitForText('YAPE-101');
  await adminPage.waitForText('Este socio no tiene una rutina activa.');

  // Provide a second scheduled membership with no payments at the browser's API boundary.
  await adminPage.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (url, ...args) => {
      if (String(url).endsWith('/memberships/synthetic-second-membership/payments')) {
        window.fetch = original;
        return Response.json({ payments: [] });
      }
      const response = await original(url, ...args);
      if (!String(url).endsWith('/balance')) return response;
      const balance = await response.json();
      const first = balance.memberships[0];
      return Response.json({ ...balance, memberships: [first, { ...first, id: 'synthetic-second-membership',
        status: 'scheduled', plan: 'annual', paidCentimos: 0, balanceCentimos: first.totalCentimos }] });
    };
  });
  await findFile(mateo.dni);
  await adminPage.waitForText('Anual · Programado');
  await adminPage.evaluate(() => {
    const choices = [...document.querySelectorAll('[role="tabpanel"][data-state="active"] button[aria-pressed]')];
    choices.find(button => button.textContent.includes('Mensual')).click();
  });
  await adminPage.waitForText('YAPE-101');
  await openFilePayments();
  await adminPage.waitForText('Esta membresía no tiene pagos.');
  assert.doesNotMatch(await adminPage.evaluate(() => document.body.innerText), /YAPE-101/);

  // Hold a real payment response before switching the selected member (#138).
  await adminPage.evaluate(() => {
    const original = window.fetch;
    window.fetch = (url, ...args) => {
      const response = original(url, ...args);
      if (!String(url).endsWith('/payments')) return response;
      window.fetch = original;
      const hold = new Promise(resolve => { window.releaseMemberPayment = resolve; });
      return Promise.all([response, hold]).then(([result]) => result);
    };
  });

  await findFile(mateo.dni);
  await openFilePayments();
  await adminPage.waitForText('Cargando pagos…');
  await findFile(lucia.dni);
  await adminPage.waitForText(lucia.name);
  await openFilePayments();
  await adminPage.waitForText(/Registrado por:/);
  assert.equal(await adminPage.evaluate(async () => {
    if (!window.releaseMemberPayment) return false;
    window.releaseMemberPayment();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return true;
  }), true, 'The earlier payment response was held and released');
  assert.doesNotMatch(await adminPage.evaluate(() => document.querySelector('[role="tabpanel"][data-state="active"]').innerText),
    /Mateo Rojas|YAPE-101|Asistencia|Notas generales|Datos médicos|Historial de entrenamiento/);
  await findFile('99999999');
  await adminPage.waitForText('No se encontró al socio.');
  assert.doesNotMatch(await adminPage.evaluate(() => document.body.innerText), /Lucía Quispe|YAPE-101|Planes y saldo/);

  // Denied balance is not an empty file and leaves no selected member visible.
  await adminPage.evaluate(() => {
    const original = window.fetch;
    window.fetch = (url, ...args) => {
      if (!String(url).endsWith('/balance')) return original(url, ...args);
      window.fetch = original;
      return Promise.resolve(new Response('{"code":"forbidden"}', { status: 403 }));
    };
  });
  await findFile(mateo.dni);
  await adminPage.waitForText('No tienes acceso a esta ficha.');
  assert.doesNotMatch(await adminPage.evaluate(() => document.body.innerText), /Mateo Rojas|Planes y saldo|Rutina activa/);

  // Meaningful Sale Denial (B32 / A28 / A60):
  // (a) Admin UI refuses a 16% manual discount (max 15%); (b) Trainer session is denied selling a plan (403) with unchanged D1 records.
  await adminPage.click({ role: 'link', name: 'Recepción' });
  await adminPage.waitForText('DNI del socio');
  assert.equal(await adminPage.evaluate(() => document.querySelector('#rx-occupancy') === null), true);
  await adminPage.fill({ label: 'DNI del socio' }, mateo.dni);
  await adminPage.click({ role: 'button', name: 'Buscar socio' });
  await adminPage.waitForText(mateo.name);
  await adminPage.fill({ label: 'Descuento manual (%)' }, '16');
  await adminPage.waitForText('Escribe un número entero de 1 a 15.');
  const renewDisabled = await adminPage.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Renovar plan'));
    return Boolean(btn?.disabled);
  });
  assert.equal(renewDisabled, true, 'Sale button must be disabled for >15% manual discount');

  const mateoId = await receptionPage.evaluate(async dni => {
    const res = await fetch('/api/v1/members/lookups', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dni })
    });
    return (await res.json()).id;
  }, mateo.dni);
  const trainerSaleStatus = await trainerPage.evaluate(async id => {
    const res = await fetch(`/api/v1/members/${encodeURIComponent(id)}/memberships`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plan: 'daily', startDate: '2099-01-01', paymentDeadline: '2099-01-01' })
    });
    return res.status;
  }, mateoId);
  assert.equal(trainerSaleStatus, 403, 'Trainer must be denied membership sale');

  await receptionPage.goto(`${stack.webUrl}/reception`);
  await receptionPage.fill({ label: 'DNI del socio' }, mateo.dni);
  await receptionPage.click({ role: 'button', name: 'Buscar socio' });
  await receptionPage.waitForText(mateo.name);
  await receptionPage.waitForText('Este socio no debe nada.');
  const mateoPlanCount = await receptionPage.evaluate(() =>
    document.querySelectorAll('section[aria-labelledby="rx-member-name"] ul > li').length);
  assert.equal(mateoPlanCount, 1, 'Denied sale must leave Mateo with exactly 1 membership');

  // 3. Flow 2: QR Check-in with Photo Confirmation + Same-day Denial
  await activateAndSignInMember(memberOnePage, stack.webUrl, lucia.dni, luciaCode, memberOnePass);
  await memberOnePage.click({ role: 'button', name: 'Mostrar mi QR' });
  await memberOnePage.waitForLocator('svg[aria-label="Código QR de ingreso"]');
  const qrSvg = await memberOnePage.evaluate(() => document.querySelector('svg[aria-label="Código QR de ingreso"]')?.outerHTML ?? '');
  assert.ok(qrSvg.includes('<svg'), 'Member QR SVG must render');
  await memberOnePage.assertNoOverflow(`${viewport.name}-member-qr`);

  await receptionPage.evaluate(svg => { window.__qrSvgMarkup = svg; }, qrSvg);
  await receptionPage.click({ role: 'button', name: 'Escanear QR' });
  await receptionPage.waitForText('Compara la foto con la persona que tienes delante.');
  const photoLoaded = await receptionPage.evaluate(() => {
    const img = document.querySelector('img[alt*="Foto de Lucía Quispe"]');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  assert.equal(photoLoaded, true, 'Private member photo from R2 must render in Reception check-in');
  await receptionPage.click({ role: 'button', name: 'Es la misma persona, puede entrar' });
  await receptionPage.waitForText('Lucía Quispe puede entrar.');
  await receptionPage.waitForText('1 de 30');
  await receptionPage.click({ role: 'button', name: 'Cerrar lector' });
  await receptionPage.click({ role: 'button', name: 'Registrar salida' });
  // The entry scan already consumed this QR. Exit must reject it and leave the count intact.
  await receptionPage.click({ role: 'button', name: 'Leer QR de salida' });
  await receptionPage.waitForText('No se registró la salida. Verifica el DNI o usa un QR nuevo.');
  await receptionPage.waitForText('1 de 30');
  await receptionPage.fill({ label: 'DNI para registrar salida' }, lucia.dni);
  await receptionPage.click({ role: 'button', name: 'Registrar salida con DNI' });
  await receptionPage.waitForText('Salida registrada.');
  await receptionPage.waitForText('0 de 30');
  await receptionPage.assertNoOverflow(`${viewport.name}-exit`);

  // Meaningful Check-in Denial (B16 / A11): Same-day second entry via DNI fallback is denied and attendance stays at 1.
  await receptionPage.fill({ label: 'DNI del socio' }, lucia.dni);
  await receptionPage.click({ role: 'button', name: 'Buscar socio' });
  await receptionPage.waitForText(lucia.name);
  await receptionPage.click({ tag: 'label', text: 'Comparé el DNI original con la persona.' });
  await receptionPage.click({ role: 'button', name: 'Registrar ingreso con DNI' });
  await receptionPage.waitForText(/ya entró hoy/i);

  await receptionPage.click({ tag: 'summary', text: 'Mi panel' });
  await receptionPage.click({ role: 'button', name: 'Ver panel' });
  await receptionPage.waitForLocator('#staff-results');
  const receptionAttendance = await receptionPage.evaluate(() => {
    const dts = [...document.querySelectorAll('#staff-results ~ dl dt, section[aria-labelledby="staff-results"] dt')];
    const row = dts.find(dt => dt.textContent?.trim() === 'Ingresos');
    return row?.parentElement?.querySelector('dd')?.textContent?.trim() ?? '';
  });
  assert.equal(receptionAttendance, '1', 'Denied second entry must keep today attendance at 1');

  // 4. Flow 3: Workout (Trainer Assignment + Routine + Member Workout + Denial)
  // Assign Trainer to both Lucía and Mateo from Reception
  await receptionPage.select({ label: 'Quién lo entrena' }, 'Diego Entrenador');
  await receptionPage.click({ role: 'button', name: 'Guardar entrenador' });
  await receptionPage.waitForText('Entrenador asignado: Diego Entrenador.');

  await receptionPage.fill({ label: 'DNI del socio' }, mateo.dni);
  await receptionPage.click({ role: 'button', name: 'Buscar socio' });
  await receptionPage.waitForText(mateo.name);
  await receptionPage.select({ label: 'Quién lo entrena' }, 'Diego Entrenador');
  await receptionPage.click({ role: 'button', name: 'Guardar entrenador' });
  await receptionPage.waitForText('Entrenador asignado: Diego Entrenador.');

  // Trainer creates exercise and routines for Lucía and Mateo
  await trainerPage.click({ role: 'button', name: 'Ejercicios' });
  await trainerPage.fill({ label: 'Nombre' }, 'Sentadilla');
  await trainerPage.select({ label: 'Qué se anota' }, 'weight_repetitions');
  await trainerPage.click({ role: 'button', name: 'Crear ejercicio' });
  await trainerPage.waitForText('Ejercicio guardado: Sentadilla.');

  await trainerPage.click({ role: 'button', name: 'Mis socios' });
  await trainerPage.click({ role: 'button', name: 'Actualizar' });
  await trainerPage.waitForText(lucia.name);

  for (const memberName of [lucia.name, mateo.name]) {
    await trainerPage.click({ role: 'button', name: `Abrir a ${memberName}` });
    await trainerPage.waitForText('Todavía no tiene una rutina.');
    await trainerPage.click({ role: 'button', name: 'Crear rutina' });
    await trainerPage.fill({ label: 'Nombre' }, 'Fuerza A');
    await trainerPage.select({ label: 'Agregar ejercicio al día 1' }, 'Sentadilla (peso y repeticiones)');
    await trainerPage.click({ role: 'button', name: 'Guardar rutina' });
    await trainerPage.waitForText(`Rutina guardada. ${memberName} empieza en el día 1.`);
    await trainerPage.assertNoOverflow(`${viewport.name}-trainer-routine`);
    await trainerPage.click({ role: 'button', name: 'Volver a mis socios' });
    await trainerPage.waitForText('Mis socios');
  }

  // The Admin file reads the active snapshot, not the trainer's edit screen (#138).
  await adminPage.goto(`${stack.webUrl}/admin`);
  await adminPage.click({ role: 'tab', name: 'Ficha del socio' });
  await findFile(mateo.dni);
  await adminPage.waitForText('Fuerza A');
  await adminPage.waitForText('Sentadilla');
  await adminPage.assertNoOverflow(`${viewport.name}-admin-member-file`);

  // Meaningful Workout Denial (B85 / A64): Mateo has routine + active plan, but NO check-in today -> denied!
  await activateAndSignInMember(memberTwoPage, stack.webUrl, mateo.dni, mateoCode, memberTwoPass);
  await memberTwoPage.waitForText('Fuerza A');
  await memberTwoPage.waitForText('No tienes ingresos confirmados en este mes.');
  assert.equal(await memberTwoPage.evaluate(() => document.querySelectorAll('#member-attendance td time + svg').length), 0);
  await memberTwoPage.click({ role: 'button', name: 'Empezar o continuar entrenamiento' });
  await memberTwoPage.waitForText(/te falta una rutina, el ingreso de hoy o un plan al día/i);
  await memberTwoPage.click({ role: 'button', name: 'Buscar' });
  await memberTwoPage.waitForText('No hay entrenamientos en esas fechas.');

  // Workout Happy Path: Lucía starts workout, records 22.5 kg x 10 reps, finishes, and reloads history
  await memberOnePage.click({ role: 'button', name: 'Actualizar' });
  await memberOnePage.waitForText('Fuerza A');
  await memberOnePage.click({ role: 'button', name: 'Empezar o continuar entrenamiento' });
  await memberOnePage.waitForText('Entrenamiento en curso.');
  await memberOnePage.waitForText('Entrenamiento del día 1');
  await memberOnePage.click({ role: 'button', name: 'Agregar serie' });
  await memberOnePage.fill({ label: 'Peso (kg)' }, '22.5');
  await memberOnePage.fill({ label: 'Repeticiones' }, '10');
  await memberOnePage.click({ role: 'button', name: 'Guardar series' });
  await memberOnePage.waitForText('Cambios guardados.');
  await memberOnePage.click({ role: 'button', name: 'Terminar entrenamiento' });
  await memberOnePage.waitForText('Entrenamiento terminado.');
  await memberOnePage.assertNoOverflow(`${viewport.name}-member-workout`);

  await memberOnePage.goto(`${stack.webUrl}/socios`);
  await memberOnePage.waitForText('Inicia sesión');
  await memberOnePage.fill({ label: 'DNI' }, lucia.dni);
  await memberOnePage.fill({ label: 'Contraseña' }, memberOnePass);
  await memberOnePage.click({ role: 'button', name: 'Iniciar sesión' });
  await memberOnePage.waitForText('Entra al gym');
  await memberOnePage.waitForText('1 día consecutivo');
  const confirmedDate = await memberOnePage.evaluate(() =>
    document.querySelector('#member-attendance td time:has(+ svg)')?.getAttribute('datetime'));
  assert.equal(confirmedDate, new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date()));
  await memberOnePage.click({ role: 'button', name: 'Mes anterior' });
  await memberOnePage.waitForText('No tienes ingresos confirmados en este mes.');
  await memberOnePage.waitForText('1 día consecutivo');
  await memberOnePage.click({ role: 'button', name: 'Mes siguiente' });
  await memberOnePage.waitForLocator('#member-attendance td time:has(+ svg)');
  await memberOnePage.assertNoOverflow(`${viewport.name}-member-attendance`);
  await memberOnePage.click({ role: 'button', name: 'Buscar' });
  await memberOnePage.waitForText('Día 1');
  await memberOnePage.click({ role: 'button', name: 'Ver detalle' });
  await memberOnePage.waitForLocator('#workout-title');
  await memberOnePage.waitForLocator({ label: 'Peso (kg)' });
  const persistedWeight = await memberOnePage.evaluate(() => {
    const inputs = [...document.querySelectorAll('[aria-labelledby="workout-title"] input[type="number"]')];
    return inputs.map(i => i.value);
  });
  assert.ok(persistedWeight.includes('22.5') && persistedWeight.includes('10'), `Expected 22.5 kg and 10 reps persisted, got ${JSON.stringify(persistedWeight)}`);

  // 5. Flow 4: Blind Cash Close + Blindness + Count-Replacement Denial
  await adminPage.click({ role: 'link', name: 'Resumen' });
  await adminPage.waitForText('Panel de Administración');
  await adminPage.click({ role: 'button', name: 'Actualizar datos' });
  await adminPage.waitForText('Ventas y cobros no disponibles');
  await adminPage.waitForText('Se muestran cuando no hay ninguna caja abierta.');

  // Reception submits S/ 100.00 (> S/ 10 diff vs S/ 120.00 expected) -> justification required, NO expected figure disclosed
  await receptionPage.goto(`${stack.webUrl}/reception`);
  await receptionPage.waitForText('DNI del socio');
  await receptionPage.click({ tag: 'summary', text: 'Caja del día: abrir o cerrar' });
  const preCloseText = await receptionPage.evaluate(() => document.body.innerText);
  assert.ok(!preCloseText.includes('Esperado'), 'Expected cash must remain hidden before count');

  await receptionPage.fill({ label: 'Efectivo contado, en soles' }, '100');
  await receptionPage.click({ role: 'button', name: 'Cerrar caja' });
  await receptionPage.waitForText('Confirmar conteo de caja');
  await receptionPage.click({ role: 'button', name: 'Confirmar conteo' });
  await receptionPage.waitForText('Explica la diferencia para terminar de cerrar.');
  const midCloseText = await receptionPage.evaluate(() => document.body.innerText);
  assert.ok(!midCloseText.includes('Esperado') && !midCloseText.includes('120.00'), 'Expected cash must stay hidden while justification is pending');

  // Meaningful Blind Cash Close Denial (B34 / A30): A retry cannot replace the retained count; cash stays open.
  await receptionPage.click({ role: 'button', name: 'Volver al conteo' });
  await receptionPage.fill({ label: 'Efectivo contado, en soles' }, '120');
  await receptionPage.click({ role: 'button', name: 'Cerrar caja' });
  await receptionPage.waitForText('Confirmar conteo de caja');
  await receptionPage.click({ role: 'button', name: 'Confirmar conteo' });
  await receptionPage.waitForText('No se cerró la caja. Ese día ya está cerrado, o falta explicar la diferencia.');

  await adminPage.click({ role: 'button', name: 'Actualizar datos' });
  await adminPage.waitForText('Ventas y cobros no disponibles');

  // Finalize close with justification and verify exact figures + unlocked Admin finance
  await receptionPage.click({ role: 'button', name: 'Explicar un conteo guardado' });
  await receptionPage.waitForLocator({ label: 'Motivo de la diferencia' }, { mustBeEnabled: true });
  for (const target of ['Motivo de la diferencia', 'Guardar motivo y cerrar']) {
    const visited = [];
    let focused = false;
    for (let step = 0; step < 40 && !focused; step++) {
      await receptionPage.pressKey('Tab');
      const state = await receptionPage.evaluate(() => {
        const node = document.activeElement;
        const label = node.labels?.[0];
        return { tag: node.tagName, name: (node.getAttribute('aria-label') ??
          (label?.querySelector('span') ?? label)?.textContent ?? node.textContent).trim() };
      });
      visited.push(state.tag === 'BODY' ? 'BODY' : state.name || state.tag);
      focused = state.name === target;
    }
    assert.ok(focused, `Cash close control is keyboard reachable: ${target}; visited ${visited.join(' → ')}`);
    if (target === 'Motivo de la diferencia') {
      await receptionPage.insertText('Faltante en arqueo de prueba');
    } else await receptionPage.pressKey('Enter');
  }
  await receptionPage.waitForText('Confirmar motivo y cierre');
  await receptionPage.waitFor(() => document.activeElement?.textContent.trim() === 'Cancelar');
  await receptionPage.pressKey('Tab');
  assert.equal(await receptionPage.evaluate(() => document.activeElement?.textContent.trim()), 'Confirmar cierre');
  await receptionPage.pressKey('Enter');
  await receptionPage.waitForText('Caja cerrada.');
  await receptionPage.waitForText('S/ 100.00');
  await receptionPage.waitForText('S/ 120.00');
  await receptionPage.waitForText('-S/ 20.00');
  await receptionPage.waitForText('S/ 70.00');
  await receptionPage.assertNoOverflow(`${viewport.name}-reception-cash-closed`);

  await adminPage.goto(`${stack.webUrl}/resumen`);
  await adminPage.waitForText('Panel de Administración');
  await adminPage.waitForText('Total vendido');
  await adminPage.waitForText('S/ 140.00');
  await adminPage.waitForText('Cobros por medio de pago');
  await adminPage.assertNoOverflow(`${viewport.name}-admin-finance-unlocked`);

  // Loss of the staff session on a read removes the selected file (#138).
  await adminPage.goto(`${stack.webUrl}/admin`);
  await adminPage.click({ role: 'tab', name: 'Ficha del socio' });
  await findFile(mateo.dni);
  await adminPage.waitForText(mateo.name);
  await adminPage.evaluate(() => {
    const original = window.fetch;
    window.fetch = (url, ...args) => {
      if (!String(url).endsWith('/payments')) return original(url, ...args);
      window.fetch = original;
      return Promise.resolve(new Response('{"code":"unauthorized"}', { status: 401 }));
    };
  });
  await openFilePayments();
  await adminPage.waitForText('Tu sesión terminó. Inicia sesión otra vez.');
  assert.doesNotMatch(await adminPage.evaluate(() => document.body.innerText), /Mateo Rojas|Planes y saldo|Rutina activa/);

  // Mateo's no-attendance and workout denial were verified above. Now give him
  // an independent open visit so positive QR exit does not replace Lucía's DNI case.
  await receptionPage.fill({ label: 'DNI del socio' }, mateo.dni);
  await receptionPage.click({ role: 'button', name: 'Buscar socio' });
  await receptionPage.waitForText(mateo.name);
  await receptionPage.click({ tag: 'label', text: 'Comparé el DNI original con la persona.' });
  await receptionPage.click({ role: 'button', name: 'Registrar ingreso con DNI' });
  await receptionPage.waitForText('Mateo Rojas puede entrar.');
  await receptionPage.waitForText('1 de 30');

  await memberTwoPage.click({ role: 'button', name: 'Mostrar mi QR' });
  await memberTwoPage.waitForLocator('svg[aria-label="Código QR de ingreso"]');
  const mateoQr = await memberTwoPage.evaluate(() => document.querySelector('svg[aria-label="Código QR de ingreso"]').outerHTML);
  await receptionPage.evaluate(svg => { window.__qrSvgMarkup = svg; }, mateoQr);
  if (!await receptionPage.evaluate(() => !!document.querySelector('#exit-dni'))) {
    await receptionPage.click({ role: 'button', name: 'Registrar salida' });
  }
  await receptionPage.click({ role: 'button', name: 'Leer QR de salida' });
  await receptionPage.waitForText('Salida registrada.');
  await receptionPage.waitForText('0 de 30');
  await memberTwoPage.goto(`${stack.webUrl}/socios`);
  await memberTwoPage.waitForText('Inicia sesión');
  await memberTwoPage.fill({ label: 'DNI' }, mateo.dni);
  await memberTwoPage.fill({ label: 'Contraseña' }, memberTwoPass);
  await memberTwoPage.click({ role: 'button', name: 'Iniciar sesión' });
  await memberTwoPage.waitForLocator('#member-attendance td time + svg');
  assert.equal(await memberTwoPage.evaluate(() => document.querySelectorAll('#member-attendance td time + svg').length), 1);

  // Existing role screens worked above; direct Admin navigation must not mount the file (#138).
  for (const page of [receptionPage, trainerPage]) {
    await page.goto(`${stack.webUrl}/admin`);
    await page.waitForText('Acceso restringido');
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Ficha del socio|DNI del socio|Planes y saldo/);
  }
  await memberOnePage.goto(`${stack.webUrl}/admin`);
  await memberOnePage.waitForText('Iniciar sesión');
  assert.doesNotMatch(await memberOnePage.evaluate(() => document.body.innerText), /Ficha del socio|DNI del socio|Planes y saldo/);

  for (const page of [adminPage, receptionPage, trainerPage, memberOnePage, memberTwoPage]) {
    assert.deepEqual(page.errors, [], `Unexpected browser errors on ${viewport.name}: ${page.errors.join(' | ')}`);
  }
}

test('built member PWA serves its security headers when present and reloads offline', { timeout: 60000 }, async t => {
  const stack = await startE2eStack(webOutDir, adminSeed);
  t.after(() => stack.stop());

  if (existsSync(join(webOutDir, '_headers'))) {
    for (const path of ['/', '/socios', '/sw.js']) {
      const response = await fetch(stack.webUrl + path);
      const headers = response.headers;
      await response.text();
      assert.equal(response.status, 200, path);
      assert.match(headers.get('content-security-policy') ?? '', /(?:^|;\s*)img-src 'self' blob:(?:;|$)/, path);
      assert.equal(headers.get('strict-transport-security'), 'max-age=31536000', path);
      assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
      assert.equal(headers.get('x-frame-options'), 'DENY', path);
      assert.equal(headers.get('referrer-policy'), 'no-referrer', path);
      assert.equal(headers.get('permissions-policy'), 'camera=(self), microphone=(), geolocation=()', path);
    }
  } else {
    t.diagnostic('Static header assertions require a build containing _headers.');
  }

  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const memberUrl = stack.webUrl + '/socios';
  await page.goto(memberUrl);
  await page.waitForText('Inicia sesión');
  await page.waitFor(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active));
  await page.goto(memberUrl);
  await page.waitFor(() => Boolean(navigator.serviceWorker.controller));

  await page.goOffline();
  await page.goto(memberUrl);
  await page.waitForText('Sin conexión.');
  await page.waitForText('Inicia sesión');
  assert.deepEqual(await page.evaluate(() => ({
    online: navigator.onLine,
    servedByWorker: performance.getEntriesByType('navigation')[0].workerStart > 0,
    signInDisabled: [...document.querySelectorAll('button')].some(button =>
      button.textContent.trim() === 'Iniciar sesión' && button.disabled)
  })), { online: false, servedByWorker: true, signInDisabled: true });
});

test('browser E2E on synthetic D1 at mobile viewport (390x844)', { timeout: 120000 }, async t => {
  await runFullE2e(t, { name: 'mobile', width: 390, height: 844, mobile: true });
});

test('browser E2E on synthetic D1 at desktop viewport (1280x800)', { timeout: 120000 }, async t => {
  await runFullE2e(t, { name: 'desktop', width: 1280, height: 800, mobile: false });
});
