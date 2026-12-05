/// <reference types="@cloudflare/workers-types" />
import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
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
const memberIssuer = `SELECT 1 FROM staff_sessions AS session JOIN staff AS issuer ON issuer.id = session.staff_id
  WHERE session.token_hash = ? AND issuer.id = ? AND session.expires_at > ?
  AND issuer.role IN ('Admin', 'Reception') AND issuer.must_change_password = 0 AND issuer.password_hash = ?`;
const allowedStaff: MiddlewareHandler<AppEnv> = async (c, next) => {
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

export function registerMemberRoutes(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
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
        email, birth_date, photo, registration_consent_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (${memberIssuer})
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
