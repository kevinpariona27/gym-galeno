import type { Hono, MiddlewareHandler } from 'hono';
import type { AppEnv } from './index.js';
import { workoutMemberAuth } from './workout-sessions.js';

type RecordRow = {
  exerciseId: string;
  exerciseName: string;
  weightGrams: number;
  localDate: string;
};

export function registerWorkoutRecords(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.get('/api/v1/me/workouts/records', async c => {
    const member = await workoutMemberAuth(c, clock());
    if (!member) {
      // Use the same staff denial as member-only workout writes.
      const response = await authenticate(c, async () => { c.res = c.json({ code: 'forbidden', message: 'Access denied.' }, 403); });
      return response ?? c.res;
    }
    if (new URL(c.req.url).searchParams.size) {
      return c.json({ code: 'invalid_request', message: 'Invalid request.' }, 400);
    }

    // Rank the current saved sets, not the audit log or the bounded history response.
    // Keep a session row even when it has no records so revocation cannot look like empty history.
    const { results } = await c.env.DB.prepare(`
      WITH active_member AS (
        SELECT member_id FROM member_sessions WHERE token_hash = ? AND member_id = ? AND expires_at > ?
      ), ranked AS (
        SELECT w.id, w.local_date AS localDate,
          set_data.value ->> '$.exerciseId' AS exerciseId,
          set_data.value ->> '$.weightGrams' AS weightGrams,
          ROW_NUMBER() OVER (
            PARTITION BY set_data.value ->> '$.exerciseId'
            ORDER BY set_data.value ->> '$.weightGrams' DESC, w.local_date DESC, w.started_at DESC, w.id DESC
          ) AS rank
        FROM active_member m JOIN workout_sessions w ON w.member_id = m.member_id
        JOIN json_each(w.sets_json) set_data
        WHERE set_data.value ->> '$.type' = 'weight_repetitions'
      )
      SELECT r.exerciseId, r.weightGrams, r.localDate,
        (SELECT exercise.value ->> '$.name' FROM json_each(w.exercises_json) exercise
          WHERE exercise.value ->> '$.exerciseId' = r.exerciseId LIMIT 1) AS exerciseName
      FROM active_member m
      LEFT JOIN ranked r ON r.rank = 1
      LEFT JOIN workout_sessions w ON w.id = r.id
      ORDER BY r.exerciseId`)
      .bind(member.hash, member.id, clock())
      .all<RecordRow | { exerciseId: null }>();

    if (!results.length) return c.json({ code: 'unauthorized', message: 'Authentication required.' }, 401);
    return c.json({ records: results.filter(row => row.exerciseId !== null) });
  });
}
