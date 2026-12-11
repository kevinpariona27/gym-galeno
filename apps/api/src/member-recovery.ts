import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { hashPassword, validNewPassword, verifyPassword } from '@gym/db';
import type { AppEnv } from './index.js';
import type { SendLocalMail } from './email-verification.js';
import { accountMismatch, matchesExpectedAccount } from './expected-account.js';

const ttl = 30 * 60 * 1000;
const lockMs = 15 * 60 * 1000;
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const invalidRecovery = { code: 'invalid_recovery', message: 'Invalid recovery credential.' };
const locked = { code: 'locked', message: 'Try again later.' };
const identityCheck = z.strictObject({ originalDocumentChecked: z.literal(true) });
const recoveryRequest = z.strictObject({ email: z.email() });
const passwordChange = z.strictObject({
  currentPassword: z.string().min(1), newPassword: z.string().refine(validNewPassword)
});
const completion = z.strictObject({
  token: z.string().regex(/^member\.[0-9a-f]{32}\.[0-9a-f]{64}$/),
  newPassword: z.string().refine(validNewPassword)
});
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const digest = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
async function newRecovery() {
  const selector = hex(crypto.getRandomValues(new Uint8Array(16)));
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { selector, hash: await digest(secret), token: `member.${selector}.${secret}` };
}

const currentEmail = `
  recovery.email IS NULL OR EXISTS (
    SELECT 1 FROM member_email_verification AS v
    WHERE v.member_id = members.id AND v.generation = recovery.email_generation
      AND v.verified_at IS NOT NULL AND recovery.email = members.email
  )`;

export function registerMemberPassword(app: Hono<AppEnv>, clock: () => number) {
  app.patch('/api/v1/me/password', async (c, next) => {
    const cookies = (c.req.header('cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return next();
    const session = await digest(token);
    const db = c.env.DB;
    const account = await db.prepare(`
      SELECT m.id, m.password_salt, m.password_hash
      FROM member_sessions AS s JOIN members AS m ON m.id = s.member_id
      WHERE s.token_hash = ? AND s.expires_at > ?`).bind(session, clock())
      .first<{ id: string; password_salt: string; password_hash: string }>();
    if (!account) return next();
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json({ code: 'cross_origin', message: 'Cross-origin request denied.' }, 403);
    }
    if (!matchesExpectedAccount(c.req.header('X-Expected-Account'), 'member', account.id)) return c.json(accountMismatch, 409);
    const parsed = passwordChange.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const ok = await verifyPassword(parsed.data.currentPassword, account.password_salt, account.password_hash);
    if (!ok) return c.json({ code: 'invalid_credentials', message: 'Invalid credentials.' }, 401);
    const replacement = await hashPassword(parsed.data.newPassword);
    const now = clock();
    const audit = crypto.randomUUID();
    const [changed] = await db.batch([
      db.prepare(`
        UPDATE members SET password_salt = ?, password_hash = ?
        WHERE id = ? AND password_salt = ? AND password_hash = ? AND EXISTS (
          SELECT 1 FROM member_sessions WHERE member_id = members.id AND token_hash = ? AND expires_at > ?
        )`).bind(replacement.salt, replacement.hash, account.id, account.password_salt, account.password_hash,
          session, now),
      db.prepare(`
        INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, NULL, ?, 'member_password_change', ? WHERE changes() = 1`).bind(audit, account.id, now),
      db.prepare(`
        DELETE FROM member_sessions WHERE member_id = ?
        AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)`).bind(account.id, audit),
      db.prepare(`
        DELETE FROM member_recovery WHERE member_id = ?
        AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)`).bind(account.id, audit)
    ]);
    if (changed.meta.changes !== 1) {
      return c.json({ code: 'conflict', message: 'Credential changed; sign in again.' }, 409);
    }
    c.header('Set-Cookie', 'session=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
    return c.body(null, 204);
  });
}

export function registerMemberRecovery(
  app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number, send?: SendLocalMail
) {
  app.post('/api/v1/recovery/requests', async c => {
    const parsed = recoveryRequest.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    if (!send) return c.body(null, 202);
    const credential = await newRecovery();
    const db = c.env.DB;
    const now = clock();
    const email = parsed.data.email;
    const staffEmail = email.toLowerCase();
    const [member, staff] = await db.batch<{ email: string }>([
      db.prepare(`
        WITH eligible AS (
          SELECT m.id, m.dni, m.email, v.generation
          FROM members AS m JOIN member_email_verification AS v ON v.member_id = m.id
          WHERE m.email = ? AND m.password_hash IS NOT NULL AND v.verified_at IS NOT NULL
        )
        INSERT INTO member_recovery (selector, member_id, secret_hash, dni, email, email_generation, expires_at)
        SELECT ?, id, ?, dni, email, generation, ? FROM eligible
        WHERE (SELECT count(*) FROM eligible) = 1
          AND NOT EXISTS (SELECT 1 FROM staff_email_verification WHERE email = ?)
        ON CONFLICT(member_id) DO UPDATE SET
          selector = excluded.selector, secret_hash = excluded.secret_hash, dni = excluded.dni,
          email = excluded.email, email_generation = excluded.email_generation, expires_at = excluded.expires_at
        RETURNING email`).bind(email, credential.selector, credential.hash, now + ttl, staffEmail),
      db.prepare(`
        INSERT INTO staff_recovery (selector, staff_id, secret_hash, expires_at)
        SELECT ?, s.id, ?, ?
        FROM staff AS s JOIN staff_email_verification AS v ON v.staff_id = s.id AND v.email = s.email
        WHERE s.email = ? AND s.password_hash IS NOT NULL AND s.must_change_password = 0
          AND (s.role <> 'Admin' OR (SELECT count(*) FROM staff
            WHERE role = 'Admin' AND password_hash IS NOT NULL) > 1)
          AND NOT EXISTS (
            SELECT 1 FROM members AS m JOIN member_email_verification AS mv ON mv.member_id = m.id
            WHERE m.email = ? AND m.password_hash IS NOT NULL AND mv.verified_at IS NOT NULL
          )`).bind(credential.selector, credential.hash, now + ttl, staffEmail, email),
      db.prepare(`
        INSERT INTO staff_recovery_email (selector, email)
        SELECT ?, ? WHERE changes() = 1`).bind(credential.selector, staffEmail),
      db.prepare(`
        UPDATE staff_recovery SET consumed = 1
        WHERE selector <> ? AND staff_id = (SELECT staff_id FROM staff_recovery WHERE selector = ?)
          AND EXISTS (SELECT 1 FROM staff_recovery_email WHERE selector = staff_recovery.selector)`)
        .bind(credential.selector, credential.selector)
    ]);
    const address = member.results[0]?.email ?? (staff.meta.changes === 1 ? staffEmail : undefined);
    if (address) {
      const token = staff.meta.changes === 1 ? credential.token.slice('member.'.length) : credential.token;
      try { await send({ kind: 'password_recovery', to: address, token }); }
      catch {
        await db.batch([
          db.prepare('DELETE FROM member_recovery WHERE selector = ?').bind(credential.selector),
          db.prepare('DELETE FROM staff_recovery_email WHERE selector = ?').bind(credential.selector),
          db.prepare('DELETE FROM staff_recovery WHERE selector = ?').bind(credential.selector)
        ]);
      }
    }
    return c.body(null, 202);
  });

  app.post('/api/v1/members/:memberId/assisted-recovery', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) {
      return c.json({ code: 'password_change_required', message: 'Password change required.' }, 403);
    }
    if (actor.role !== 'Admin' && actor.role !== 'Reception') {
      return c.json({ code: 'forbidden', message: 'Member administration access required.' }, 403);
    }
    if (!identityCheck.safeParse(await c.req.json().catch(() => null)).success) return c.json(invalid, 400);
    const id = c.req.param('memberId');
    const credential = await newRecovery();
    const now = clock();
    const expires = now + ttl;
    const db = c.env.DB;
    const [issued] = await db.batch([
      db.prepare(`
        INSERT INTO member_recovery (selector, member_id, secret_hash, dni, expires_at)
        SELECT ?, id, ?, dni, ? FROM members
        WHERE id = ? AND password_hash IS NOT NULL AND EXISTS (
          SELECT 1 FROM staff_sessions AS s JOIN staff AS issuer ON issuer.id = s.staff_id
          WHERE s.token_hash = ? AND s.staff_id = ? AND s.expires_at > ?
            AND issuer.role IN ('Admin', 'Reception') AND issuer.must_change_password = 0
            AND issuer.password_hash = ?
        ) ON CONFLICT(member_id) DO UPDATE SET
          selector = excluded.selector, secret_hash = excluded.secret_hash,
          dni = excluded.dni, expires_at = excluded.expires_at, email = NULL, email_generation = NULL`)
        .bind(credential.selector, credential.hash, expires, id, actor.sessionHash, actor.id, now, actor.password_hash),
      db.prepare(`
        INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, ?, ?, 'member_recovery_issue', ? WHERE changes() = 1`).bind(crypto.randomUUID(), actor.id, id, now)
    ]);
    if (issued.meta.changes !== 1) return c.json({ code: 'conflict', message: 'Member recovery unavailable.' }, 409);
    return c.json({ memberId: id, token: credential.token, expiresAt: new Date(expires).toISOString() }, 200);
  });

  app.post('/api/v1/recovery/completions', async (c, next) => {
    const body: unknown = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !('token' in body) || typeof body.token !== 'string'
      || !body.token.startsWith('member.')) return next();
    const parsed = completion.safeParse(body);
    if (!parsed.success) return c.json(invalid, 400);
    const [, selector, secret] = parsed.data.token.split('.');
    const hash = await digest(secret);
    const db = c.env.DB;
    const record = await db.prepare(`
      SELECT members.id, members.dni, recovery.secret_hash, recovery.expires_at
      FROM member_recovery AS recovery JOIN members ON members.id = recovery.member_id
      WHERE selector = ? AND recovery.dni = members.dni AND (${currentEmail})`)
      .bind(selector).first<{ id: string; dni: string; secret_hash: string; expires_at: number }>();
    const key = await digest(record ? `member-login:${record.dni}` : `member-recovery:${selector}`);
    const isLocked = async (now: number) => Boolean(await db.prepare(`
      SELECT 1 FROM member_login_attempts WHERE selector_hash = ? AND locked_until > ?`).bind(key, now).first());
    if (await isLocked(clock())) return c.json(locked, 429);
    const expected = record?.secret_hash ?? '0'.repeat(64);
    let mismatch = 0;
    for (let i = 0; i < 64; i++) mismatch |= expected.charCodeAt(i) ^ hash.charCodeAt(i);
    if (!record || mismatch !== 0 || record.expires_at <= clock()) {
      const now = clock();
      const failed = await db.prepare(`
        INSERT INTO member_login_attempts (selector_hash, failures, locked_until) VALUES (?, 1, 0)
        ON CONFLICT(selector_hash) DO UPDATE SET
          failures = CASE WHEN locked_until > 0 THEN 1 ELSE failures + 1 END,
          locked_until = CASE WHEN locked_until > 0 THEN 0 WHEN failures + 1 >= 5 THEN ? ELSE 0 END
        WHERE locked_until <= ?`).bind(key, now + lockMs, now).run();
      return failed.meta.changes === 1 ? c.json(invalidRecovery, 401) : c.json(locked, 429);
    }
    const replacement = await hashPassword(parsed.data.newPassword);
    const now = clock();
    const audit = crypto.randomUUID();
    const [changed] = await db.batch([
      db.prepare(`
        UPDATE members SET password_salt = ?, password_hash = ?
        WHERE id = ? AND dni = ? AND EXISTS (
          SELECT 1 FROM member_recovery AS recovery WHERE member_id = members.id
            AND selector = ? AND secret_hash = ? AND recovery.dni = members.dni AND expires_at > ?
            AND (${currentEmail})
        ) AND NOT EXISTS (
          SELECT 1 FROM member_login_attempts WHERE selector_hash = ? AND locked_until > ?
        )`).bind(replacement.salt, replacement.hash, record.id, record.dni, selector, hash, now, key, now),
      db.prepare(`
        INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, NULL, ?, 'member_recovery_complete', ? WHERE changes() = 1`).bind(audit, record.id, now),
      db.prepare(`
        DELETE FROM member_recovery WHERE member_id = ?
        AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)`).bind(record.id, audit),
      db.prepare(`
        DELETE FROM member_sessions WHERE member_id = ?
        AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)`).bind(record.id, audit),
      db.prepare(`
        DELETE FROM member_login_attempts WHERE selector_hash = ?
        AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)`).bind(key, audit)
    ]);
    if (changed.meta.changes === 1) return c.body(null, 204);
    return await isLocked(clock()) ? c.json(locked, 429) : c.json(invalidRecovery, 401);
  });
}
