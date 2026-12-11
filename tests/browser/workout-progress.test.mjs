import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../../scripts/local-identity.mjs';
import { hashPassword } from '@gym/db';

const { createServer } = createRequire(new URL('../../apps/web/package.json', import.meta.url))('vite');

// After npm run build, run from the repo root with CHROME_PATH set to a local Chromium executable.
async function openBrowser(t, url) {
  assert.ok(process.env.CHROME_PATH, 'Set CHROME_PATH to a local Chromium executable');
  const profile = await mkdtemp(join(tmpdir(), 'gym-progress-test-'));
  const chrome = spawn(process.env.CHROME_PATH, ['--headless', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(async () => {
    if (chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
      const exited = once(chrome, 'exit');
      chrome.kill();
      await exited;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  let stderr = '';
  const debugUrl = await new Promise((resolve, reject) => {
    chrome.once('error', reject);
    chrome.once('exit', code => reject(new Error(`Chromium exited (${code}): ${stderr}`)));
    chrome.stderr.on('data', chunk => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on ws:\/\/(127\.0\.0\.1:\d+)/);
      if (match) resolve(`http://${match[1]}`);
    });
  });
  const [tab] = await (await fetch(`${debugUrl}/json/list`)).json();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  t.after(() => socket.close());
  await once(socket, 'open');
  let sequence = 0;
  async function command(method, params) {
    const id = ++sequence;
    const response = new Promise((resolve, reject) => {
      const listener = event => {
        const message = JSON.parse(event.data);
        if (message.id !== id) return;
        socket.removeEventListener('message', listener);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      };
      socket.addEventListener('message', listener);
    });
    socket.send(JSON.stringify({ id, method, params }));
    return response;
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await command('Page.navigate', { url });
  return async (action, argument) => {
    const response = await command('Runtime.evaluate', {
      expression: `(${action})(${JSON.stringify(argument)})`, awaitPromise: true, returnByValue: true
    });
    assert.ifError(response.exceptionDetails?.exception?.description);
    return response.result.value;
  };
}

test('member progress reads own saved kilos over time, including older pages and empty ranges', { timeout: 60_000 }, async t => {
  const now = Date.parse('2026-12-05T15:00:00Z');
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    const app = createStaffIdentityApp({ now: () => ${now} }); export default app;`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'workout-progress', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-workout-progress' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'workout-progress');
  await migrateIdentity(db);
  const password = 'synthetic-progress-password';
  const { salt, hash } = await hashPassword(password);
  await db.prepare("INSERT INTO staff (id,name,dni,email,role,created_at) VALUES ('admin','Admin','00000001','admin@example.test','Admin',?)").bind(now).run();
  for (const [id, dni] of [['own', '00000002'], ['other', '00000003']]) {
    await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at,password_salt,password_hash)
      VALUES (?,?,'Synthetic','1','Contact','1',?,?,?)`).bind(id, dni, now, salt, hash).run();
    await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
      list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
      VALUES (?,?,'monthly','2026-10-01','2026-11-01','2026-11-01',7000,0,0,7000,7000,'admin',?)`).bind(id, id, now).run();
    await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES (?,?,?,'[]')")
      .bind(id, id, id === 'own' ? 'Rutina A' : 'Rutina B').run();
  }
  const exercises = JSON.stringify([
    { exerciseId: 'squat', name: 'Sentadilla', measurementType: 'weight_repetitions' },
    { exerciseId: 'press', name: 'Press', measurementType: 'weight_repetitions' },
    { exerciseId: 'run', name: 'Carrera', measurementType: 'duration' }
  ]);
  const weight = (exerciseId, weightGrams) => ({ exerciseId, type: 'weight_repetitions', weightGrams, repetitions: 12 });
  const workout = (id, memberId, instant, sets, notes = null) => db.prepare(`INSERT INTO workout_sessions
    (id,member_id,membership_id,routine_id,day,exercises_json,started_at,local_date,status,sets_json,notes)
    VALUES (?,?,?,?,1,?,?,?,'completed',?,?)`)
    .bind(id, memberId, memberId, memberId, exercises, Date.parse(instant), instant.slice(0, 10), JSON.stringify(sets), notes);
  await db.batch([
    workout('new', 'own', '2026-12-02T16:00:00Z', [weight('squat', 25005), weight('squat', 22000), weight('press', 40000)], 'Nota del socio A'),
    ...Array.from({ length: 99 }, (_, i) => workout(`middle-${i}`, 'own', '2026-12-01T15:00:00Z', [
      { exerciseId: 'run', type: 'duration', durationSeconds: 30 }
    ])),
    workout('old', 'own', '2026-11-29T15:00:00Z', [weight('squat', 0)]),
    workout('older-than-range', 'own', '2026-10-15T15:00:00Z', [weight('squat', 60005)]),
    workout('other-only', 'other', '2026-12-02T16:00:00Z', [weight('squat', 999000)])
  ]);
  const web = await createServer({ root: resolve('apps/web'), server: { host: '127.0.0.1', port: 0,
    proxy: { '/api/v1': { target: (await worker.ready).origin } } } });
  t.after(() => web.close());
  await web.listen();
  const browser = await openBrowser(t, `http://127.0.0.1:${web.httpServer.address().port}/socios`);
  async function waitFor(label, condition) {
    for (let i = 0; i < 100; i++) {
      if (await browser(condition)) return;
      await delay(100);
    }
    assert.fail(`Browser did not show ${label}`);
  }
  const signIn = async dni => {
    await waitFor('sign-in form', () => !!document.querySelector('input[autocomplete="username"]'));
    await browser(({ dni, password }) => {
      const fill = (selector, value) => {
        const input = document.querySelector(selector);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      fill('[autocomplete="username"]', dni);
      fill('[autocomplete="current-password"]', password);
      document.querySelector('form').requestSubmit();
    }, { dni, password });
    await waitFor('enabled history form', () => !!document.querySelector('input[type="date"]:enabled'));
  };
  await signIn('00000002');
  const recordsText = () => browser(() => document.querySelector('[aria-labelledby=personal-records-title]')?.textContent);
  await waitFor('all-time records before loading history', () =>
    document.querySelector('[aria-labelledby=personal-records-title]')?.textContent.includes('60.005 kg'));
  assert.match(await recordsText(), /Press.*40 kg.*Sentadilla.*60\.005 kg/s);
  assert.doesNotMatch(await recordsText(), /999 kg|Carrera/);
  assert.deepEqual(await browser(() => [...document.querySelectorAll('[aria-labelledby=personal-records-title] time')]
    .map(time => time.dateTime)), ['2026-12-02', '2026-10-15']);
  const search = range => browser(([from, to]) => {
    const fields = [...document.querySelectorAll('input[type="date"]')];
    for (const [index, value] of [from, to].entries()) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(fields[index], value);
      fields[index].dispatchEvent(new Event('input', { bubbles: true }));
    }
    fields[0].form.requestSubmit();
  }, range);
  await search(['2026-11-28', '2026-12-05']);
  await waitFor('progress chart', () => !!document.querySelector('[role="img"][aria-label="Peso por fecha"]'));
  const click = label => browser(label => [...document.querySelectorAll('button, summary')].find(el => el.textContent.trim() === label).click(), label);
  const weights = () => browser(() => [...document.querySelectorAll('[aria-labelledby=progress-title] tbody tr')].map(row => row.cells[1].textContent.trim()));
  const selectExercise = id => browser(id => {
    const select = document.querySelector('[aria-labelledby=progress-title] select');
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, id);
  await selectExercise('squat');
  await click('Ver pesos por entrenamiento');
  assert.deepEqual(await weights(), ['25.005 kg, 22 kg']);
  assert.equal(await browser(() => document.body.textContent.includes('Carrera')), false);
  await click('Ver más');
  await waitFor('older weights', () => document.querySelectorAll('[aria-labelledby=progress-title] tbody tr').length === 2);
  assert.deepEqual(await weights(), ['0 kg', '25.005 kg, 22 kg']);
  const [old, light, heavy] = await browser(() => ['0 kg', '22 kg', '25.005 kg'].map(weight => {
    const point = document.querySelector(`[role="img"] [title$=" · ${weight}"]`);
    const { x, y } = point.getBoundingClientRect();
    return { x, y };
  }));
  assert.ok(old.x < light.x && light.x === heavy.x, 'older points plot to the left and same-day points align');
  assert.ok(heavy.y < light.y && light.y < old.y, 'heavier weights plot higher');
  await selectExercise('press');
  assert.deepEqual(await weights(), ['40 kg']);
  assert.equal(await browser(async () => (await fetch('/api/v1/members/other/workouts?from=2026-11-28&to=2026-12-05')).status), 404);
  assert.equal(await browser(() => document.documentElement.scrollWidth), 390);
  await search(['2026-12-01', '2026-12-01']);
  await waitFor('history without saved weights', () => document.body.textContent.includes('No registraste pesos en estas fechas.'));
  assert.equal(await browser(() => document.querySelector('[aria-label="Peso por fecha"]')), null);
  await search(['2026-12-04', '2026-12-05']);
  await waitFor('empty history', () => document.body.textContent.includes('No hay entrenamientos en esas fechas.'));
  assert.equal(await browser(() => document.querySelector('[aria-label="Peso por fecha"]')), null);

  assert.match(await recordsText(), /60\.005 kg/);
  await browser(() => window.dispatchEvent(new Event('offline')));
  await waitFor('offline records cleared', () => !document.querySelector('[aria-labelledby=personal-records-title]')?.textContent.includes('60.005 kg'));
  await browser(() => [...document.querySelectorAll('button')].find(el => el.textContent === 'Comprobar conexión').click());
  await waitFor('records restored after reconnecting', () =>
    document.querySelector('[aria-labelledby=personal-records-title]')?.textContent.includes('60.005 kg'));

  for (const detection of ['QR', 'workout']) {
    await search(['2026-12-02', '2026-12-02']);
    await waitFor('first member’s chart and routine', () => !!document.querySelector('[aria-label="Peso por fecha"]') &&
      document.body.textContent.includes('Rutina A'));
    await click('Ver detalle');
    await waitFor('first member’s saved notes and sets', () => document.querySelector('textarea')?.value === 'Nota del socio A' &&
      [...document.querySelectorAll('[aria-labelledby="workout-title"] input')].some(el => el.value === '25.005'));

    if (detection === 'QR') {
      // Hold a real, successful workout response while the QR request detects the lost session.
      await browser(() => {
        const fetchNormally = window.fetch;
        window.fetch = async (path, options) => {
          const response = await fetchNormally(path, options);
          if (path !== '/api/v1/workouts/new') return response;
          window.fetch = fetchNormally;
          if (!response.ok) throw new Error(`Expected workout detail, got ${response.status}`);
          const json = response.json.bind(response);
          response.json = async () => {
            const workout = await json();
            await new Promise(resolve => { window.releaseWorkout = resolve; });
            return workout;
          };
          return response;
        };
      });
      await click('Volver a cargar');
      await waitFor('pending workout response', () => typeof window.releaseWorkout === 'function');
    }

    assert.equal(await browser(async () => (await fetch('/api/v1/sessions/current', { method: 'DELETE' })).status), 204);
    await click(detection === 'QR' ? 'Mostrar mi QR' : 'Volver a cargar');
    await signIn('00000003');
    await waitFor('second member’s records', () =>
      document.querySelector('[aria-labelledby=personal-records-title]')?.textContent.includes('999 kg'));
    assert.doesNotMatch(await recordsText(), /60\.005 kg|Press/);
    await waitFor('second member’s routine', () => document.body.textContent.includes('Rutina B'));
    assert.equal(await browser(() => document.querySelector('[aria-label="Peso por fecha"]') !== null), false, `${detection}: prior chart`);
    assert.equal(await browser(() => document.querySelector('[aria-labelledby="workout-title"]') !== null), false, `${detection}: prior workout editor`);
    assert.equal(await browser(() => document.body.textContent.includes('Rutina A')), false, `${detection}: prior routine`);

    if (detection === 'QR') {
      await browser(async () => {
        window.releaseWorkout();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.equal(await browser(() => document.querySelector('[aria-labelledby="workout-title"]') !== null), false, 'late workout response');
    }
    await search(['2026-12-02', '2026-12-02']);
    await waitFor('second member’s chart', () => !!document.querySelector('[aria-label="Peso por fecha"]'));
    await selectExercise('squat');
    await click('Ver pesos por entrenamiento');
    assert.deepEqual(await weights(), ['999 kg']);

    if (detection === 'QR') {
      assert.equal(await browser(async () => (await fetch('/api/v1/sessions/current', { method: 'DELETE' })).status), 204);
      await click('Mostrar mi QR');
      await signIn('00000002');
    }
  }
});
