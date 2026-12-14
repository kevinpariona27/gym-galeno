/// <reference types="@cloudflare/workers-types" />
import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
const rejected = { error: 'rejected' } as const;
const originalDni = { error: 'use_original_dni' } as const;
const guard = `SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
  WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.password_hash = ?
    AND a.must_change_password = 0 AND a.role IN ('Admin', 'Reception')`;
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
});

// Correlated to members m; ?1 is the Lima date and ?2 the local Monday. T5 can
// embed the same expression inside its conditional attendance write.
export const eligibilityReasonSql = `CASE
  WHEN NOT EXISTS (SELECT 1 FROM memberships p WHERE p.member_id = m.id AND p.cancelled_at IS NULL
    AND p.start_date <= ?1 AND p.end_date_exclusive > ?1) THEN 'ineligible'
  WHEN EXISTS (SELECT 1 FROM memberships p WHERE p.member_id = m.id AND p.cancelled_at IS NULL
    AND p.total_centimos - p.paid_centimos - p.voided_centimos > 0 AND p.payment_deadline < ?1) THEN 'overdue'
  WHEN EXISTS (SELECT 1 FROM attendance a WHERE a.member_id = m.id AND a.local_date = ?1) THEN 'daily_limit'
  WHEN EXISTS (SELECT 1 FROM memberships p WHERE p.member_id = m.id AND p.cancelled_at IS NULL
    AND p.start_date <= ?1 AND p.end_date_exclusive > ?1 AND p.plan = 'traveler')
    AND (SELECT count(DISTINCT a.local_date) FROM attendance a
      WHERE a.member_id = m.id AND a.local_date >= ?2 AND a.local_date <= ?1) >= 3 THEN 'traveler_limit'
  ELSE NULL END`;

export function dates(now: number) {
  const today = calendar.format(new Date(now));
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return [today, date.toISOString().slice(0, 10)];
}
async function keyFor(value: string | undefined) {
  if (!value || !/^(?:[0-9a-fA-F]{2}){32,}$/.test(value)) return undefined;
  const bytes = Uint8Array.from(value.match(/../g)!, x => parseInt(x, 16));
  return crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
}

export const openVisits = (time: '?1' | '?5') => `
  SELECT v.attendance_id, a.member_id FROM entry_visits v JOIN attendance a ON a.id = v.attendance_id
  WHERE v.exited_at IS NULL AND (v.closes_at IS NULL OR v.closes_at > ${time})`;

export function registerEntryPreflight(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  for (const path of ['/api/v1/entry/qr-scans', '/api/v1/entry/dni-lookups', '/api/v1/entry/checks/:checkId/photo']) {
    app.use(path, authenticate);
    app.use(path, async (c, next) => {
      const actor = c.get('actor');
      if (actor.must_change_password) return c.json({ code: 'password_change_required', message: 'Password change required.' }, 403);
      if (!['Admin', 'Reception'].includes(actor.role)) return c.json({ code: 'forbidden', message: 'Entry operation denied.' }, 403);
      await next();
    });
  }
  async function lookupPhoto(bucket: R2Bucket | undefined, ref: string | null, memberId: string) {
    if (!bucket || !ref) return undefined;
    try {
      const object = await bucket.get(ref);
      if (!object || object.customMetadata?.memberId !== memberId ||
        !['image/jpeg', 'image/png'].includes(object.httpMetadata?.contentType ?? '')) return undefined;
      return object;
    } catch { return undefined; }
  }
  type Actor = AppEnv['Variables']['actor'];
  const auth = (actor: Actor, now: number) => [actor.sessionHash, actor.id, now, actor.password_hash] as const;
  const receptionGuard = `${guard} AND a.role = 'Reception'`;
  const receptionOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
    const actor = c.get('actor');
    if (actor.must_change_password || actor.role !== 'Reception') {
      return c.json({ code: 'forbidden', message: 'Entry operation denied.' }, 403);
    }
    await next();
  };
  app.get('/api/v1/entry/occupancy', authenticate, receptionOnly, async c => {
    const now = clock();
    const row = await c.env.DB.prepare(`SELECT (SELECT count(*) FROM (${openVisits('?1')})) AS occupied
      WHERE EXISTS (${receptionGuard})`).bind(now, ...auth(c.get('actor'), now)).first<{ occupied: number }>();
    if (!row) return c.json({ code: 'forbidden', message: 'Entry operation denied.' }, 403);
    return c.json({ occupied: row.occupied, capacity: 30 }, 200);
  });
  async function preflight(c: import('hono').Context<AppEnv>, memberId: string, method: 'qr' | 'dni', now: number) {
    const db = c.env.DB, actor = c.get('actor');
    const [today, monday] = dates(now);
    const member = await db.prepare(`SELECT m.id, m.name, m.photo, ${eligibilityReasonSql} AS reason
      FROM members m WHERE m.id = ?3`).bind(today, monday, memberId)
      .first<{ id: string; name: string; photo: string | null; reason: string | null }>();
    if (!member) return c.json(rejected, 404);
    let reason = member.reason;
    if (!reason && method === 'qr' && !await lookupPhoto(c.env.ENTRY_PHOTOS, member.photo, member.id)) {
      reason = 'photo_unavailable';
    }
    if (reason) {
      const result = await db.prepare(`INSERT INTO entry_rejections (id,member_id,staff_id,method,reason,created_at)
        SELECT ?,?,?,?,?,? WHERE EXISTS (${guard})`)
        .bind(crypto.randomUUID(), member.id, actor.id, method, reason, now, ...auth(actor, now)).run();
      if (result.meta.changes !== 1) return c.json(rejected, 409);
      return c.json(reason === 'photo_unavailable' ? originalDni : rejected, 409);
    }
    const id = hex(crypto.getRandomValues(new Uint8Array(32))), expires = now + 300000;
    const result = await db.prepare(`INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at)
      SELECT ?,?,?,?,? WHERE EXISTS (${guard})`).bind(id, member.id, actor.id, method, expires, ...auth(actor, now)).run();
    if (result.meta.changes !== 1) return c.json(rejected, 409);
    return c.json({ checkId: id, name: member.name, method, expiresAt: new Date(expires).toISOString() }, 200);
  }
  const scan = z.strictObject({ token: z.string().regex(/^[0-9a-f]{64}\.[0-9a-f]{64}$/) });
  async function verifyScan(c: import('hono').Context<AppEnv>, token: string) {
    const key = await keyFor(c.env.QR_SIGNING_KEY_HEX);
    if (!key) return c.json({ code: 'qr_unavailable', message: 'QR signing unavailable.' }, 503);
    const [handle, signature] = token.split('.');
    if (!await crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g)!, x => parseInt(x, 16)), encoder.encode(handle))) {
      return c.json(rejected, 409);
    }
  }

  const exit = z.union([scan, z.strictObject({ dni: z.string().regex(/^[0-9]{8}$/) })]);
  app.post('/api/v1/entry/exits', authenticate, receptionOnly, async c => {
    const parsed = exit.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(rejected, 400);
    const db = c.env.DB, actor = c.get('actor');
    const input = parsed.data;
    if ('token' in input) {
      const error = await verifyScan(c, input.token);
      if (error) return error;
    }
    const identifier = 'token' in input ? await sha256(input.token) : input.dni;
    const member = 'token' in input
      ? 'SELECT member_id FROM entry_qr_tokens WHERE token_hash = ?2 AND consumed_at IS NULL AND expires_at > ?1'
      : 'SELECT id FROM members WHERE dni = ?2';
    const now = clock();
    const statements = [db.prepare(`UPDATE entry_visits SET exited_at = ?1 WHERE attendance_id IN (
      SELECT attendance_id FROM (${openVisits('?1')}) WHERE member_id = (${member})
    ) AND EXISTS (${receptionGuard})`).bind(now, identifier, ...auth(actor, now))];
    // Consume a valid scan even if there is no open visit, in the same transaction as release.
    if ('token' in input) statements.push(db.prepare(`UPDATE entry_qr_tokens SET consumed_at = ?1
      WHERE token_hash = ?2 AND consumed_at IS NULL AND expires_at > ?1 AND EXISTS (${receptionGuard})`)
      .bind(now, identifier, ...auth(actor, now)));
    const [released] = await db.batch(statements);
    return released.meta.changes === 1 ? c.body(null, 204) : c.json(rejected, 409);
  });

  app.post('/api/v1/entry/qr-scans', async c => {
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json(rejected, 400); }
    const parsed = scan.safeParse(body);
    if (!parsed.success) return c.json(rejected, 400);
    const error = await verifyScan(c, parsed.data.token);
    if (error) return error;
    const now = clock(), actor = c.get('actor');
    const member = await c.env.DB.prepare(`UPDATE entry_qr_tokens SET consumed_at = ?
      WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ? AND EXISTS (${guard}) RETURNING member_id`)
      .bind(now, await sha256(parsed.data.token), now, ...auth(actor, now)).first<{ member_id: string }>();
    if (!member) return c.json(rejected, 409);
    return preflight(c, member.member_id, 'qr', now);
  });
  app.post('/api/v1/entry/dni-lookups', async c => {
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json(rejected, 400); }
    const parsed = z.strictObject({ dni: z.string().regex(/^[0-9]{8}$/) }).safeParse(body);
    if (!parsed.success) return c.json(rejected, 400);
    const member = await c.env.DB.prepare('SELECT id FROM members WHERE dni = ?').bind(parsed.data.dni).first<{ id: string }>();
    if (!member) return c.json(rejected, 404);
    return preflight(c, member.id, 'dni', clock());
  });
  app.post('/api/v1/entry/checks/:checkId/photo', async c => {
    const db = c.env.DB, actor = c.get('actor'), now = clock(), id = c.req.param('checkId');
    const check = await db.prepare(`SELECT c.member_id, m.photo FROM entry_checks c JOIN members m ON m.id = c.member_id
      WHERE c.id = ? AND c.staff_id = ? AND c.method = 'qr' AND c.consumed_at IS NULL AND c.expires_at > ?`)
      .bind(id, actor.id, now).first<{ member_id: string; photo: string | null }>();
    if (!check) return c.json(rejected, 404);
    const photo = await lookupPhoto(c.env.ENTRY_PHOTOS, check.photo, check.member_id);
    if (!photo) {
      await db.batch([
        db.prepare(`UPDATE entry_checks SET consumed_at = ? WHERE id = ? AND staff_id = ? AND consumed_at IS NULL
          AND expires_at > ? AND EXISTS (${guard})`).bind(now, id, actor.id, now, ...auth(actor, now)),
        db.prepare(`INSERT INTO entry_rejections (id,member_id,staff_id,method,reason,created_at)
          SELECT ?,?,?,'qr','photo_unavailable',? WHERE changes() = 1`)
          .bind(crypto.randomUUID(), check.member_id, actor.id, now)
      ]);
      return c.json(originalDni, 404);
    }
    const result = await db.prepare(`UPDATE entry_checks SET photo_ref = ?, photo_etag = ?, photo_viewed_at = ?
      WHERE id = ? AND staff_id = ? AND method = 'qr' AND consumed_at IS NULL AND expires_at > ?
      AND EXISTS (SELECT 1 FROM members WHERE id = ? AND photo = ?) AND EXISTS (${guard})`)
      .bind(check.photo, photo.etag, now, id, actor.id, now, check.member_id, check.photo, ...auth(actor, now)).run();
    if (result.meta.changes !== 1) return c.json(rejected, 404);
    c.header('Content-Type', photo.httpMetadata!.contentType!);
    c.header('X-Content-Type-Options', 'nosniff');
    return c.body(photo.body);
  });
}
