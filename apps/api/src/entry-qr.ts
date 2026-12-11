/// <reference types="@cloudflare/workers-types" />
import type { Hono } from 'hono';
import type { AppEnv } from './index.js';

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const text = new TextEncoder();
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };

async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(value))));
}

export async function entrySessionHash(cookie: string | undefined) {
  const cookies = (cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith('session='));
  const session = cookies.length === 1 ? cookies[0].slice(8) : '';
  return /^[0-9a-f]{64}$/.test(session) ? sha256(session) : undefined;
}

// QR_SIGNING_KEY_HEX must be an injected, even-length hexadecimal encoding of at least
// 32 cryptographically random bytes. Never commit or default the key; invalid means unavailable.
async function signingKey(value: string | undefined): Promise<CryptoKey | undefined> {
  if (!value || !/^(?:[0-9a-fA-F]{2}){32,}$/.test(value)) return undefined;
  const bytes = Uint8Array.from(value.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export function registerEntryQr(app: Hono<AppEnv>, clock: () => number) {
  app.post('/api/v1/me/entry-qr', async c => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json({ code: 'cross_origin', message: 'Cross-origin request denied.' }, 403);
    }
    const sessionHash = await entrySessionHash(c.req.header('cookie'));
    if (!sessionHash) return c.json(unauthorized, 401);
    const db = c.env.DB;
    if (!await db.prepare('SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?')
      .bind(sessionHash, clock()).first()) return c.json(unauthorized, 401);
    const key = await signingKey(c.env.QR_SIGNING_KEY_HEX);
    if (!key) return c.json({ code: 'qr_unavailable', message: 'QR signing unavailable.' }, 503);
    const handle = hex(crypto.getRandomValues(new Uint8Array(32)));
    const signature = hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, text.encode(handle))));
    const token = `${handle}.${signature}`;
    const tokenHash = await sha256(token);
    const now = clock();
    const expires = now + 60000;
    const result = await db.prepare(`
      INSERT INTO entry_qr_tokens (token_hash, member_id, expires_at, consumed_at)
      SELECT ?, member_id, ?, NULL FROM member_sessions WHERE token_hash = ? AND expires_at > ?`)
      .bind(tokenHash, expires, sessionHash, now).run();
    if (result.meta.changes !== 1) return c.json(unauthorized, 401);
    return c.json({ token, expiresAt: new Date(expires).toISOString() }, 201);
  });
}
