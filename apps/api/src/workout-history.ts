import type { Hono, MiddlewareHandler, Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';
import { dates } from './entry-preflight.js';
import { serializeWorkout, workoutMemberAuth, workoutSetsSchema, type WorkoutRow } from './workout-sessions.js';

const fail = (code: string, message: string) => ({ code, message });
const invalid = fail('invalid_request', 'Invalid request.');
const missing = fail('not_found', 'Not found.');
const conflict = fail('conflict', 'Workout changed.');
const dateValid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const patch = z.strictObject({ expectedRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  sets: workoutSetsSchema.optional(), notes: z.string().max(2000).nullable().optional() })
  .refine(x => x.sets !== undefined || x.notes !== undefined);
const encode = (value: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s: string) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));

type Principal = { id: string; role: string; sql: string; args: (string | number)[] };
export function registerWorkoutHistory(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  async function withActor(c: Context<AppEnv>, fn: (a: Principal, now: number) => Promise<Response>) {
    const now = clock(), member = await workoutMemberAuth(c, now);
    if (member) return fn({ id: member.id, role: 'Member', sql: `w.member_id = ? AND EXISTS
      (SELECT 1 FROM member_sessions WHERE token_hash = ? AND member_id = ? AND expires_at > ?)`,
      args: [member.id, member.hash, member.id, now] }, now);
    const response = await authenticate(c, async () => {
      const actor = c.get('actor');
      if (actor.must_change_password || !['Admin', 'Trainer'].includes(actor.role)) {
        c.res = c.json(fail('forbidden', 'Access denied.'), 403); return;
      }
      c.res = await fn({ id: actor.id, role: actor.role, sql: `EXISTS (
        SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
        WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.role = ?
        AND a.password_salt = ? AND a.password_hash = ? AND a.must_change_password = 0
        AND (a.role = 'Admin' OR EXISTS (SELECT 1 FROM member_trainer_assignments
          WHERE member_id = w.member_id AND staff_id = a.id)))`,
        args: [actor.sessionHash, actor.id, now, actor.role, actor.password_salt, actor.password_hash] }, now);
    });
    return response ?? c.res;
  }
  const row = (c: Context<AppEnv>, a: Principal, id: string) => c.env.DB.prepare(`SELECT w.*, m.cancelled_at
    FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
    WHERE w.id = ? AND ${a.sql}`).bind(id, ...a.args).first<WorkoutRow>();
  app.get('/api/v1/members/:memberId/workouts', c => withActor(c, async (a, now) => {
    const url = new URL(c.req.url), p = url.searchParams, from = p.get('from'), to = p.get('to'), cursor = p.get('cursor');
    if ([...p.keys()].some(k => !['from', 'to', 'cursor'].includes(k) || p.getAll(k).length !== 1) ||
      !from || !to || !dateValid(from) || !dateValid(to) || from > to ||
      Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 30 * 86400000) return c.json(invalid, 400);
    const memberId = c.req.param('memberId');
    let after: { member: string; from: string; to: string; time: number; id: string } | undefined;
    if (cursor !== null) {
      try {
        if (!/^[A-Za-z0-9_-]{1,1024}$/.test(cursor)) throw new Error();
        after = decode(cursor);
        if (!after || after.member !== memberId || after.from !== from || after.to !== to ||
          !Number.isSafeInteger(after.time) || typeof after.id !== 'string' || !after.id || encode(after) !== cursor ||
          Object.keys(after).sort().join(',') !== 'from,id,member,time,to') throw new Error();
      } catch { return c.json(invalid, 400); }
    }
    // The same authorization predicate is used even for an empty result page.
    const access = await c.env.DB.prepare(`SELECT 1 FROM members target WHERE target.id = ? AND EXISTS
      (SELECT 1 FROM (SELECT target.id AS member_id) w WHERE ${a.sql})`).bind(memberId, ...a.args).first();
    if (!access) return c.json(missing, 404);
    const rows = await c.env.DB.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w
      JOIN memberships m ON m.id = w.membership_id WHERE w.member_id = ? AND w.local_date >= ? AND w.local_date <= ?
      AND ${a.sql} AND (? IS NULL OR w.started_at < ? OR (w.started_at = ? AND w.id < ?))
      ORDER BY w.started_at DESC, w.id DESC LIMIT 101`)
      .bind(memberId, from, to, ...a.args, after?.time ?? null, after?.time ?? null, after?.time ?? null, after?.id ?? '')
      .all<WorkoutRow>();
    const page = rows.results.slice(0, 100), last = page[page.length - 1];
    return c.json({ workouts: page.map(w => serializeWorkout(w, now)), nextCursor: rows.results.length > 100
      ? encode({ member: memberId, from, to, time: last.started_at, id: last.id }) : null });
  }));
  app.patch('/api/v1/workouts/:workoutId/history', c => withActor(c, async (a, now) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) return c.json(fail('cross_origin', 'Cross-origin request denied.'), 403);
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json(invalid, 400); }
    const parsed = patch.safeParse(body);
    if (!parsed.success) return c.json(invalid, 400);
    const id = c.req.param('workoutId'), existing = await row(c, a, id);
    if (!existing) return c.json(missing, 404);
    const data = parsed.data, sets = data.sets;
    if (sets) {
      const exercises = JSON.parse(existing.exercises_json) as { exerciseId: string; measurementType: string }[];
      if (sets.some(s => !exercises.some(e => e.exerciseId === s.exerciseId && e.measurementType === s.type))) {
        return c.json(invalid, 400);
      }
    }
    const writeTime = clock(), today = dates(writeTime)[0], earliest = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10);
    // Refresh the session deadline at write time, including when authentication took time.
    const authArgs = a.args.slice(); authArgs[a.role === 'Member' ? 3 : 2] = writeTime;
    const memberGate = a.role !== 'Member' ? '1' : `w.local_date BETWEEN ? AND ? AND EXISTS
      (SELECT 1 FROM memberships p WHERE p.member_id = w.member_id AND p.cancelled_at IS NULL
        AND p.start_date <= ? AND p.end_date_exclusive > ?) AND NOT EXISTS
      (SELECT 1 FROM memberships d WHERE d.member_id = w.member_id AND d.cancelled_at IS NULL
        AND d.payment_deadline < ? AND d.total_centimos - d.paid_centimos - d.voided_centimos > 0)`;
    const gateArgs = a.role === 'Member' ? [earliest, today, today, today, today] : [];
    const hasSets = sets !== undefined, hasNotes = data.notes !== undefined, json = JSON.stringify(sets ?? []);
    const event = crypto.randomUUID();
    const results = await c.env.DB.batch<WorkoutRow>([
      c.env.DB.prepare(`INSERT INTO workout_changes
        (id,workout_id,revision,actor_id,actor_role,occurred_at,changed_fields_json,before_json,after_json)
        SELECT ?,w.id,w.revision + 1,?,?,?, ?,
          CASE WHEN ? THEN CASE WHEN ? THEN json_object('sets',json(w.sets_json),'notes',w.notes)
            ELSE json_object('sets',json(w.sets_json)) END ELSE json_object('notes',w.notes) END,
          CASE WHEN ? THEN CASE WHEN ? THEN json_object('sets',json(?),'notes',?)
            ELSE json_object('sets',json(?)) END ELSE json_object('notes',?) END
        FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.id = ? AND w.revision = ? AND ${a.sql} AND ${memberGate}
          AND (w.status IN ('completed','timed_out','cancelled') OR
            (w.status = 'running' AND (m.cancelled_at IS NOT NULL OR w.started_at <= ? - 14400000)))
          AND (? = 0 OR NOT EXISTS (SELECT 1 FROM json_each(?) s WHERE NOT EXISTS (
            SELECT 1 FROM json_each(w.exercises_json) e
            WHERE json_extract(e.value,'$.exerciseId') = json_extract(s.value,'$.exerciseId')
            AND json_extract(e.value,'$.measurementType') = json_extract(s.value,'$.type'))))`)
        .bind(event, a.id, a.role, writeTime, JSON.stringify([...(hasSets ? ['sets'] : []), ...(hasNotes ? ['notes'] : [])]),
          +hasSets, +hasNotes, +hasSets, +hasNotes, json, data.notes ?? null, json, data.notes ?? null,
          id, data.expectedRevision,
          ...authArgs, ...gateArgs, writeTime, +hasSets, json),
      c.env.DB.prepare(`UPDATE workout_sessions SET revision = revision + 1,
        sets_json = CASE WHEN ? THEN ? ELSE sets_json END, notes = CASE WHEN ? THEN ? ELSE notes END
        WHERE id = ? AND EXISTS (SELECT 1 FROM workout_changes WHERE id = ?)`)
        .bind(+hasSets, json, +hasNotes, data.notes ?? null, id, event),
      c.env.DB.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.id = ? AND EXISTS (SELECT 1 FROM workout_changes WHERE id = ?)`).bind(id, event)
    ]);
    const updated = results[2].results[0];
    return updated ? c.json(serializeWorkout(updated, writeTime)) : c.json(conflict, 409);
  }));
  app.get('/api/v1/workouts/:workoutId/changes', c => withActor(c, async (a, now) => {
    if (a.role !== 'Admin') return c.json(fail('forbidden', 'Access denied.'), 403);
    const p = new URL(c.req.url).searchParams, raw = p.get('beforeRevision');
    if ([...p.keys()].some(k => k !== 'beforeRevision' || p.getAll(k).length !== 1) ||
      (raw !== null && (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))))) return c.json(invalid, 400);
    const id = c.req.param('workoutId');
    if (!await row(c, a, id)) return c.json(missing, 404);
    const results = await c.env.DB.prepare(`SELECT ch.revision,ch.actor_id,ch.actor_role,ch.occurred_at,
      ch.changed_fields_json
      FROM workout_changes ch JOIN workout_sessions w ON w.id = ch.workout_id
      WHERE w.id = ? AND ${a.sql} AND (? IS NULL OR ch.revision < ?)
      ORDER BY ch.revision DESC LIMIT 101`).bind(id, ...a.args, raw === null ? null : Number(raw),
        raw === null ? null : Number(raw)).all<{ revision: number; actor_id: string; actor_role: string;
          occurred_at: number; changed_fields_json: string }>();
    const page = results.results.slice(0, 100);
    return c.json({ changes: page.map(x => ({ revision: x.revision, actorId: x.actor_id, actorRole: x.actor_role,
      occurredAt: new Date(x.occurred_at).toISOString(), changedFields: JSON.parse(x.changed_fields_json) })),
      nextBeforeRevision: results.results.length > 100 ? page[page.length - 1].revision : null });
  }));
}
