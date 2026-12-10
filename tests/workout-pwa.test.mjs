import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { loadConfigFromFile } = require('vite');

const origin = 'http://localhost:5173';
async function builtWorker(bundle) {
  const result = await loadConfigFromFile({ command: 'build', mode: 'production' }, 'apps/web/vite.config.ts');
  const plugin = result.config.plugins.find(p => p.name === 'gym-static-worker');
  assert.ok(plugin, 'build must generate an asset-versioned service worker');
  plugin.configResolved({ root: resolve('apps/web') });
  let emitted;
  await plugin.generateBundle.call({ emitFile: file => { emitted = file; } }, {}, bundle);
  assert.equal(emitted.fileName, 'sw.js');
  return emitted.source;
}
const bundle = (js = 'console.log(1)', html = '<script src="/assets/app-a.js"></script>') => ({
  'index.html': { type: 'asset', fileName: 'index.html', source: html },
  'assets/app-a.js': { type: 'chunk', fileName: 'assets/app-a.js', code: js },
  'assets/app-a.css': { type: 'asset', fileName: 'assets/app-a.css', source: 'body{}' },
  ...Object.fromEntries(['work-sans-latin-a.woff2', 'work-sans-latin-ext-a.woff2', 'squat-a.webp'].map(name =>
    ['assets/' + name, { type: 'asset', fileName: 'assets/' + name, source: new Uint8Array([1]) }]))
});
function worker(source) {
  const handlers = {}, stores = new Map(), requests = [], deleted = [];
  class Request {
    constructor(url, options = {}) { this.url = new URL(url, origin).href; Object.assign(this, options); }
  }
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async put(request, response) { store.set(request.url, response); },
        async match(request, options) { assert.equal(options.ignoreVary, true); return store.get(request.url); }
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { deleted.push(name); return stores.delete(name); }
  };
  const self = { location: new URL(origin + '/sw.js'), addEventListener: (type, fn) => { handlers[type] = fn; } };
  const fetch = async request => { requests.push(request); return { ok: true, redirected: false, type: 'basic', url: request.url, clone() { return this; } }; };
  vm.runInNewContext(source, { self, URL, Request, caches, fetch });
  async function lifecycle(type) { let promise; handlers[type]({ waitUntil(p) { promise = p; } }); await promise; }
  async function dispatch(url, method = 'GET') {
    let response;
    handlers.fetch({ request: { url, method }, respondWith(p) { response = p; } });
    return response ? await response : undefined;
  }
  return { lifecycle, dispatch, stores, requests, deleted };
}

test('build generates content-versioned allowlist for concrete built assets', async () => {
  const first = await builtWorker(bundle());
  assert.equal(first, await builtWorker(bundle()));
  assert.notEqual(first, await builtWorker(bundle('console.log(2)')));
  assert.notEqual(first, await builtWorker(bundle(undefined, 'different html')));
  const w = worker(first);
  await w.lifecycle('install');
  const paths = w.requests.map(r => new URL(r.url).pathname).sort();
  const manifest = JSON.parse(await readFile(new URL('../apps/web/public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.start_url, '/socios');
  assert.equal(manifest.id, '/', 'existing installations keep the same app identity');
  assert.deepEqual(paths, ['/', '/assets/app-a.css', '/assets/app-a.js', '/assets/work-sans-latin-a.woff2', '/icon.svg', '/manifest.webmanifest'].sort());
  for (const request of w.requests) {
    assert.equal(request.cache, 'reload');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
  }
});

test('static cache is exact and private or untrusted requests bypass it', async () => {
  const w = worker(await builtWorker(bundle()));
  await w.lifecycle('install');
  const count = w.requests.length;
  assert.ok(await w.dispatch(origin + '/assets/app-a.js'));
  assert.equal((await w.dispatch(origin + '/socios')).url, origin + '/');
  assert.equal(w.requests.length, count, 'offline static requests use the precache');
  for (const [url, method] of [[origin + '/index.html', 'GET'], [origin + '/api/v1/me/balance', 'GET'], [origin + '/api/v1/me/workouts', 'POST'], [origin + '/assets/app-a.js?private=1', 'GET'], ['http://other.test/assets/app-a.js', 'GET'], [origin + '/unlisted', 'GET'], [origin + '/assets/app-a.js', 'POST']]) {
    assert.equal(await w.dispatch(url, method), undefined);
  }
});

test('activation deletes only superseded gym static caches', async () => {
  const w = worker(await builtWorker(bundle()));
  await w.lifecycle('install');
  const current = [...w.stores.keys()][0];
  w.stores.set('gym-static-v1', new Map());
  w.stores.set('other-app-cache', new Map());
  await w.lifecycle('activate');
  assert.deepEqual(w.deleted, ['gym-static-v1']);
  assert.ok(w.stores.has(current));
  assert.ok(w.stores.has('other-app-cache'));
});

test('service worker registration is production-only', async () => {
  const app = await readFile(new URL('../apps/web/src/member-app.tsx', import.meta.url), 'utf8');
  assert.match(app, /import\.meta\.env\.PROD\s*&&\s*'serviceWorker' in navigator/);
});
