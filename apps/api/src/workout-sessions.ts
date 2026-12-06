import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';
import { dates } from './entry-preflight.js';

export type WorkoutRow = { id: string; member_id: string; membership_id: string; routine_id: string;
  day: number; exercises_json: string; started_at: number; local_date: string; status: string;
  revision: number; sets_json: string; notes: string | null; cancelled_at: number | null };
export function serializeWorkout(row: WorkoutRow, now: number) {
  const status = row.status === 'running'
    ? (row.cancelled_at !== null ? 'cancelled' : row.started_at + 14400000 <= now ? 'timed_out' : 'running')
    : row.status;
  return { id: row.id, memberId: row.member_id, membershipId: row.membership_id, routineId: row.routine_id,
    day: row.day, exercises: JSON.parse(row.exercises_json), startedAt: new Date(row.started_at).toISOString(),
    localDate: row.local_date, status, revision: row.revision, sets: JSON.parse(row.sets_json), notes: row.notes };
}
const failure = (code: string, message: string) => ({ code, message });
const memberSession = `SELECT 1 FROM member_sessions WHERE token_hash = ? AND member_id = ? AND expires_at > ?`;
const live = `w.status = 'running' AND w.started_at > ? - 14400000 AND m.cancelled_at IS NULL`;

export async function workoutMemberAuth(c: import('hono').Context<AppEnv>, now: number) {
  const cookies = (c.req.header('cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('session='));
  const token = cookies.length === 1 ? cookies[0].slice(8) : '';
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  const hash = Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
  const member = await c.env.DB.prepare('SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(hash, now).first<{ member_id: string }>();
  return member ? { id: member.member_id, hash } : null;
}

const repetition = z.number().int().min(1).max(100000);
const setSchema = z.discriminatedUnion('type', [
  z.strictObject({ exerciseId: z.string().min(1), type: z.literal('weight_repetitions'),
    weightGrams: z.number().int().min(0).max(10000000), repetitions: repetition }),
  z.strictObject({ exerciseId: z.string().min(1), type: z.literal('repetitions'), repetitions: repetition }),
  z.strictObject({ exerciseId: z.string().min(1), type: z.literal('duration'),
    durationSeconds: z.number().int().min(1).max(86400) })
]);
export const workoutSetsSchema = z.array(setSchema).max(1000);
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

export function registerWorkoutSessions(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.on(['PUT', 'POST'], ['/api/v1/me/workouts/:workoutId/sets', '/api/v1/me/workouts/:workoutId/finish'], async (c, next) => {
    const finish = c.req.path.endsWith('/finish');
    if ((finish && c.req.method !== 'POST') || (!finish && c.req.method !== 'PUT')) return next();
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json(failure('cross_origin', 'Cross-origin request denied.'), 403);
    }
    const db = c.env.DB, now = clock(), member = await workoutMemberAuth(c, now);
    if (!member) {
      const response = await authenticate(c, async () => { c.res = c.json(failure('forbidden', 'Access denied.'), 403); });
      return response ?? c.res;
    }
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
    const parsed = finish
      ? z.strictObject({ expectedRevision: revision }).transform(data => ({ ...data, sets: null })).safeParse(body)
      : z.strictObject({ expectedRevision: revision, sets: workoutSetsSchema }).safeParse(body);
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const id = c.req.param('workoutId');
    const existing = await db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w
      JOIN memberships m ON m.id = w.membership_id WHERE w.id = ? AND w.member_id = ?
      AND EXISTS (${memberSession})`).bind(id, member.id, member.hash, member.id, now).first<WorkoutRow>();
    if (!existing) return c.json(failure('not_found', 'Not found.'), 404);
    const sets = parsed.data.sets;
    if (sets) {
      const exercises = JSON.parse(existing.exercises_json) as { exerciseId: string; measurementType: string }[];
      if (sets.some(set => !exercises.some(e => e.exerciseId === set.exerciseId && e.measurementType === set.type))) {
        return c.json(failure('invalid_request', 'Invalid request.'), 400);
      }
    }
    const event = crypto.randomUUID(), setsJson = JSON.stringify(sets), field = finish ? 'status' : 'sets';
    const writeTime = clock();
    // The event captures the actual pre-update row; its unique ID gates the update and returned row.
    const results = await db.batch<WorkoutRow>([
      db.prepare(`INSERT INTO workout_changes
        (id,workout_id,revision,actor_id,actor_role,occurred_at,changed_fields_json,before_json,after_json)
        SELECT ?,w.id,w.revision + 1,?,'Member',?, ?,
          CASE WHEN ? THEN json_object('status',w.status) ELSE json_object('sets',json(w.sets_json)) END,
          CASE WHEN ? THEN json_object('status','completed') ELSE json_object('sets',json(?)) END
        FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.id = ? AND w.member_id = ? AND w.revision = ? AND ${live}
          AND EXISTS (${memberSession})
          AND (? OR NOT EXISTS (SELECT 1 FROM json_each(?) s WHERE NOT EXISTS (
            SELECT 1 FROM json_each(w.exercises_json) e
            WHERE json_extract(e.value,'$.exerciseId') = json_extract(s.value,'$.exerciseId')
              AND json_extract(e.value,'$.measurementType') = json_extract(s.value,'$.type'))))`)
        .bind(event, member.id, writeTime, JSON.stringify([field]), finish ? 1 : 0, finish ? 1 : 0, setsJson,
          id, member.id, parsed.data.expectedRevision, writeTime, member.hash, member.id, writeTime,
          finish ? 1 : 0, setsJson),
      db.prepare(`UPDATE workout_sessions SET revision = revision + 1,
        sets_json = CASE WHEN ? THEN sets_json ELSE ? END,
        status = CASE WHEN ? THEN 'completed' ELSE status END,
        completed_at = CASE WHEN ? THEN ? ELSE completed_at END
        WHERE id = ? AND EXISTS (SELECT 1 FROM workout_changes WHERE id = ?)`)
        .bind(finish ? 1 : 0, setsJson, finish ? 1 : 0, finish ? 1 : 0, writeTime, id, event),
      db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.id = ? AND EXISTS (SELECT 1 FROM workout_changes WHERE id = ?)`).bind(id, event)
    ]);
    const row = results[2].results[0];
    return row ? c.json(serializeWorkout(row, writeTime)) : c.json(failure('conflict', 'Workout changed.'), 409);
  });
  app.post('/api/v1/me/workouts', async c => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json(failure('cross_origin', 'Cross-origin request denied.'), 403);
    }
    const db = c.env.DB, now = clock(), member = await workoutMemberAuth(c, now);
    if (!member) {
      const response = await authenticate(c, async () => { c.res = c.json(failure('forbidden', 'Access denied.'), 403); });
      return response ?? c.res;
    }
    if ((await c.req.arrayBuffer()).byteLength !== 0) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const today = dates(now)[0], id = crypto.randomUUID();
    const results = await db.batch<WorkoutRow>([
      db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.member_id = ? AND ${live} AND EXISTS (${memberSession})`)
        .bind(member.id, now, member.hash, member.id, now),
      db.prepare(`INSERT INTO workout_sessions
        (id,member_id,membership_id,routine_id,day,exercises_json,started_at,local_date,status)
        SELECT ?, r.member_id, p.id, r.id,
          COALESCE((SELECT (w.day % json_array_length(r.days_json)) + 1 FROM workout_sessions w
            WHERE w.routine_id = r.id AND w.status = 'completed'
            ORDER BY w.completed_at DESC, w.id DESC LIMIT 1), 1),
          json_extract(r.days_json, '$[' || (COALESCE((SELECT (w.day % json_array_length(r.days_json)) + 1
            FROM workout_sessions w WHERE w.routine_id = r.id AND w.status = 'completed'
            ORDER BY w.completed_at DESC, w.id DESC LIMIT 1), 1) - 1) || '].exercises'), ?, ?, 'candidate'
        FROM member_training_routines r JOIN memberships p ON p.member_id = r.member_id
        WHERE r.member_id = ? AND r.archived_at IS NULL AND p.cancelled_at IS NULL
          AND p.start_date <= ? AND p.end_date_exclusive > ?
          AND p.id = (SELECT id FROM memberships WHERE member_id = r.member_id AND cancelled_at IS NULL
            AND start_date <= ? AND end_date_exclusive > ? ORDER BY end_date_exclusive DESC, id LIMIT 1)
          AND EXISTS (${memberSession})
          AND EXISTS (SELECT 1 FROM attendance WHERE member_id = r.member_id AND local_date = ?)
          AND NOT EXISTS (SELECT 1 FROM memberships debt WHERE debt.member_id = r.member_id
            AND debt.cancelled_at IS NULL AND debt.payment_deadline < ?
            AND debt.total_centimos - debt.paid_centimos - debt.voided_centimos > 0)
          AND NOT EXISTS (SELECT 1 FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
            WHERE w.member_id = r.member_id AND ${live})`)
        .bind(id, now, today, member.id, today, today, today, today, member.hash, member.id, now, today, today, now),
      db.prepare(`UPDATE workout_sessions SET status = CASE WHEN EXISTS
        (SELECT 1 FROM memberships WHERE id = membership_id AND cancelled_at IS NOT NULL)
        THEN 'cancelled' ELSE 'timed_out' END WHERE member_id = ? AND status = 'running'
        AND EXISTS (SELECT 1 FROM workout_sessions WHERE id = ? AND status = 'candidate')`).bind(member.id, id),
      db.prepare("UPDATE workout_sessions SET status = 'running' WHERE id = ? AND status = 'candidate'").bind(id),
      db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w JOIN memberships m ON m.id = w.membership_id
        WHERE w.id = ?`).bind(id)
    ]);
    const row = results[0].results[0] ?? results[4].results[0];
    if (!row) return c.json(failure('conflict', 'Workout eligibility changed.'), 409);
    return c.json(serializeWorkout(row, now), results[0].results[0] ? 200 : 201);
  });
  app.get('/api/v1/workouts/:workoutId', async c => {
    const db = c.env.DB, now = clock(), member = await workoutMemberAuth(c, now), id = c.req.param('workoutId');
    if (member) {
      const row = await db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w
        JOIN memberships m ON m.id = w.membership_id WHERE w.id = ? AND w.member_id = ?
        AND EXISTS (${memberSession})`).bind(id, member.id, member.hash, member.id, now).first<WorkoutRow>();
      return row ? c.json(serializeWorkout(row, now)) : c.json(failure('not_found', 'Not found.'), 404);
    }
    const response = await authenticate(c, async () => {
      const actor = c.get('actor');
      if (actor.must_change_password || !['Admin', 'Trainer'].includes(actor.role)) {
        c.res = c.json(failure('forbidden', 'Access denied.'), 403);
        return;
      }
      const row = await db.prepare(`SELECT w.*, m.cancelled_at FROM workout_sessions w
        JOIN memberships m ON m.id = w.membership_id WHERE w.id = ? AND EXISTS (
          SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
          WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.role = ?
          AND a.password_salt = ? AND a.password_hash = ? AND a.must_change_password = 0
          AND (a.role = 'Admin' OR EXISTS (SELECT 1 FROM member_trainer_assignments
            WHERE member_id = w.member_id AND staff_id = a.id)))`)
        .bind(id, actor.sessionHash, actor.id, now, actor.role, actor.password_salt, actor.password_hash)
        .first<WorkoutRow>();
      c.res = row ? c.json(serializeWorkout(row, now)) : c.json(failure('not_found', 'Not found.'), 404);
    });
    return response ?? c.res;
  });
}
