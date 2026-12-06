import { type Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { type AppEnv } from './index.js';

const failure = (code: string, message: string) => ({ code, message });
const input = z.strictObject({
  expectedActiveId: z.string().min(1).nullable(), templateId: z.string().min(1).nullable(),
  name: z.string().refine(value => Array.from(value).length <= 120 && /\S/u.test(value)),
  days: z.array(z.strictObject({ day: z.number().int().min(1), exerciseIds: z.array(z.string().min(1)).max(64) }))
    .min(1).max(31).refine(days => days.every((day, index) => day.day === index + 1))
});
type Row = { id: string; member_id: string; template_id: string | null; name: string; days_json: string };
const response = (row: Row) => ({ id: row.id, memberId: row.member_id, templateId: row.template_id,
  status: 'active' as const, name: row.name, days: JSON.parse(row.days_json) });
const staffGuard = `SELECT 1 FROM staff_sessions AS s JOIN staff AS a ON a.id = s.staff_id
  WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.role = ?
  AND a.password_salt = ? AND a.password_hash = ? AND a.must_change_password = 0
  AND (a.role = 'Admin' OR (a.role = 'Trainer' AND EXISTS (
    SELECT 1 FROM member_trainer_assignments WHERE member_id = ? AND staff_id = a.id)))`;
// Resolve template fields and fallback catalog fields in the same conditional insert.
const snapshot = `(SELECT json_group_array(json_object('day', json_extract(d.value, '$.day'),
  'exercises', json((SELECT json_group_array(json_object('exerciseId', e.id,
    'name', COALESCE((SELECT json_extract(x.value, '$.name') FROM training_templates AS t,
      json_each(t.days_json) AS td, json_each(td.value, '$.exercises') AS x
      WHERE t.id = ? AND json_extract(x.value, '$.exerciseId') = e.id LIMIT 1), e.name),
    'measurementType', COALESCE((SELECT json_extract(x.value, '$.measurementType') FROM training_templates AS t,
      json_each(t.days_json) AS td, json_each(td.value, '$.exercises') AS x
      WHERE t.id = ? AND json_extract(x.value, '$.exerciseId') = e.id LIMIT 1), e.measurement_type)))
    FROM json_each(d.value, '$.exerciseIds') AS requested JOIN training_exercises AS e ON e.id = requested.value))))
  FROM json_each(?) AS d)`;
const allExist = `NOT EXISTS (SELECT 1 FROM json_each(?) AS d, json_each(d.value, '$.exerciseIds') AS x
  WHERE NOT EXISTS (SELECT 1 FROM training_exercises WHERE id = x.value))`;

export function registerTrainingRoutines(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  const path = '/api/v1/members/:memberId/routine';
  app.use(path, async (c, next) => {
    const cookies = (c.req.header('cookie') ?? '').split(';').map(part => part.trim())
      .filter(part => part.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (/^[0-9a-f]{64}$/.test(token)) {
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
      const hash = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      const member = await c.env.DB.prepare(
        'SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?')
        .bind(hash, clock()).first<{ member_id: string }>();
      if (member) {
        if (c.req.method !== 'GET' || member.member_id !== c.req.param('memberId')) {
          return c.json(failure('forbidden', 'Access denied.'), 403);
        }
        const row = await c.env.DB.prepare(`SELECT r.* FROM member_training_routines AS r
          WHERE r.member_id = ? AND r.archived_at IS NULL AND EXISTS (
            SELECT 1 FROM member_sessions WHERE token_hash = ? AND member_id = r.member_id AND expires_at > ?)`)
          .bind(member.member_id, hash, clock()).first<Row>();
        return row ? c.json(response(row)) : c.json(failure('not_found', 'Not found.'), 404);
      }
    }
    return authenticate(c, next);
  });
  app.use(path, async (c, next) => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
    if (!['Admin', 'Trainer'].includes(actor.role)) return c.json(failure('forbidden', 'Access denied.'), 403);
    await next();
  });
  app.get(path, async c => {
    const actor = c.get('actor'); const memberId = c.req.param('memberId'); const db = c.env.DB;
    const auth = [actor.sessionHash, actor.id, clock(), actor.role, actor.password_salt, actor.password_hash, memberId];
    const row = await db.prepare(`SELECT * FROM member_training_routines WHERE member_id = ? AND archived_at IS NULL
      AND EXISTS (${staffGuard})`).bind(memberId, ...auth).first<Row>();
    if (row) return c.json(response(row));
    if (!await db.prepare(staffGuard).bind(...auth).first()) return c.json(failure('forbidden', 'Access denied.'), 403);
    return c.json(failure('not_found', 'Not found.'), 404);
  });
  app.put(path, async c => {
    const actor = c.get('actor'); const memberId = c.req.param('memberId'); const db = c.env.DB;
    const auth = [actor.sessionHash, actor.id, clock(), actor.role, actor.password_salt, actor.password_hash, memberId];
    if (!await db.prepare(staffGuard).bind(...auth).first()) return c.json(failure('forbidden', 'Access denied.'), 403);
    const parsed = input.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const data = parsed.data; const days = JSON.stringify(data.days); const id = crypto.randomUUID();
    const results = await db.batch<Row>([
      db.prepare(`INSERT INTO member_training_routines (id,member_id,template_id,name,days_json,archived_at)
        SELECT ?,?,?,?,${snapshot},-1 WHERE EXISTS (SELECT 1 FROM members WHERE id = ?)
        AND (? IS NULL OR EXISTS (SELECT 1 FROM training_templates WHERE id = ?))
        AND ${allExist} AND (SELECT id FROM member_training_routines WHERE member_id = ? AND archived_at IS NULL) IS ?
        AND EXISTS (${staffGuard}) RETURNING *`)
        .bind(id, memberId, data.templateId, data.name, data.templateId, data.templateId, days, memberId,
          data.templateId, data.templateId, days, memberId, data.expectedActiveId, ...auth),
      db.prepare(`UPDATE member_training_routines SET archived_at = ? WHERE member_id = ? AND archived_at IS NULL
        AND EXISTS (SELECT 1 FROM member_training_routines WHERE id = ? AND archived_at = -1)`)
        .bind(clock(), memberId, id),
      db.prepare('UPDATE member_training_routines SET archived_at = NULL WHERE id = ? AND archived_at = -1').bind(id)
    ]);
    const row = results[0].results[0];
    if (row) return c.json(response(row));
    if (!await db.prepare(staffGuard).bind(...auth).first()) return c.json(failure('forbidden', 'Access denied.'), 403);
    if (!await db.prepare('SELECT 1 FROM members WHERE id = ?').bind(memberId).first()) {
      return c.json(failure('not_found', 'Not found.'), 404);
    }
    if (data.templateId && !await db.prepare('SELECT 1 FROM training_templates WHERE id = ?')
      .bind(data.templateId).first()) {
      return c.json(failure('not_found', 'Not found.'), 404);
    }
    if (!await db.prepare(`SELECT 1 WHERE ${allExist}`).bind(days).first()) {
      return c.json(failure('not_found', 'Not found.'), 404);
    }
    return c.json(failure('conflict', 'Active routine or authorization changed.'), 409);
  });
}
