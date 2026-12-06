import { type Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { type AppEnv } from './index.js';

const name = z.string().refine(value => Array.from(value).length <= 120 && /\S/u.test(value));
const measurementType = z.enum(['weight_repetitions', 'repetitions', 'duration']);
const fields = { name, measurementType };
const revision = z.number().int().min(1).safe();
const days = z.array(z.strictObject({ day: z.number().int().min(1), exerciseIds: z.array(z.string().min(1)).max(64) }))
  .min(1).max(31).refine(value => value.every((day, index) => day.day === index + 1));
const exerciseInput = z.strictObject(fields);
const exerciseReplace = z.strictObject({ ...fields, expectedRevision: revision });
const planInput = z.strictObject({ name, days });
const planReplace = z.strictObject({ name, days, expectedRevision: revision });
const failure = (code: string, message: string) => ({ code, message });
type Actor = AppEnv['Variables']['actor'];
const guard = `SELECT 1 FROM staff_sessions JOIN staff ON staff.id = staff_sessions.staff_id
  WHERE staff_sessions.token_hash = ? AND staff.id = ? AND staff_sessions.expires_at > ?
  AND staff.role = ? AND staff.role IN ('Admin', 'Trainer') AND staff.must_change_password = 0
  AND staff.password_salt = ? AND staff.password_hash = ?`;
const auth = (actor: Actor, now: number) => [actor.sessionHash, actor.id, now, actor.role, actor.password_salt, actor.password_hash];
// A single SQL statement resolves every occurrence from the same catalog snapshot.
// T4 can consume days_json as an independent ordered snapshot with stable exercise IDs.
const snapshot = `(SELECT json_group_array(json_object('day', json_extract(d.value, '$.day'),
  'exercises', json((SELECT json_group_array(json_object('exerciseId', e.id, 'name', e.name,
    'measurementType', e.measurement_type)) FROM json_each(d.value, '$.exerciseIds') AS x
    JOIN training_exercises AS e ON e.id = x.value)))) FROM json_each(?) AS d)`;
const allExist = `NOT EXISTS (SELECT 1 FROM json_each(?) AS d, json_each(d.value, '$.exerciseIds') AS x
  WHERE NOT EXISTS (SELECT 1 FROM training_exercises WHERE id = x.value))`;
type Exercise = { id: string; name: string; measurement_type: string; revision: number };
type Template = { id: string; creator_id: string; name: string; revision: number; days_json: string };
const asExercise = (row: Exercise) => ({ id: row.id, revision: row.revision, name: row.name, measurementType: row.measurement_type });
const asTemplate = (row: Template) => ({ id: row.id, creatorId: row.creator_id, revision: row.revision, name: row.name, days: JSON.parse(row.days_json) });

export function registerTrainingCatalog(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  for (const path of ['/api/v1/exercises', '/api/v1/exercises/*', '/api/v1/training-templates', '/api/v1/training-templates/*']) {
    app.use(path, authenticate, async (c, next) => {
      const actor = c.get('actor');
      if (actor.must_change_password) return c.json(failure('password_change_required', 'Password change required.'), 403);
      if (!['Admin', 'Trainer'].includes(actor.role)) return c.json(failure('forbidden', 'Access denied.'), 403);
      await next();
    });
  }
  app.get('/api/v1/exercises', async c => {
    const rows = await c.env.DB.prepare('SELECT * FROM training_exercises ORDER BY rowid').all<Exercise>();
    return c.json({ exercises: rows.results.map(asExercise) });
  });
  app.post('/api/v1/exercises', async c => {
    const parsed = exerciseInput.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const actor = c.get('actor'); const id = crypto.randomUUID();
    const row = await c.env.DB.prepare(`INSERT INTO training_exercises (id,name,measurement_type,revision)
      SELECT ?,?,?,1 WHERE EXISTS (${guard}) RETURNING *`)
      .bind(id, parsed.data.name, parsed.data.measurementType, ...auth(actor, clock())).first<Exercise>();
    if (!row) return c.json(failure('conflict', 'Authorization changed.'), 409);
    return c.json(asExercise(row), 201);
  });
  app.put('/api/v1/exercises/:id', async c => {
    const parsed = exerciseReplace.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const actor = c.get('actor'); const id = c.req.param('id');
    const row = await c.env.DB.prepare(`UPDATE training_exercises
      SET name = ?, measurement_type = ?, revision = revision + 1
      WHERE id = ? AND revision = ? AND EXISTS (${guard}) RETURNING *`)
      .bind(parsed.data.name, parsed.data.measurementType, id, parsed.data.expectedRevision, ...auth(actor, clock())).first<Exercise>();
    if (!row) {
      const exists = await c.env.DB.prepare('SELECT id FROM training_exercises WHERE id = ?').bind(id).first();
      return exists ? c.json(failure('conflict', 'Revision or authorization changed.'), 409) : c.json(failure('not_found', 'Not found.'), 404);
    }
    return c.json(asExercise(row));
  });
  app.get('/api/v1/training-templates', async c => {
    const rows = await c.env.DB.prepare('SELECT * FROM training_templates ORDER BY rowid').all<Template>();
    return c.json({ templates: rows.results.map(asTemplate) });
  });
  app.post('/api/v1/training-templates', async c => {
    const parsed = planInput.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const actor = c.get('actor'); const input = JSON.stringify(parsed.data.days);
    const row = await c.env.DB.prepare(`INSERT INTO training_templates (id,creator_id,name,revision,days_json)
      SELECT ?,?,?,1,${snapshot} WHERE EXISTS (${guard}) AND ${allExist} RETURNING *`)
      .bind(crypto.randomUUID(), actor.id, parsed.data.name, input, ...auth(actor, clock()), input).first<Template>();
    if (!row) return c.json(failure('not_found', 'Resource or authorization changed.'), 404);
    return c.json(asTemplate(row), 201);
  });
  app.put('/api/v1/training-templates/:id', async c => {
    const parsed = planReplace.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
    const actor = c.get('actor'); const id = c.req.param('id'); const input = JSON.stringify(parsed.data.days);
    const row = await c.env.DB.prepare(`UPDATE training_templates
      SET name = ?, revision = revision + 1, days_json = ${snapshot}
      WHERE id = ? AND revision = ? AND (? = 'Admin' OR creator_id = ?)
      AND EXISTS (${guard}) AND ${allExist} RETURNING *`)
      .bind(parsed.data.name, input, id, parsed.data.expectedRevision, actor.role, actor.id, ...auth(actor, clock()), input).first<Template>();
    if (!row) {
      const current = await c.env.DB.prepare('SELECT * FROM training_templates WHERE id = ?')
        .bind(id).first<Template>();
      if (!current) return c.json(failure('not_found', 'Not found.'), 404);
      if (actor.role !== 'Admin' && current.creator_id !== actor.id) return c.json(failure('forbidden', 'Access denied.'), 403);
      if (current.revision !== parsed.data.expectedRevision) return c.json(failure('conflict', 'Revision changed.'), 409);
      return c.json(failure('not_found', 'Resource or authorization changed.'), 404);
    }
    return c.json(asTemplate(row));
  });
}
