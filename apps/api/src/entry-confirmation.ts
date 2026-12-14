/// <reference types="@cloudflare/workers-types" />
import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';
import { dates, openVisits, eligibilityReasonSql } from './entry-preflight.js';

const rejected = { error: 'rejected' } as const;
const originalDni = { error: 'use_original_dni' } as const;
const guard = `SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
  WHERE s.token_hash = ?3 AND a.id = ?4 AND s.expires_at > ?5 AND a.password_hash = ?6
    AND a.must_change_password = 0 AND a.role IN ('Admin', 'Reception')`;

export function registerEntryConfirmation(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  for (const path of ['/api/v1/entry/checks/:checkId/confirmation', '/api/v1/entry/rejection-audit']) {
    app.use(path, authenticate);
    app.use(path, async (c, next) => {
      const actor = c.get('actor');
      if (actor.must_change_password || !['Admin', 'Reception'].includes(actor.role)) {
        return c.json({ code: 'forbidden', message: 'Entry operation denied.' }, 403);
      }
      await next();
    });
  }
  app.post('/api/v1/entry/checks/:checkId/confirmation', async c => {
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json(rejected, 400); }
    if (!z.strictObject({ physicalIdentityConfirmed: z.literal(true) }).safeParse(body).success) {
      return c.json(rejected, 400);
    }
    const db = c.env.DB, actor = c.get('actor'), now = clock(), id = c.req.param('checkId');
    const check = await db.prepare(`SELECT c.member_id, c.method, c.photo_ref, c.photo_etag, c.photo_viewed_at, m.photo
      FROM entry_checks c JOIN members m ON m.id = c.member_id
      WHERE c.id = ? AND c.staff_id = ? AND c.consumed_at IS NULL AND c.expires_at > ?`)
      .bind(id, actor.id, now).first<{ member_id: string; method: string; photo_ref: string | null;
        photo_etag: string | null; photo_viewed_at: number | null; photo: string | null }>();
    if (!check) return c.json(rejected, 404);
    let photoOk = check.method === 'dni';
    if (check.method === 'qr' && check.photo_ref && check.photo_ref === check.photo &&
        check.photo_etag && check.photo_viewed_at !== null && c.env.ENTRY_PHOTOS) {
      try {
        const photo = await c.env.ENTRY_PHOTOS.get(check.photo_ref);
        photoOk = !!photo && photo.etag === check.photo_etag && photo.customMetadata?.memberId === check.member_id &&
          ['image/jpeg', 'image/png'].includes(photo.httpMetadata?.contentType ?? '');
      } catch { photoOk = false; }
    }
    const [today, monday] = dates(now), marker = crypto.randomUUID(), attendanceId = crypto.randomUUID();
    const result = await db.batch([
      db.prepare(`UPDATE entry_checks SET consumed_at = ?5, command_marker = ?7,
        decision_reason = CASE WHEN ?8 = 0 OR (method = 'qr' AND NOT EXISTS
          (SELECT 1 FROM members m WHERE m.id = entry_checks.member_id AND m.photo = entry_checks.photo_ref
            AND entry_checks.photo_ref = ?10 AND entry_checks.photo_etag = ?11
            AND entry_checks.photo_viewed_at IS NOT NULL)) THEN 'photo_unavailable' ELSE
          COALESCE(
            (SELECT ${eligibilityReasonSql} FROM members m WHERE m.id = entry_checks.member_id),
            (SELECT CASE WHEN count(*) >= 30 OR max(present.member_id = entry_checks.member_id)
              THEN 'ineligible' END FROM (${openVisits('?5')}) AS present)
          ) END
        WHERE id = ?9 AND staff_id = ?4 AND consumed_at IS NULL AND expires_at > ?5 AND EXISTS (${guard})`)
        .bind(today, monday, actor.sessionHash, actor.id, now, actor.password_hash, marker,
          photoOk ? 1 : 0, id, check.photo_ref, check.photo_etag),
      db.prepare(`INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at)
        SELECT ?,member_id,staff_id,id,method,?,? FROM entry_checks
        WHERE command_marker = ? AND decision_reason IS NULL`)
        .bind(attendanceId, today, now, marker),
      // Snapshot the final Lima close in the attendance transaction. NULL requires a manual exit.
      db.prepare(`INSERT INTO entry_visits (attendance_id, closes_at)
        SELECT a.id, (
          SELECT max(unixepoch(a.local_date || 'T' || (slot.value ->> 'closesAt') || ':00-05:00') * 1000)
          FROM opening_hours h, json_each(h.schedule, '$.weeklyHours') slot
          WHERE h.id = 1 AND (slot.value ->> 'weekday') = ((strftime('%w', a.local_date) + 6) % 7) + 1
            AND NOT EXISTS (SELECT 1 FROM json_each(h.schedule, '$.closedDates') WHERE value = a.local_date)
            AND unixepoch(a.local_date || 'T' || (slot.value ->> 'closesAt') || ':00-05:00') * 1000 > a.created_at
        ) FROM attendance a WHERE a.id = ?`).bind(attendanceId),
      db.prepare(`INSERT INTO entry_rejections (id,member_id,staff_id,method,reason,created_at)
        SELECT ?,member_id,staff_id,method,decision_reason,? FROM entry_checks
        WHERE command_marker = ? AND decision_reason IS NOT NULL`).bind(crypto.randomUUID(), now, marker)
    ]);
    if (result[0].meta.changes !== 1) return c.json(rejected, 404);
    if (result[1].meta.changes === 1) return c.json({ attendanceId, method: check.method, localDate: today }, 201);
    const decision = await db.prepare('SELECT decision_reason FROM entry_checks WHERE command_marker = ?')
      .bind(marker).first<{ decision_reason: string }>();
    return c.json(decision?.decision_reason === 'photo_unavailable' ? originalDni : rejected, 409);
  });
  app.get('/api/v1/entry/rejection-audit', async c => {
    const actor = c.get('actor');
    if (actor.role !== 'Admin') return c.json({ code: 'forbidden', message: 'Administrator access required.' }, 403);
    const params = new URL(c.req.url).searchParams;
    const from = params.get('from'), to = params.get('to');
    const valid = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
    if ([...params.keys()].length !== 2 || !valid(from) || !valid(to) ||
        Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) < 0 ||
        Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 30 * 86400000) {
      return c.json(rejected, 400);
    }
    const now = clock();
    const result = await c.env.DB.prepare(`SELECT r.created_at, r.member_id, r.staff_id, r.method, r.reason
      FROM entry_rejections r WHERE date(r.created_at / 1000, 'unixepoch', '-5 hours') BETWEEN ? AND ?
      AND EXISTS (SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
        WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.password_hash = ?
          AND a.must_change_password = 0 AND a.role = 'Admin')
      ORDER BY r.created_at DESC, r.id DESC LIMIT 100`)
      .bind(from, to, actor.sessionHash, actor.id, now, actor.password_hash)
      .all<{ created_at: number; member_id: string; staff_id: string; method: string; reason: string }>();
    return c.json({ rejections: result.results.map(r => ({ occurredAt: new Date(r.created_at).toISOString(),
      memberId: r.member_id, staffId: r.staff_id, method: r.method, reason: r.reason })) }, 200);
  });
}
