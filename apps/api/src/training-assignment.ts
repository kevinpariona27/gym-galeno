import { type Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { type AppEnv } from './index.js';
import { notDeactivated } from './staff-deactivation.js';

const failure = (code: string, message: string) => ({ code, message });
const input = z.strictObject({ trainerId: z.string().min(1).nullable(), expectedRevision: z.number().int().min(0).safe() });

export function registerTrainingAssignment(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.get('/api/v1/me/assigned-members', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
    if (actor.role !== 'Trainer') return c.json(failure('forbidden', 'Access denied.'), 403);
    const { results } = await c.env.DB.prepare(`SELECT m.id, m.name, r.name AS routineName
      FROM member_trainer_assignments AS a JOIN members AS m ON m.id = a.member_id
      LEFT JOIN member_training_routines AS r ON r.member_id = m.id AND r.archived_at IS NULL
      WHERE a.staff_id = ? ORDER BY m.name, m.id`).bind(actor.id).all<{ id: string; name: string; routineName: string | null }>();
    return c.json({ trainerId: actor.id, members: results });
  });
  const path = '/api/v1/members/:memberId/trainer-assignment';
  app.use(path, authenticate, async (c, next) => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
    if (!['Admin', 'Reception'].includes(actor.role)) return c.json(failure('forbidden', 'Access denied.'), 403);
    await next();
  });
  app.get(path, async c => {
    const memberId = c.req.param('memberId');
    const row = await c.env.DB.prepare(`SELECT a.staff_id,
      COALESCE(r.revision, CASE WHEN a.staff_id IS NULL THEN 0 ELSE 1 END) AS revision
      FROM members AS m LEFT JOIN member_trainer_assignments AS a ON a.member_id = m.id
      LEFT JOIN training_assignment_revisions AS r ON r.member_id = m.id WHERE m.id = ?`)
      .bind(memberId).first<{ staff_id: string | null; revision: number }>();
    if (!row) return c.json(failure('not_found', 'Not found.'), 404);
    return c.json({ memberId, trainerId: row.staff_id, revision: row.revision });
  });
  app.put(path, async c => {
    const parsed = input.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const { trainerId, expectedRevision } = parsed.data;
    const memberId = c.req.param('memberId'); const actor = c.get('actor'); const command = crypto.randomUUID();
    const db = c.env.DB;
    // The unique command gates the canonical mutation in the same atomic D1 batch.
    const marker = db.prepare(`INSERT INTO training_assignment_revisions (member_id,revision,command_id)
      SELECT m.id, ?, ? FROM members AS m
      LEFT JOIN training_assignment_revisions AS r ON r.member_id = m.id
      LEFT JOIN member_trainer_assignments AS a ON a.member_id = m.id
      WHERE m.id = ? AND COALESCE(r.revision, CASE WHEN a.staff_id IS NULL THEN 0 ELSE 1 END) = ?
      AND ? < 9007199254740991
      AND (? IS NULL OR EXISTS (SELECT 1 FROM staff WHERE id = ? AND role = 'Trainer' AND ${notDeactivated('staff.id')}))
      AND EXISTS (SELECT 1 FROM staff_sessions AS s JOIN staff AS actor ON actor.id = s.staff_id
        WHERE s.token_hash = ? AND s.staff_id = ? AND s.expires_at > ? AND actor.role = ?
        AND actor.role IN ('Admin','Reception') AND actor.must_change_password = 0
        AND actor.password_salt = ? AND actor.password_hash = ?)
      ON CONFLICT(member_id) DO UPDATE SET revision = excluded.revision, command_id = excluded.command_id`)
      .bind(expectedRevision + 1, command, memberId, expectedRevision, expectedRevision, trainerId, trainerId,
        actor.sessionHash, actor.id, clock(), actor.role, actor.password_salt, actor.password_hash);
    const mutation = trainerId === null
      ? db.prepare(`DELETE FROM member_trainer_assignments WHERE member_id = ?
          AND EXISTS (SELECT 1 FROM training_assignment_revisions WHERE member_id = ? AND command_id = ?)`)
        .bind(memberId, memberId, command)
      : db.prepare(`INSERT INTO member_trainer_assignments (member_id,staff_id)
          SELECT ?,? WHERE EXISTS (SELECT 1 FROM training_assignment_revisions WHERE member_id = ? AND command_id = ?)
          ON CONFLICT(member_id) DO UPDATE SET staff_id = excluded.staff_id`)
        .bind(memberId, trainerId, memberId, command);
    const results = await db.batch([marker, mutation]);
    if (results[0].meta.changes !== 1) {
      const member = await db.prepare('SELECT id FROM members WHERE id = ?').bind(memberId).first();
      if (!member) return c.json(failure('not_found', 'Not found.'), 404);
      if (trainerId !== null) {
        const trainer = await db.prepare(`SELECT id FROM staff WHERE id = ? AND role = 'Trainer' AND ${notDeactivated('staff.id')}`)
          .bind(trainerId).first();
        if (!trainer) return c.json(failure('not_found', 'Not found.'), 404);
      }
      return c.json(failure('conflict', 'Revision or authorization changed.'), 409);
    }
    return c.json({ memberId, trainerId, revision: expectedRevision + 1 });
  });
}
