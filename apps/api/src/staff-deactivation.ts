import type { Context, Hono } from 'hono';
import type { AppEnv } from './index.js';
import { adminGuard } from './memberships.js';

const failure = (code: string, message: string) => ({ code, message });
const forbidden = failure('forbidden', 'Administrator access required.');

/** True for a `staff` row that may be used. Pass the column or alias that holds its id. */
export const notDeactivated = (id: string) => `NOT EXISTS (SELECT 1 FROM staff_deactivations AS closed WHERE closed.staff_id = ${id})`;

// The app already authenticates every /staff path and applies the password-change gate there.
export function registerStaffDeactivation(app: Hono<AppEnv>, clock: () => number) {
  const session = (c: Context<AppEnv>, now: number) => {
    const actor = c.get('actor');
    return [actor.sessionHash, actor.id, now, actor.password_hash];
  };
  async function rejected(c: Context<AppEnv>, staffId: string) {
    const db = c.env.DB;
    if (!await db.prepare(adminGuard).bind(...session(c, clock())).first()) return c.json(forbidden, 403);
    if (!await db.prepare('SELECT 1 FROM staff WHERE id = ?').bind(staffId).first()) return c.json(failure('not_found', 'Not found.'), 404);
    return c.json(failure('conflict', 'Account state changed.'), 409);
  }

  app.post('/api/v1/staff/:staffId/deactivation', async c => {
    const actor = c.get('actor');
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const staffId = c.req.param('staffId');
    // Whoever deactivates keeps their own account, so one working administrator always remains.
    if (staffId === actor.id) return c.json(failure('own_account', 'Another administrator must deactivate this account.'), 409);
    const db = c.env.DB;
    const now = clock();
    const command = crypto.randomUUID();
    // Every later statement depends on this command having closed the account, all in one atomic batch.
    const closed = 'EXISTS (SELECT 1 FROM staff_deactivations WHERE command_id = ?)';
    const [marker] = await db.batch([
      db.prepare(`INSERT INTO staff_deactivations (staff_id, deactivated_by, deactivated_at, command_id)
        SELECT id, ?, ?, ? FROM staff WHERE id = ? AND EXISTS (${adminGuard})
        ON CONFLICT(staff_id) DO NOTHING`).bind(actor.id, now, command, staffId, ...session(c, now)),
      // Without a password no session can be granted, and writes already in progress fail their own check.
      db.prepare(`UPDATE staff SET password_salt = NULL, password_hash = NULL, must_change_password = 1
        WHERE id = ? AND ${closed}`).bind(staffId, command),
      db.prepare(`DELETE FROM staff_sessions WHERE staff_id = ? AND ${closed}`).bind(staffId, command),
      db.prepare(`UPDATE staff_recovery SET consumed = 1 WHERE staff_id = ? AND ${closed}`).bind(staffId, command),
      db.prepare(`DELETE FROM identity_email_tokens WHERE account_kind = 'staff' AND account_id = ? AND ${closed}`).bind(staffId, command),
      // Advancing the revision keeps a screen opened earlier from overwriting this change.
      db.prepare(`INSERT INTO training_assignment_revisions (member_id, revision, command_id)
        SELECT assigned.member_id, COALESCE(known.revision, 1) + 1, ?
        FROM member_trainer_assignments AS assigned
        LEFT JOIN training_assignment_revisions AS known ON known.member_id = assigned.member_id
        WHERE assigned.staff_id = ? AND ${closed}
        ON CONFLICT(member_id) DO UPDATE SET revision = excluded.revision, command_id = excluded.command_id`).bind(command, staffId, command),
      db.prepare(`DELETE FROM member_trainer_assignments WHERE staff_id = ? AND ${closed}`).bind(staffId, command),
      db.prepare(`INSERT INTO identity_audit (id, actor_id, target_id, action, created_at)
        SELECT ?, ?, ?, 'staff_deactivate', ? WHERE ${closed}`).bind(crypto.randomUUID(), actor.id, staffId, now, command)
    ]);
    return marker.meta.changes === 1 ? c.body(null, 204) : rejected(c, staffId);
  });

  app.post('/api/v1/staff/:staffId/reactivation', async c => {
    const actor = c.get('actor');
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const staffId = c.req.param('staffId');
    const db = c.env.DB;
    const now = clock();
    const [reopened] = await db.batch([
      db.prepare(`DELETE FROM staff_deactivations WHERE staff_id = ? AND EXISTS (${adminGuard})`).bind(staffId, ...session(c, now)),
      db.prepare(`INSERT INTO identity_audit (id, actor_id, target_id, action, created_at)
        SELECT ?, ?, ?, 'staff_reactivate', ? WHERE changes() = 1`).bind(crypto.randomUUID(), actor.id, staffId, now)
    ]);
    return reopened.meta.changes === 1 ? c.body(null, 204) : rejected(c, staffId);
  });
}
