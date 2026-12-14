/// <reference types="@cloudflare/workers-types" />
import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { hashPassword, validNewPassword, verifyPassword } from '@gym/db';
import type { AppEnv } from './index.js';

const dni = z.string().regex(/^[0-9]{8}$/);
const nonempty = z.string().min(1);
const registration = z.strictObject({
  dni, name: nonempty, phone: nonempty,
  emergencyContact: z.strictObject({ name: nonempty, phone: nonempty, relationship: nonempty.optional() }),
  registrationConsent: z.literal(true),
  email: z.email().optional(), birthDate: z.iso.date().optional(), photo: z.string().optional()
});
const identityCheck = z.strictObject({ originalDocumentChecked: z.literal(true) });
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const conflict = { code: 'conflict', message: 'Member state or authorization changed.' };
export const memberIssuer = `SELECT 1 FROM staff_sessions AS session JOIN staff AS issuer ON issuer.id = session.staff_id
  WHERE session.token_hash = ? AND issuer.id = ? AND session.expires_at > ?
  AND issuer.role IN ('Admin', 'Reception') AND issuer.must_change_password = 0 AND issuer.password_hash = ?`;
export const allowedStaff: MiddlewareHandler<AppEnv> = async (c, next) => {
  const actor = c.get('actor');
  if (actor.must_change_password) return c.json({ code: 'password_change_required', message: 'Password change required.' }, 403);
  if (actor.role !== 'Admin' && actor.role !== 'Reception') {
    return c.json({ code: 'forbidden', message: 'Member administration access required.' }, 403);
  }
  await next();
};
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
async function sha256(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
const codeHash = (memberId: string, code: string) => sha256(`member-activation:${memberId}:${code}`);
const newCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(6)))).replaceAll('+', '-').replaceAll('/', '_');
const activationLifetime = 72 * 60 * 60 * 1000;
const activation = z.strictObject({ dni, code: z.string().length(8), password: z.string().refine(validNewPassword) });
const login = z.strictObject({ dni, password: z.string().min(1) });
const invalidActivation = { code: 'invalid_activation', message: 'Invalid activation credential.' };
const invalidCredentials = { code: 'invalid_credentials', message: 'Invalid credentials.' };
const locked = { code: 'locked', message: 'Try again later.' };

export function registerMemberRoutes(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.post('/api/v1/activation', async c => {
    const parsed = activation.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const record = await db.prepare(`SELECT members.id, member_activation.generation, member_activation.code_hash,
      member_activation.expires_at, member_activation.failures, member_activation.consumed
      FROM members JOIN member_activation ON member_activation.member_id = members.id WHERE members.dni = ?`)
      .bind(parsed.data.dni).first<{ id: string; generation: string; code_hash: string; expires_at: number; failures: number; consumed: number }>();
    if (!record || record.consumed || record.expires_at <= clock()) return c.json(invalidActivation, 401);
    if (record.failures >= 5) return c.json(locked, 429);
    const actual = await codeHash(record.id, parsed.data.code);
    if (actual !== record.code_hash) {
      const now = clock();
      const result = await db.prepare(`UPDATE member_activation SET failures = failures + 1
        WHERE member_id = ? AND generation = ? AND consumed = 0 AND expires_at > ? AND failures < 5`)
        .bind(record.id, record.generation, now).run();
      if (result.meta.changes !== 1) {
        const current = await db.prepare('SELECT failures, consumed, expires_at FROM member_activation WHERE member_id = ? AND generation = ?')
          .bind(record.id, record.generation).first<{ failures: number; consumed: number; expires_at: number }>();
        if (current && !current.consumed && current.expires_at > clock() && current.failures >= 5) return c.json(locked, 429);
      }
      return c.json(invalidActivation, 401);
    }
    const credential = await hashPassword(parsed.data.password);
    const now = clock();
    const audit = crypto.randomUUID();
    const result = await db.batch([
      db.prepare(`UPDATE members SET password_salt = ?, password_hash = ? WHERE id = ? AND dni = ? AND password_hash IS NULL
        AND EXISTS (SELECT 1 FROM member_activation WHERE member_id = ? AND generation = ? AND code_hash = ?
          AND consumed = 0 AND expires_at > ? AND failures < 5)`)
        .bind(credential.salt, credential.hash, record.id, parsed.data.dni, record.id, record.generation, actual, now),
      db.prepare(`INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, NULL, ?, 'member_activation_complete', ? WHERE changes() = 1`).bind(audit, record.id, now),
      db.prepare('UPDATE member_activation SET consumed = 1 WHERE member_id = ? AND generation = ? AND EXISTS (SELECT 1 FROM member_identity_audit WHERE id = ?)')
        .bind(record.id, record.generation, audit)
    ]);
    if (result[0].meta.changes !== 1) {
      const current = await db.prepare('SELECT failures, consumed, expires_at FROM member_activation WHERE member_id = ? AND generation = ?')
        .bind(record.id, record.generation).first<{ failures: number; consumed: number; expires_at: number }>();
      if (current && !current.consumed && current.expires_at > clock() && current.failures >= 5) return c.json(locked, 429);
      return c.json(invalidActivation, 401);
    }
    return c.body(null, 204);
  });

  app.post('/api/v1/sessions/member', async c => {
    const parsed = login.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const selector = await sha256(`member-login:${parsed.data.dni}`);
    const attempt = await db.prepare('SELECT locked_until FROM member_login_attempts WHERE selector_hash = ?').bind(selector).first<{ locked_until: number }>();
    if (attempt && attempt.locked_until > clock()) return c.json(locked, 429);
    const account = await db.prepare('SELECT id, password_salt, password_hash FROM members WHERE dni = ?').bind(parsed.data.dni)
      .first<{ id: string; password_salt: string | null; password_hash: string | null }>();
    const valid = await verifyPassword(parsed.data.password, account?.password_salt ?? '0'.repeat(32), account?.password_hash ?? '0'.repeat(64));
    if (!account?.password_hash || !valid) {
      const now = clock();
      const result = await db.prepare(`INSERT INTO member_login_attempts (selector_hash, failures, locked_until) VALUES (?, 1, 0)
        ON CONFLICT(selector_hash) DO UPDATE SET
        failures = CASE WHEN locked_until > 0 THEN 1 ELSE failures + 1 END,
        locked_until = CASE WHEN locked_until > 0 THEN 0 WHEN failures + 1 >= 5 THEN ? ELSE 0 END
        WHERE locked_until <= ?`).bind(selector, now + 900000, now).run();
      if (result.meta.changes !== 1) return c.json(locked, 429);
      return c.json(invalidCredentials, 401);
    }
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await sha256(token);
    const now = clock();
    const result = await db.batch([
      db.prepare(`INSERT INTO member_sessions (token_hash, member_id, expires_at, started_at)
        SELECT ?, id, ?, ? FROM members WHERE id = ? AND dni = ? AND password_salt = ? AND password_hash = ?
        AND NOT EXISTS (SELECT 1 FROM member_login_attempts WHERE selector_hash = ? AND locked_until > ?)`)
        .bind(tokenHash, now + 28800000, now, account.id, parsed.data.dni, account.password_salt, account.password_hash, selector, now),
      db.prepare('DELETE FROM member_login_attempts WHERE selector_hash = ? AND changes() = 1').bind(selector)
    ]);
    if (result[0].meta.changes !== 1) {
      const current = await db.prepare('SELECT locked_until FROM member_login_attempts WHERE selector_hash = ?').bind(selector).first<{ locked_until: number }>();
      if (current && current.locked_until > clock()) return c.json(locked, 429);
      return c.json(invalidCredentials, 401);
    }
    c.header('Set-Cookie', `session=${token}; Path=/api/v1; Max-Age=28800; Secure; HttpOnly; SameSite=Strict`);
    return c.body(null, 204);
  });

  app.post('/api/v1/members', authenticate, allowedStaff, async c => {
    const parsed = registration.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const { dni, name, phone, emergencyContact, email, birthDate, photo } = parsed.data;
    const actor = c.get('actor');
    const memberId = crypto.randomUUID();
    const db = c.env.DB;
    const now = clock();
    const issuer = [actor.sessionHash, actor.id, now, actor.password_hash] as const;
    const [inserted] = await db.batch([
      db.prepare(`INSERT INTO members (id, dni, name, phone, emergency_name, emergency_phone, emergency_relationship,
        email, birth_date, photo, registration_consent_at, registration_consent_version)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registration-local-v1' WHERE EXISTS (${memberIssuer})
        ON CONFLICT(dni) DO NOTHING`).bind(memberId, dni, name, phone, emergencyContact.name, emergencyContact.phone,
        emergencyContact.relationship ?? null, email ?? null, birthDate ?? null, photo ?? null, now, ...issuer),
      db.prepare(`INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, ?, ?, 'member_register', ? WHERE changes() = 1`).bind(crypto.randomUUID(), actor.id, memberId, now)
    ]);
    if (inserted.meta.changes !== 1) {
      if (!await db.prepare(memberIssuer).bind(...issuer).first()) return c.json(conflict, 409);
      return c.json({ code: 'duplicate_dni', message: 'Member DNI already exists.' }, 409);
    }
    return c.json({ id: memberId, dni, name, phone, email: email ?? null, emergencyContact }, 201);
  });

  app.post('/api/v1/members/:memberId/activation', authenticate, allowedStaff, async c => {
    if (!identityCheck.safeParse(await c.req.json().catch(() => null)).success) return c.json(invalid, 400);
    const actor = c.get('actor');
    const memberId = c.req.param('memberId');
    const db = c.env.DB;
    const member = await db.prepare('SELECT dni, password_hash FROM members WHERE id = ?').bind(memberId).first<{ dni: string; password_hash: string | null }>();
    if (!member) return c.json({ code: 'identity_mismatch', message: 'Identity verification failed.' }, 403);
    if (member.password_hash !== null) return c.json(conflict, 409);
    const code = newCode();
    const hash = await codeHash(memberId, code);
    const now = clock();
    const expiry = now + activationLifetime;
    const [issued] = await db.batch([
      db.prepare(`INSERT INTO member_activation (member_id, generation, code_hash, expires_at)
        SELECT id, ?, ?, ? FROM members WHERE id = ? AND dni = ? AND password_hash IS NULL AND EXISTS (${memberIssuer})
        ON CONFLICT(member_id) DO UPDATE SET generation = excluded.generation, code_hash = excluded.code_hash,
        expires_at = excluded.expires_at, failures = 0, consumed = 0
        WHERE member_activation.code_hash <> excluded.code_hash`).bind(crypto.randomUUID(), hash, expiry, memberId,
        member.dni, actor.sessionHash, actor.id, now, actor.password_hash),
      db.prepare(`INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
        SELECT ?, ?, ?, 'member_activation_issue', ? WHERE changes() = 1`).bind(crypto.randomUUID(), actor.id, memberId, now)
    ]);
    if (issued.meta.changes !== 1) return c.json(conflict, 409);
    return c.json({ memberId, dni: member.dni, code, expiresAt: new Date(expiry).toISOString() }, 200);
  });
}
