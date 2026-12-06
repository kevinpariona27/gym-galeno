import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

export type LocalMail = { kind: 'email_verification' | 'password_recovery'; to: string; token: string };
export type SendLocalMail = (message: LocalMail) => void | Promise<void>;

const ttl = 30 * 60 * 1000;
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const invalid = { code: 'invalid_verification', message: 'Invalid verification credential.' };
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const digest = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
const tokenBody = z.strictObject({ token: z.string().regex(/^[0-9a-f]{64}$/) });
const accounts = `
  SELECT 'member' AS kind, m.id, m.email, COALESCE(v.generation, 0) AS generation, v.verified_at
  FROM member_sessions AS s
  JOIN members AS m ON m.id = s.member_id
  LEFT JOIN member_email_verification AS v ON v.member_id = m.id
  WHERE s.token_hash = ? AND s.expires_at > ?
  UNION ALL
  SELECT 'staff', a.id, a.email, 0, v.verified_at
  FROM staff_sessions AS s
  JOIN staff AS a ON a.id = s.staff_id
  LEFT JOIN staff_email_verification AS v ON v.staff_id = a.id AND v.email = a.email
  WHERE s.token_hash = ? AND s.expires_at > ? AND a.must_change_password = 0`;

export function registerEmailVerification(app: Hono<AppEnv>, clock: () => number, send?: SendLocalMail) {
  const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) return c.json(unauthorized, 401);
    const cookies = (c.req.header('cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = await digest(token);
    const now = clock();
    const result = await c.env.DB.prepare(accounts).bind(hash, now, hash, now).all();
    if (result.results.length !== 1) return c.json(unauthorized, 401);
    c.set('emailSessionHash', hash);
    await next();
  };

  app.post('/api/v1/me/email-verification/requests', authenticate, async c => {
    if (!send) return c.body(null, 202);
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await digest(token);
    const session = c.get('emailSessionHash');
    const now = clock();
    const issued = await c.env.DB.prepare(`
      INSERT INTO identity_email_tokens (token_hash, account_kind, account_id, email, generation, expires_at)
      SELECT ?, kind, id, email, generation, ? FROM (${accounts})
      WHERE email IS NOT NULL AND verified_at IS NULL
      RETURNING email`).bind(hash, now + ttl, session, now, session, now).first<{ email: string }>();
    if (issued) {
      try { await send({ kind: 'email_verification', to: issued.email, token }); }
      catch { await c.env.DB.prepare('DELETE FROM identity_email_tokens WHERE token_hash = ?').bind(hash).run(); }
    }
    return c.body(null, 202);
  });

  app.post('/api/v1/me/email-verification/completions', authenticate, async c => {
    const parsed = tokenBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const hash = await digest(parsed.data.token);
    const session = c.get('emailSessionHash');
    const now = clock();
    const matching = `
      SELECT account.id, account.email, account.generation
      FROM (${accounts}) AS account
      JOIN identity_email_tokens AS token
        ON token.account_kind = account.kind AND token.account_id = account.id
        AND token.email = account.email AND token.generation = account.generation
      WHERE token.token_hash = ? AND token.expires_at > ?
        AND account.kind = ? AND account.verified_at IS NULL`;
    const db = c.env.DB;
    const result = await db.batch([
      db.prepare(`
        INSERT INTO member_email_verification (member_id, generation, verified_at)
        SELECT id, generation, ? FROM (${matching})
        WHERE true ON CONFLICT(member_id) DO UPDATE SET verified_at = excluded.verified_at`)
        .bind(now, session, now, session, now, hash, now, 'member'),
      db.prepare('DELETE FROM identity_email_tokens WHERE token_hash = ? AND changes() = 1').bind(hash),
      db.prepare(`
        INSERT INTO staff_email_verification (staff_id, email, verified_at)
        SELECT id, email, ? FROM (${matching})
        WHERE true ON CONFLICT(staff_id) DO UPDATE SET email = excluded.email, verified_at = excluded.verified_at`)
        .bind(now, session, now, session, now, hash, now, 'staff'),
      db.prepare('DELETE FROM identity_email_tokens WHERE token_hash = ? AND changes() = 1').bind(hash)
    ]);
    return result[0].meta.changes + result[2].meta.changes === 1 ? c.body(null, 204) : c.json(invalid, 400);
  });
}
