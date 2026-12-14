import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browserCandidates = () => [
  process.env.GYM_E2E_BROWSER,
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  ...(process.platform === 'win32' ? [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ] : process.platform === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ] : [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'
  ])
].filter(Boolean);

/** Finds an installed Chromium-based executable for headless browser verification. */
export function findBrowserExecutable() {
  const candidates = browserCandidates();
  const found = candidates.find(path => existsSync(path));
  if (!found) {
    throw new Error(`No Chromium/Chrome/Edge executable found. Checked: ${candidates.join(', ')}. Set GYM_E2E_BROWSER.`);
  }
  return found;
}

/** Minimal CDP WebSocket client using Node 24's built-in WebSocket. */
async function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', event => reject(new Error(`CDP socket error: ${event.message ?? 'failed'}`)), { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', event => {
    const msg = JSON.parse(String(event.data));
    if (msg.id !== undefined) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
      else entry.resolve(msg.result);
      return;
    }
    const handlers = listeners.get(msg.method);
    if (handlers) for (const fn of handlers) fn(msg.params);
  });
  ws.addEventListener('close', () => {
    for (const entry of pending.values()) entry.reject(new Error(`CDP ${entry.method}: socket closed`));
    pending.clear();
  });
  return {
    send(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { method, resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method)?.delete(fn);
    },
    close() {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
    }
  };
}

/** Browser-side locator helper serialized into Runtime.evaluate expressions. */
const browserLocateSource = `function __locate(spec) {
  const norm = s => (s || '').replace(/\\s+/g, ' ').trim();
  const matches = (text, target) => {
    const clean = norm(text);
    if (!target) return true;
    if (target && typeof target === 'object' && target.__re) {
      return new RegExp(target.__re, target.flags || '').test(clean);
    }
    return clean === norm(target);
  };
  const visible = el => {
    if (!el || !el.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  let root = document;
  if (spec.within) {
    const foundRoot = __locate(spec.within);
    if (!foundRoot) return null;
    root = foundRoot;
  }
  const index = spec.index ?? 0;
  const pick = list => list.filter(visible)[index] || null;
  if (typeof spec === 'string') return pick([...root.querySelectorAll(spec)]);
  if (spec.selector) return pick([...root.querySelectorAll(spec.selector)]);
  if (spec.label !== undefined) {
    const results = [];
    for (const lbl of root.querySelectorAll('label')) {
      if (!visible(lbl)) continue;
      // Match either full label text or the first span text (Field wraps <span>Label</span><input/>).
      const span = lbl.querySelector('span');
      if (matches(lbl.textContent, spec.label) || (span && matches(span.textContent, spec.label))) {
        const ctrl = lbl.control || lbl.querySelector('input,select,textarea,button');
        if (ctrl && visible(ctrl)) results.push(ctrl);
      }
    }
    for (const el of root.querySelectorAll('[aria-label]')) {
      if (visible(el) && matches(el.getAttribute('aria-label'), spec.label) && !results.includes(el)) {
        results.push(el);
      }
    }
    return results[index] || null;
  }
  if (spec.role !== undefined) {
    const selMap = {
      button: 'button, [role="button"], input[type="submit"], input[type="button"]',
      link: 'a[href], [role="link"]',
      tab: '[role="tab"]',
      radio: 'input[type="radio"], [role="radio"]',
      checkbox: 'input[type="checkbox"], [role="checkbox"]',
      heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]'
    };
    const candidates = [...root.querySelectorAll(selMap[spec.role] || '[role="' + spec.role + '"]')];
    const filtered = candidates.filter(el => {
      if (!visible(el)) return false;
      const aria = el.getAttribute('aria-label');
      const labelledBy = el.getAttribute('aria-labelledby');
      const labelText = labelledBy ? document.getElementById(labelledBy)?.textContent : '';
      return matches(aria, spec.name) || matches(labelText, spec.name) || matches(el.textContent, spec.name);
    });
    return filtered[index] || null;
  }
  if (spec.text !== undefined) {
    const candidates = [...root.querySelectorAll(spec.tag || 'button,a,summary,label,h1,h2,h3,p,li,div,span')];
    return pick(candidates.filter(el => matches(el.textContent, spec.text)));
  }
  return null;
}`;

function serializeSpec(spec) {
  if (typeof spec === 'string') return spec;
  const encode = v => v instanceof RegExp ? { __re: v.source, flags: v.flags } : v;
  const out = {};
  for (const [k, v] of Object.entries(spec)) {
    out[k] = k === 'within' ? serializeSpec(v) : encode(v);
  }
  return out;
}

/** Launches a headless Chromium/Chrome/Edge instance with an isolated temporary user data dir. */
export async function launchBrowser() {
  const executable = findBrowserExecutable();
  const userDataDir = mkdtempSync(join(tmpdir(), 'gym-chrome-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-gpu',
    '--mute-audio',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : [])
  ];
  const child = spawn(executable, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise(resolve => child.once('close', resolve));
  let stderr = '';
  let debugOrigin;
  let browser;
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Browser startup timeout. stderr: ${stderr}`)), 15000);
      child.stderr.setEncoding('utf8').on('data', chunk => {
        stderr += chunk;
        const match = /DevTools listening on (ws:\/\/[^\r\n]+)/.exec(stderr);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      child.once('error', err => { clearTimeout(timer); reject(err); });
      child.once('close', code => { clearTimeout(timer); reject(new Error(`Browser exited (${code}): ${stderr}`)); });
    });
    debugOrigin = `http://${new URL(wsUrl).host}`;
    browser = await cdpClient(wsUrl);
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    child.stderr.destroy();
    await exited;
    rmSync(userDataDir, { recursive: true, force: true });
    throw error;
  }
  const contexts = [];

  async function newContext() {
    const { browserContextId } = await browser.send('Target.createBrowserContext');
    contexts.push(browserContextId);
    const pages = [];

    async function newPage() {
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const list = await (await fetch(`${debugOrigin}/json/list`)).json();
      const target = list.find(item => item.id === targetId);
      if (!target?.webSocketDebuggerUrl) throw new Error(`Missing debugger URL for target ${targetId}`);
      const cdp = await cdpClient(target.webSocketDebuggerUrl);
      await Promise.all([cdp.send('Page.enable'), cdp.send('Runtime.enable'), cdp.send('DOM.enable')]);
      const errors = [];
      cdp.on('Runtime.exceptionThrown', params => {
        const text = params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? 'Uncaught exception';
        errors.push(`PageException: ${text}`);
      });
      cdp.on('Runtime.consoleAPICalled', params => {
        if (params.type === 'error') {
          const text = params.args.map(a => a.value ?? a.description ?? '').join(' ');
          errors.push(`ConsoleError: ${text}`);
        }
      });

      const page = {
        errors,
        async setViewport({ width, height, mobile = false }) {
          await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
        },
        async addInitScript(source) {
          await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source });
        },
        async goOffline() {
          await cdp.send('Network.emulateNetworkConditions', {
            offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
          });
        },
        async goto(url) {
          const loaded = new Promise(resolve => {
            const off = cdp.on('Page.loadEventFired', () => { off(); resolve(); });
          });
          await cdp.send('Page.navigate', { url });
          await loaded;
          await page.waitFor(() => document.readyState === 'complete');
        },
        async evaluate(fn, ...args) {
          const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
          const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (res.exceptionDetails) {
            throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'Evaluation failed');
          }
          return res.result?.value;
        },
        async waitFor(fn, args = [], { timeout = 15000, message = 'Timed out waiting for condition' } = {}) {
          const deadline = Date.now() + timeout;
          while (Date.now() < deadline) {
            const value = await page.evaluate(fn, ...args);
            if (value) return value;
            await new Promise(r => setTimeout(r, 40));
          }
          const diag = await page.evaluate(() => ({
            url: window.location.href,
            text: (document.body?.innerText || '').slice(0, 800)
          })).catch(() => ({ url: 'unknown', text: '' }));
          throw new Error(`${message}\nURL: ${diag.url}\nErrors: ${errors.join(' | ') || 'none'}\nBody:\n${diag.text}`);
        },
        async waitForText(pattern, options = {}) {
          const spec = pattern instanceof RegExp ? { __re: pattern.source, flags: pattern.flags } : String(pattern);
          return page.waitFor(p => {
            const text = (document.body?.innerText || '').replace(/\s+/g, ' ');
            return typeof p === 'string' ? text.includes(p.replace(/\s+/g, ' ')) : new RegExp(p.__re, p.flags).test(text);
          }, [spec], { message: `Timed out waiting for text ${String(pattern)}`, ...options });
        },
        async waitForLocator(spec, { mustBeEnabled = false, mustBePointerTarget = false, timeout = 15000 } = {}) {
          const encoded = serializeSpec(spec);
          return page.waitFor(new Function('spec', 'enabled', 'pointerTarget', 'src', `
            const locate = eval('(' + src + ')');
            const el = locate(spec);
            if (!el) return null;
            if (enabled && (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset:disabled'))) return null;
            el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            return new Promise(resolve => {
              const measure = () => {
                if (!el.isConnected) return resolve(null);
                const r = el.getBoundingClientRect();
                const x = r.left + r.width / 2;
                const y = r.top + r.height / 2;
                if (pointerTarget && !el.contains(document.elementFromPoint(x, y))) return resolve(null);
                resolve({ x, y, tag: el.tagName });
              };
              // Prefer a rendered frame for input, but do not depend on it arriving.
              const fallback = setTimeout(() => {
                cancelAnimationFrame(frame);
                measure();
              }, 120);
              const frame = requestAnimationFrame(() => {
                clearTimeout(fallback);
                measure();
              });
            });
          `), [encoded, mustBeEnabled, mustBePointerTarget, browserLocateSource], {
            timeout, message: `Element not ready: ${JSON.stringify(encoded)}`
          });
        },
        async click(spec, options = {}) {
          const box = await page.waitForLocator(spec, { ...options, mustBeEnabled: true, mustBePointerTarget: true });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
        },
        async pressKey(key) {
          const code = { Tab: 9, Enter: 13 }[key];
          if (!code) throw new Error(`Unsupported test key: ${key}`);
          const spec = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code,
            ...(key === 'Enter' ? { text: '\r' } : {}) };
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...spec });
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...spec });
        },
        async insertText(text) {
          await cdp.send('Input.insertText', { text });
        },
        async fill(spec, value) {
          const encoded = serializeSpec(spec);
          await page.waitForLocator(spec, { mustBeEnabled: true });
          await page.evaluate(new Function('spec', 'val', 'src', `
            const locate = eval('(' + src + ')');
            const el = locate(spec);
            if (!el) throw new Error('Input disappeared');
            el.focus();
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
            setter.call(el, String(val));
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          `), encoded, value, browserLocateSource);
        },
        async select(spec, value) {
          const encoded = serializeSpec(spec);
          await page.waitForLocator(spec, { mustBeEnabled: true });
          const selected = await page.evaluate(new Function('spec', 'val', 'src', `
            const locate = eval('(' + src + ')');
            const el = locate(spec);
            if (!el) throw new Error('Select disappeared');
            const opt = [...el.options].find(o => o.value === val || o.textContent.trim() === val);
            if (!opt) return null;
            const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
            setter.call(el, opt.value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return opt.value;
          `), encoded, value, browserLocateSource);
          assert.notEqual(selected, null, `Option ${value} not found for ${JSON.stringify(encoded)}`);
        },
        async setFileInput(spec, filePath) {
          const encoded = serializeSpec(spec);
          const expression = `(${new Function('spec', 'src', `
            const locate = eval('(' + src + ')');
            return locate(spec);
          `).toString()})(${JSON.stringify(encoded)}, ${JSON.stringify(browserLocateSource)})`;
          const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: false });
          if (!res.result?.objectId) throw new Error(`File input not found: ${JSON.stringify(encoded)}`);
          await cdp.send('DOM.setFileInputFiles', { files: [filePath], objectId: res.result.objectId });
        },
        async assertNoOverflow(label = '') {
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth
          }));
          assert.ok(metrics.scrollWidth <= metrics.innerWidth,
            `Horizontal overflow${label ? ` (${label})` : ''}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`);
          return metrics;
        },
        async close() {
          cdp.close();
          await browser.send('Target.closeTarget', { targetId }).catch(() => {});
        }
      };
      pages.push(page);
      return page;
    }

    async function close() {
      for (const page of pages) await page.close().catch(() => {});
      await browser.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
    }
    return { newPage, close };
  }

  async function close() {
    for (const id of contexts) await browser.send('Target.disposeBrowserContext', { browserContextId: id }).catch(() => {});
    await browser.send('Browser.close').catch(() => {});
    browser.close();
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      child.stderr.destroy();
    }, 3000);
    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
    rmSync(userDataDir, { recursive: true, force: true });
  }

  return { newContext, close };
}
