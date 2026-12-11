import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { launchBrowser } from './fixtures/browser-cdp.mjs';

test('failed Chrome launch removes its temporary profile and reports the startup error', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'gym-launch-test-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  for (const key of ['TEMP', 'TMP', 'TMPDIR', 'GYM_E2E_BROWSER']) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = key === 'GYM_E2E_BROWSER' ? process.execPath : temp;
  }

  // Node rejects Chrome's arguments and exits without opening a DevTools socket.
  await assert.rejects(launchBrowser(), /Browser exited \(\d+\): .*bad option/s);
  assert.deepEqual(readdirSync(temp), []);
});
