import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findBrowserExecutable } from './browser-cdp.mjs';

const keySpec = {
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 },
  'Shift+Tab': { key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35, nativeVirtualKeyCode: 35 },
  Enter: { key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 }
};

export async function openCdpBrowser(t) {
  const executable = findBrowserExecutable();
  const userDataDir = mkdtempSync(join(tmpdir(), 'gym-a11y-chrome-'));
  let chromeClosed = false;
  let ws = null;
  let seq = 0;
  let cleanupPromise = null;
  const pending = new Map();
  const listeners = new Map();
  const rejectAllPending = reason => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    for (const entry of pending.values()) entry.reject(err);
    pending.clear();
  };

  const chrome = spawn(executable, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-gpu',
    '--mute-audio',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : [])
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const chromeClosePromise = new Promise(resolve => {
    chrome.once('close', () => { chromeClosed = true; resolve(); });
    chrome.once('error', () => { chromeClosed = true; resolve(); });
  });

  const cleanup = () => {
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
      rejectAllPending('CDP browser closed');
      let sentBrowserClose = false;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ id: ++seq, method: 'Browser.close', params: {} }));
          sentBrowserClose = true;
        } catch {}
      }
      const waitClose = ms => new Promise(resolve => {
        const timer = setTimeout(resolve, ms);
        chromeClosePromise.then(() => { clearTimeout(timer); resolve(); });
      });
      if (sentBrowserClose && !chromeClosed) await waitClose(1000);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try { ws.close(); } catch {}
      }
      if (!chromeClosed && chrome.exitCode === null && chrome.signalCode === null && chrome.pid !== undefined) {
        try { chrome.kill(); } catch {}
        await waitClose(3000);
        if (!chromeClosed && chrome.exitCode === null && chrome.signalCode === null) {
          try { chrome.kill('SIGKILL'); } catch {}
          await waitClose(1000);
        }
      }
      chrome.stderr?.destroy();
      rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    })();
    return cleanupPromise;
  };
  t.after(cleanup);

  try {
    let stderr = '';
    const wsUrl = await new Promise((resolve, reject) => {
      const onData = chunk => {
        stderr += chunk;
        const match = /DevTools listening on (ws:\/\/[^\r\n]+)/.exec(stderr);
        if (match) { finish(); resolve(match[1]); }
      };
      const onError = err => { finish(); reject(err); };
      const onClose = code => { finish(); reject(new Error(`Browser exited (${code}): ${stderr}`)); };
      const timer = setTimeout(() => { finish(); reject(new Error(`Browser startup timeout: ${stderr}`)); }, 15000);
      const finish = () => {
        clearTimeout(timer);
        chrome.stderr.off('data', onData);
        chrome.off('error', onError);
        chrome.off('close', onClose);
      };
      chrome.stderr.setEncoding('utf8').on('data', onData);
      chrome.once('error', onError);
      chrome.once('close', onClose);
    });

    const debugOrigin = `http://${new URL(wsUrl).host}`;
    const res = await fetch(`${debugOrigin}/json/list`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`CDP /json/list failed (${res.status})`);
    const tabs = await res.json();
    const targetWsUrl = tabs.find(tab => tab?.webSocketDebuggerUrl)?.webSocketDebuggerUrl;
    if (!targetWsUrl) throw new Error(`Missing CDP target WebSocket URL: ${JSON.stringify(tabs)}`);

    ws = new WebSocket(targetWsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { finish(); reject(new Error('CDP WebSocket open timeout')); }, 10000);
      const onOpen = () => { finish(); resolve(); };
      const onError = event => { finish(); reject(new Error(`CDP WebSocket error: ${event.message ?? 'failed'}`)); };
      const onClose = event => { finish(); reject(new Error(`CDP WebSocket closed before open (${event.code})`)); };
      const finish = () => {
        clearTimeout(timer);
        ws.removeEventListener('open', onOpen);
        ws.removeEventListener('error', onError);
        ws.removeEventListener('close', onClose);
      };
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onError);
      ws.addEventListener('close', onClose);
    });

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
      const set = listeners.get(msg.method);
      if (set) for (const fn of set) fn(msg.params);
    });
    ws.addEventListener('close', event => {
      rejectAllPending(new Error(`CDP WebSocket closed (${event.code})`));
    });
    ws.addEventListener('error', event => {
      rejectAllPending(new Error(`CDP WebSocket error: ${event.message ?? 'failed'}`));
    });

    const send = (method, params = {}) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error(`CDP ${method}: WebSocket not open (state=${ws?.readyState})`));
      }
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { method, resolve, reject });
        try {
          ws.send(JSON.stringify({ id, method, params }));
        } catch (err) {
          pending.delete(id);
          reject(err);
        }
      });
    };
    const on = (method, fn) => {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method)?.delete(fn);
    };

    await Promise.all([send('Page.enable'), send('Runtime.enable')]);

    const evaluate = async (fn, ...args) => {
      const res = await send('Runtime.evaluate', {
        expression: `(${fn.toString()})(...${JSON.stringify(args)})`,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'Eval error');
      }
      return res.result?.value;
    };

    const waitFor = async (fn, args = [], label = 'condition') => {
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const ok = await evaluate(fn, ...args);
        if (ok) return ok;
        await new Promise(r => setTimeout(r, 40));
      }
      const text = await evaluate(() => document.body?.innerText?.slice(0, 600) ?? '').catch(() => '');
      throw new Error(`Timed out waiting for ${label}\nBody:\n${text}`);
    };

    const goto = async url => {
      let clean = () => {};
      const loaded = new Promise((resolve, reject) => {
        let off = () => {};
        let timer;
        const onClose = () => { clean(); reject(new Error(`CDP closed during navigation to ${url}`)); };
        clean = () => {
          clearTimeout(timer);
          off();
          ws?.removeEventListener('close', onClose);
        };
        timer = setTimeout(() => { clean(); reject(new Error(`Timed out waiting for Page.loadEventFired: ${url}`)); }, 15000);
        off = on('Page.loadEventFired', () => { clean(); resolve(); });
        ws.addEventListener('close', onClose);
      });
      try {
        await send('Page.navigate', { url });
        await loaded;
      } finally {
        clean();
      }
      await waitFor(() => document.readyState === 'complete', [], 'document ready');
    };

    const pressKey = async name => {
      const spec = keySpec[name];
      assert.ok(spec, `Unknown key: ${name}`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...spec });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...spec });
    };

    return { send, evaluate, waitFor, goto, pressKey };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
