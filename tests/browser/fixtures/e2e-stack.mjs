import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const require = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const { build: viteBuild } = require('vite');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function readStaticHeaders(outDir) {
  const file = join(outDir, '_headers');
  if (!existsSync(file)) return {};

  const [pattern, ...lines] = readFileSync(file, 'utf8').split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'));
  assert.equal(pattern, '/*', 'The browser fixture supports one catch-all _headers rule');
  return Object.fromEntries(lines.map(line => {
    const pair = /^([\w-]+):\s*(.+)$/.exec(line);
    assert.ok(pair, `Unsupported line in built _headers: ${line}`);
    return [pair[1].toLowerCase(), pair[2]];
  }));
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([head, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** Generates a valid synthetic RGBA PNG image without external image packages. */
export function createSyntheticPng(width = 8, height = 8) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rowSize = 1 + width * 4;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const row = y * rowSize;
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const px = row + 1 + x * 4;
      raw[px] = 40; raw[px + 1] = 110; raw[px + 2] = 180; raw[px + 3] = 255;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

/** Builds @gym/web into an isolated temporary directory without modifying the checkout. */
export async function buildWebApp(outDir) {
  await viteBuild({
    root: resolve('apps/web'),
    configFile: resolve('apps/web/vite.config.ts'),
    mode: 'production',
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true }
  });
}

function runOperator(stateDir, command, input = '') {
  const result = spawnSync(process.execPath, ['scripts/identity-operator.mjs', command, '--state-dir', stateDir], {
    input, encoding: 'utf8'
  });
  assert.equal(result.status, 0, `identity-operator ${command} failed: ${result.stderr}`);
}

/** Starts an isolated Miniflare D1/R2 API + static/proxy web server on ephemeral ports. */
export async function startE2eStack(webOutDir, adminAccount) {
  const staticHeaders = readStaticHeaders(webOutDir);
  const stateDir = mkdtempSync(join(tmpdir(), 'gym-e2e-d1-'));
  let apiChild, apiExited = false, httpServer;
  const cleanupFiles = () => rmSync(stateDir, { recursive: true, force: true });

  try {
    runOperator(stateDir, 'migrate');
    runOperator(stateDir, 'bootstrap', JSON.stringify(adminAccount));

    const env = {
      ...process.env,
      QR_SIGNING_KEY_HEX: randomBytes(32).toString('hex'),
      GYM_LOCAL_MEDICAL_KEY_HEX: randomBytes(32).toString('hex')
    };
    apiChild = spawn(process.execPath, ['scripts/dev-api.mjs', '--state-dir', stateDir, '--port', '0'], {
      env, stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    });
    let stdout = '', stderr = '';
    apiChild.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    apiChild.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    const apiClose = new Promise(resolveExit => apiChild.once('close', code => { apiExited = true; resolveExit(code); }));
    const apiUrl = await new Promise((resolveUrl, rejectUrl) => {
      const timer = setTimeout(() => rejectUrl(new Error(`API startup timeout: ${stderr}`)), 20000);
      apiChild.stdout.on('data', () => {
        if (stdout.includes('\n')) { clearTimeout(timer); resolveUrl(stdout.trim()); }
      });
      apiChild.once('error', err => { clearTimeout(timer); rejectUrl(err); });
      apiChild.once('close', code => { clearTimeout(timer); rejectUrl(new Error(`API exited (${code}): ${stderr}`)); });
    });
    const apiPort = Number(new URL(apiUrl).port);

    const indexHtml = readFileSync(join(webOutDir, 'index.html'));
    httpServer = createServer((req, res) => {
      const reqPath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      if (reqPath === '/api/v1' || reqPath.startsWith('/api/v1/')) {
        // Preserve Host header so API's same-origin CSRF check matches the browser's Origin.
        const proxyReq = httpRequest({
          hostname: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: req.headers
        }, proxyRes => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res);
        });
        proxyReq.on('error', () => {
          if (!res.headersSent) res.writeHead(502);
          res.end('API proxy error');
        });
        req.pipe(proxyReq);
        return;
      }
      const relative = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const candidate = resolve(webOutDir, relative);
      const safeInside = candidate === webOutDir || candidate.startsWith(webOutDir + (webOutDir.endsWith('\\') || webOutDir.endsWith('/') ? '' : process.platform === 'win32' ? '\\' : '/'));
      if (safeInside && existsSync(candidate) && statSync(candidate).isFile()) {
        res.writeHead(200, { 'content-type': mimeTypes[extname(candidate)] ?? 'application/octet-stream', ...staticHeaders });
        res.end(readFileSync(candidate));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...staticHeaders });
      res.end(indexHtml);
    });

    await new Promise(resolveListen => httpServer.listen(0, '127.0.0.1', resolveListen));
    const webPort = httpServer.address().port;
    const webUrl = `http://127.0.0.1:${webPort}`;

    return {
      webUrl,
      apiUrl,
      webPort,
      apiPort,
      stateDir,
      writeSyntheticPng(filename = 'synthetic-photo.png') {
        const filePath = join(stateDir, filename);
        writeFileSync(filePath, createSyntheticPng(16, 16));
        return filePath;
      },
      async stop() {
        if (httpServer) {
          httpServer.closeAllConnections?.();
          await new Promise(r => httpServer.close(r));
        }
        let exitCode = 0;
        if (apiChild && !apiExited) {
          if (apiChild.connected) apiChild.send({ type: 'shutdown' });
          else apiChild.kill('SIGTERM');
          exitCode = await apiClose;
        }
        if (exitCode === 0) cleanupFiles();
      }
    };
  } catch (error) {
    if (httpServer) { httpServer.closeAllConnections?.(); httpServer.close(); }
    if (apiChild && !apiExited) {
      if (apiChild.connected) apiChild.send({ type: 'shutdown' });
      else apiChild.kill('SIGTERM');
    }
    cleanupFiles();
    throw error;
  }
}
