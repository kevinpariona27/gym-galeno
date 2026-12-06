/// <reference types="@cloudflare/workers-types" />
import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const nonempty = z.string().min(1);
const fields = {
  phone: nonempty.optional(),
  email: z.email().optional(),
  emergencyContact: z.strictObject({ name: nonempty, phone: nonempty, relationship: nonempty.optional() }).optional()
};
const update = z.strictObject(fields);
const staffUpdate = z.strictObject({ name: nonempty.optional(), ...fields });
const dniCorrection = z.strictObject({
  dni: z.string().regex(/^[0-9]{8}$/),
  reason: z.string().trim().min(1)
});
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const conflict = { code: 'conflict', message: 'Member state or authorization changed.' };
const sessionMember = 'SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?';
const staffTarget = `
  SELECT id
  FROM members
  WHERE id = ? AND EXISTS (
    SELECT 1
    FROM staff_sessions AS session
    JOIN staff AS issuer ON issuer.id = session.staff_id
    WHERE session.token_hash = ?
      AND issuer.id = ?
      AND session.expires_at > ?
      AND issuer.role IN ('Admin', 'Reception')
      AND issuer.must_change_password = 0
      AND issuer.password_hash = ?
  )`;
type Profile = { id: string; name: string; dni: string; phone: string; email: string | null; emergency_name: string; emergency_phone: string; emergency_relationship: string | null };
type Update = z.infer<typeof staffUpdate>;

// Only these fixed caller-to-target selectors may be used in the shared batch.
async function persist(db: D1Database, data: Update, target: { kind: 'member'; hash: string; now: number } | { kind: 'staff'; id: string; hash: string; actorId: string; now: number; passwordHash: string }) {
  const selector = target.kind === 'member' ? sessionMember : staffTarget;
  const guard = target.kind === 'member'
    ? [target.hash, target.now]
    : [target.id, target.hash, target.actorId, target.now, target.passwordHash];
  const { phone, email, emergencyContact } = data;
  const nameAssignment = target.kind === 'staff' ? 'name = COALESCE(?, name),' : '';
  const nameBinding = target.kind === 'staff' ? [data.name ?? null] : [];
  // Invalidate before writing the address in the same serialized batch. Missing
  // state denotes unverified generation zero; future tokens bind to generation.
  const results = await db.batch([
    db.prepare(`
      INSERT INTO member_email_verification (member_id, generation, verified_at)
      SELECT id, 1, NULL
      FROM members
      WHERE id = (${selector})
        AND ? IS NOT NULL
        AND email IS NOT ?
      ON CONFLICT(member_id) DO UPDATE
      SET generation = generation + 1, verified_at = NULL`)
      .bind(...guard, email ?? null, email ?? null),
    db.prepare(`
      UPDATE members
      SET ${nameAssignment}
          phone = COALESCE(?, phone),
          email = COALESCE(?, email),
          emergency_name = COALESCE(?, emergency_name),
          emergency_phone = COALESCE(?, emergency_phone),
          emergency_relationship = COALESCE(?, emergency_relationship)
      WHERE id = (${selector})`)
      .bind(
        ...nameBinding, phone ?? null, email ?? null, emergencyContact?.name ?? null,
        emergencyContact?.phone ?? null, emergencyContact?.relationship ?? null, ...guard
      ),
    db.prepare(`
      SELECT id, name, dni, phone, email, emergency_name, emergency_phone, emergency_relationship
      FROM members
      WHERE id = (${selector})`).bind(...guard)
  ]);
  const profile = results[2].results[0] as Profile | undefined;
  if (results[1].meta.changes !== 1 || !profile) return undefined;
  const emergency = { name: profile.emergency_name, phone: profile.emergency_phone, ...(profile.emergency_relationship !== null ? { relationship: profile.emergency_relationship } : {}) };
  return { id: profile.id, name: profile.name, dni: profile.dni, phone: profile.phone, email: profile.email, emergencyContact: emergency };
}

export function registerMemberProfileRoute(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.patch('/api/v1/me/profile', async c => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) return c.json({ code: 'cross_origin', message: 'Cross-origin request denied.' }, 403);
    const cookies = (c.req.header('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), b => b.toString(16).padStart(2, '0')).join('');
    const db = c.env.DB;
    if (!await db.prepare(sessionMember).bind(hash, clock()).first()) return c.json(unauthorized, 401);
    const parsed = update.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const profile = await persist(db, parsed.data, { kind: 'member', hash, now: clock() });
    if (!profile) return c.json(unauthorized, 401);
    return c.json(profile, 200);
  });

  app.patch('/api/v1/members/:memberId/dni', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) {
      return c.json({ code: 'password_change_required', message: 'Password change required.' }, 403);
    }
    if (actor.role !== 'Admin') return c.json({ code: 'forbidden', message: 'Administrator access required.' }, 403);
    const parsed = dniCorrection.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const id = c.req.param('memberId');
    const { dni, reason } = parsed.data;
    const now = clock();
    const auditId = crypto.randomUUID();
    const [changed] = await db.batch([
      db.prepare(`
        UPDATE members
        SET dni = ?
        WHERE id = ? AND dni <> ?
          AND NOT EXISTS (SELECT 1 FROM members WHERE dni = ?)
          AND EXISTS (
            SELECT 1
            FROM staff_sessions AS session
            JOIN staff AS issuer ON issuer.id = session.staff_id
            WHERE session.token_hash = ? AND issuer.id = ? AND session.expires_at > ?
              AND issuer.role = 'Admin' AND issuer.must_change_password = 0
              AND issuer.password_hash = ?
          )`).bind(dni, id, dni, dni, actor.sessionHash, actor.id, now, actor.password_hash),
      db.prepare(`
        INSERT INTO member_dni_corrections (id, actor_staff_id, member_id, reason, created_at)
        SELECT ?, ?, ?, ?, ? WHERE changes() = 1`).bind(auditId, actor.id, id, reason, now),
      db.prepare(`
        DELETE FROM member_activation
        WHERE member_id = ? AND consumed = 0
          AND EXISTS (SELECT 1 FROM member_dni_corrections WHERE id = ?)`).bind(id, auditId),
      db.prepare(`
        DELETE FROM member_recovery
        WHERE member_id = ?
          AND EXISTS (SELECT 1 FROM member_dni_corrections WHERE id = ?)`).bind(id, auditId)
    ]);
    if (changed.meta.changes !== 1) {
      return c.json({ code: 'conflict', message: 'Member DNI could not be changed.' }, 409);
    }
    return c.body(null, 204);
  });

  app.patch('/api/v1/members/:memberId/profile', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json({ code: 'password_change_required', message: 'Password change required.' }, 403);
    if (actor.role !== 'Admin' && actor.role !== 'Reception') return c.json({ code: 'forbidden', message: 'Member administration access required.' }, 403);
    const parsed = staffUpdate.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const profile = await persist(c.env.DB, parsed.data, { kind: 'staff', id: c.req.param('memberId'), hash: actor.sessionHash, actorId: actor.id, now: clock(), passwordHash: actor.password_hash });
    if (!profile) return c.json(conflict, 409);
    return c.json(profile, 200);
  });
}
