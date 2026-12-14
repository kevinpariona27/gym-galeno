/// <reference types="@cloudflare/workers-types" />
import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';
import { allowedStaff, memberIssuer } from './member-onboarding.js';
import { notDeactivated } from './staff-deactivation.js';

const failure = (code: string, message: string) => ({ code, message });
const invalid = failure('invalid_request', 'Invalid request.');
const missing = failure('not_found', 'Not found.');
const lookup = z.strictObject({ dni: z.string().regex(/^[0-9]{8}$/) });
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

const maxPhotoBytes = 2 * 1024 * 1024;
const signatures: Record<string, number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
};

const adminOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  const actor = c.get('actor');
  if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
  if (actor.role !== 'Admin') return c.json(failure('forbidden', 'Administrator access required.'), 403);
  await next();
};

// Stop reading as soon as the limit is passed; Content-Length may be absent or wrong.
async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (body) {
    const reader = body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.length;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function registerFrontDesk(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.post('/api/v1/members/lookups', authenticate, allowedStaff, async c => {
    const parsed = lookup.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    return memberSummary(c, 'dni', parsed.data.dni);
  });

  app.get('/api/v1/members/:memberId/summary', authenticate, allowedStaff, c =>
    memberSummary(c, 'id', c.req.param('memberId')));

  async function memberSummary(c: Context<AppEnv>, field: 'id' | 'dni', value: string) {
    const row = await c.env.DB.prepare(`
      SELECT id, dni, name, phone, email, emergency_name, emergency_phone, emergency_relationship,
        password_hash IS NOT NULL AS activated, photo IS NOT NULL AS has_photo
      FROM members WHERE ${field} = ?`).bind(value).first<{
        id: string; dni: string; name: string; phone: string; email: string | null; emergency_name: string;
        emergency_phone: string; emergency_relationship: string | null; activated: number; has_photo: number;
      }>();
    if (!row) return c.json(missing, 404);
    return c.json({
      id: row.id, dni: row.dni, name: row.name, phone: row.phone, email: row.email,
      emergencyContact: { name: row.emergency_name, phone: row.emergency_phone,
        ...(row.emergency_relationship === null ? {} : { relationship: row.emergency_relationship }) },
      activated: row.activated === 1, hasPhoto: row.has_photo === 1
    }, 200);
  }

  // The app already authenticates every /staff path.
  app.get('/api/v1/staff', adminOnly, async c => {
    const { results } = await c.env.DB.prepare(`
      SELECT id, name, email, role, password_hash IS NOT NULL AS activated,
        EXISTS (SELECT 1 FROM staff_deactivations WHERE staff_id = staff.id) AS deactivated
      FROM staff ORDER BY name, id`)
      .all<{ id: string; name: string; email: string; role: string; activated: number; deactivated: number }>();
    return c.json({ staff: results.map(row => ({ ...row, activated: row.activated === 1, deactivated: row.deactivated === 1 })) }, 200);
  });

  app.get('/api/v1/trainers', authenticate, allowedStaff, async c => {
    const { results } = await c.env.DB.prepare(`SELECT id, name FROM staff
      WHERE role = 'Trainer' AND ${notDeactivated('staff.id')} ORDER BY name, id`)
      .all<{ id: string; name: string }>();
    return c.json({ trainers: results }, 200);
  });

  app.get('/api/v1/memberships/:membershipId/payments', authenticate, adminOnly, async c => {
    const db = c.env.DB;
    const membershipId = c.req.param('membershipId');
    if (!await db.prepare('SELECT 1 FROM memberships WHERE id = ?').bind(membershipId).first()) return c.json(missing, 404);
    const { results } = await db.prepare(`
      SELECT payment.id, payment.method, payment.amount_centimos, payment.reference, payment.staff_id, payment.recorded_at,
        reversal.staff_id AS reversed_by, reversal.reversed_at, reversal.reason
      FROM membership_payments AS payment LEFT JOIN payment_reversals AS reversal ON reversal.payment_id = payment.id
      WHERE payment.membership_id = ? ORDER BY payment.recorded_at, payment.rowid`).bind(membershipId).all<{
        id: string; method: string; amount_centimos: number; reference: string | null; staff_id: string;
        recorded_at: number; reversed_by: string | null; reversed_at: number | null; reason: string | null;
      }>();
    return c.json({ payments: results.map(row => ({
      id: row.id, method: row.method, amountCentimos: row.amount_centimos, reference: row.reference,
      recordedBy: row.staff_id, recordedAt: new Date(row.recorded_at).toISOString(),
      reversal: row.reversed_at === null ? null
        : { reversedBy: row.reversed_by, reversedAt: new Date(row.reversed_at).toISOString(), reason: row.reason }
    })) }, 200);
  });

  app.get('/api/v1/sessions/current', authenticate, c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
    return c.json({ staffId: actor.id, name: actor.name, role: actor.role });
  });

  app.delete('/api/v1/sessions/current', async c => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json(failure('cross_origin', 'Cross-origin request denied.'), 403);
    }
    const presented = (c.req.header('cookie') ?? '').split(';').map(part => part.trim())
      .filter(part => /^session=[0-9a-f]{64}$/.test(part)).map(part => part.slice('session='.length));
    // Staff and member sessions share one cookie name. Ambiguous cookies authenticate nowhere, so revoke none.
    if (presented.length === 1) {
      const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(presented[0]))));
      await c.env.DB.batch(['staff_sessions', 'member_sessions'].map(table =>
        c.env.DB.prepare(`DELETE FROM ${table} WHERE token_hash = ?`).bind(hash)));
    }
    c.header('Set-Cookie', 'session=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
    return c.body(null, 204);
  });

  app.put('/api/v1/members/:memberId/photo', authenticate, allowedStaff, async c => {
    const bucket = c.env.ENTRY_PHOTOS;
    if (!bucket) return c.json(failure('photo_storage_unavailable', 'Photo storage unavailable.'), 503);
    const contentType = c.req.header('content-type') ?? '';
    const signature = Object.hasOwn(signatures, contentType) ? signatures[contentType] : undefined;
    if (!signature) return c.json(invalid, 400);
    const bytes = await readLimited(c.req.raw.body, maxPhotoBytes);
    if (!bytes) return c.json(failure('photo_too_large', 'Photo exceeds 2 MiB.'), 413);
    if (!signature.every((byte, index) => bytes[index] === byte)) return c.json(invalid, 400);

    const db = c.env.DB, actor = c.get('actor'), memberId = c.req.param('memberId');
    const member = await db.prepare('SELECT photo FROM members WHERE id = ?').bind(memberId).first<{ photo: string | null }>();
    if (!member) return c.json(missing, 404);
    const key = `members/${crypto.randomUUID()}`;
    await bucket.put(key, bytes, { httpMetadata: { contentType }, customMetadata: { memberId } });
    let linked = false;
    try {
      const now = clock();
      const [updated] = await db.batch([
        db.prepare(`UPDATE members SET photo = ? WHERE id = ? AND photo IS ? AND EXISTS (${memberIssuer})`)
          .bind(key, memberId, member.photo, actor.sessionHash, actor.id, now, actor.password_hash),
        db.prepare(`INSERT INTO member_identity_audit (id, actor_staff_id, member_id, action, created_at)
          SELECT ?, ?, ?, 'member_photo_replace', ? WHERE changes() = 1`).bind(crypto.randomUUID(), actor.id, memberId, now)
      ]);
      linked = updated.meta.changes === 1;
    } finally {
      if (!linked) await bucket.delete(key);
    }
    if (!linked) return c.json(failure('conflict', 'Member state or authorization changed.'), 409);
    // Registration accepts a free-form reference, so delete only an object owned by this member.
    if (member.photo && (await bucket.head(member.photo))?.customMetadata?.memberId === memberId) {
      await bucket.delete(member.photo);
    }
    return c.body(null, 204);
  });
}
