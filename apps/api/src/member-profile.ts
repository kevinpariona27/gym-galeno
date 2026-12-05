/// <reference types="@cloudflare/workers-types" />
import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const nonempty = z.string().min(1);
const update = z.strictObject({
  phone: nonempty.optional(),
  email: z.email().optional(),
  emergencyContact: z.strictObject({ name: nonempty, phone: nonempty, relationship: nonempty.optional() }).optional()
});
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const sessionMember = 'SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?';
type Profile = { id: string; name: string; dni: string; phone: string; email: string | null; emergency_name: string; emergency_phone: string; emergency_relationship: string | null };

export function registerMemberProfileRoute(app: Hono<AppEnv>, clock: () => number) {
  app.patch('/api/v1/me/profile', async c => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) return c.json({ code: 'cross_origin', message: 'Cross-origin request denied.' }, 403);
    const cookies = (c.req.header('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), b => b.toString(16).padStart(2, '0')).join('');
    const db = c.env.DB;
    // Authenticate before validation, and reauthorize inside the atomic mutation.
    if (!await db.prepare(sessionMember).bind(hash, clock()).first()) return c.json(unauthorized, 401);
    const parsed = update.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ code: 'invalid_request', message: 'Invalid request.' }, 400);
    const { phone, email, emergencyContact } = parsed.data;
    const now = clock();
    // Invalidate before writing the address, in the same serialized D1 batch. Missing
    // state denotes unverified generation zero; future tokens must bind to generation.
    const results = await db.batch([
      db.prepare(`INSERT INTO member_email_verification (member_id, generation, verified_at)
        SELECT id, 1, NULL FROM members WHERE id = (${sessionMember}) AND ? IS NOT NULL AND email IS NOT ?
        ON CONFLICT(member_id) DO UPDATE SET generation = generation + 1, verified_at = NULL`)
        .bind(hash, now, email ?? null, email ?? null),
      db.prepare(`UPDATE members SET phone = COALESCE(?, phone), email = COALESCE(?, email),
        emergency_name = COALESCE(?, emergency_name), emergency_phone = COALESCE(?, emergency_phone),
        emergency_relationship = COALESCE(?, emergency_relationship) WHERE id = (${sessionMember})`)
        .bind(phone ?? null, email ?? null, emergencyContact?.name ?? null, emergencyContact?.phone ?? null, emergencyContact?.relationship ?? null, hash, now),
      db.prepare(`SELECT id, name, dni, phone, email, emergency_name, emergency_phone, emergency_relationship FROM members WHERE id = (${sessionMember})`).bind(hash, now)
    ]);
    const profile = results[2].results[0] as Profile | undefined;
    if (results[1].meta.changes !== 1 || !profile) return c.json(unauthorized, 401);
    const emergency = { name: profile.emergency_name, phone: profile.emergency_phone, ...(profile.emergency_relationship !== null ? { relationship: profile.emergency_relationship } : {}) };
    return c.json({ id: profile.id, name: profile.name, dni: profile.dni, phone: profile.phone, email: profile.email, emergencyContact: emergency }, 200);
  });
}
