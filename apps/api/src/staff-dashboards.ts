import type { Hono, MiddlewareHandler } from 'hono';
import type { AppEnv } from './index.js';
import { dates } from './entry-preflight.js';

const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const auth = `SELECT a.id FROM staff_sessions s JOIN staff a ON a.id = s.staff_id
  WHERE s.token_hash = ?1 AND a.id = ?2 AND s.expires_at > ?3 AND a.role = ?4
  AND a.password_salt = ?5 AND a.password_hash = ?6 AND a.must_change_password = 0 AND ?11 IS NOT NULL`;
const range = '>= ?8 AND %s < ?9';
const within = (column: string) => `${column} ${range.replace('%s', column)}`;
const count = (table: string, condition: string) =>
  `(SELECT CAST(count(*) AS TEXT) FROM ${table}\n    WHERE ${condition})`;
const sum = (table: string, column: string, condition: string) =>
  `(SELECT CAST(COALESCE(sum(${column}), 0) AS TEXT)\n    FROM ${table}\n    WHERE ${condition})`;
const guarded = (sql: string) => `CASE WHEN NOT EXISTS
  (SELECT 1 FROM cash_sessions WHERE closed_at IS NULL) THEN ${sql} ELSE NULL END`;
const financeFields = [
  ['salesCount', count('memberships', within('created_at'))],
  ['bookedGross', sum('memberships', 'total_centimos', within('created_at'))],
  ['cancelledCount', count('memberships', `${within('created_at')} AND cancelled_at IS NOT NULL`)],
  ['cancelledSubtotal', sum('memberships', 'total_centimos', `${within('created_at')} AND cancelled_at IS NOT NULL`)],
  ...['cash', 'yape', 'plin'].flatMap(method => [
    [`${method}Gross`, sum('membership_payments', 'amount_centimos',
      `method = '${method}' AND ${within('recorded_at')}`)],
    [`${method}Reversal`, sum('payment_reversals r JOIN membership_payments p ON p.id = r.payment_id',
      'p.amount_centimos', `p.method = '${method}' AND ${within('r.reversed_at')}`)]
  ])
] as [string, string][];
const safe = (value: unknown): number => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error('Invalid aggregate');
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error('Unsafe aggregate');
  return number;
};

export function registerStaffDashboards(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  for (const [path, role] of [['admin', 'Admin'], ['reception', 'Reception'], ['trainer', 'Trainer']] as const) {
    app.get(`/api/v1/dashboards/${path}`, async c => {
      const response = await authenticate(c, async () => {
        const actor = c.get('actor');
        if (actor.must_change_password) {
          c.res = c.json({ code: 'password_change_required', message: 'Password change required.' }, 403); return;
        }
        if (actor.role !== role) { c.res = c.json({ code: 'forbidden', message: 'Access denied.' }, 403); return; }
        const now = clock(), today = dates(now)[0], params = new URL(c.req.url).searchParams;
        const from = params.get('from') ?? today, to = params.get('to') ?? today;
        if ([...params.keys()].some(key => role === 'Reception' || !['from', 'to'].includes(key) ||
          params.getAll(key).length !== 1) || params.has('from') !== params.has('to') ||
          !validDate(from) || !validDate(to) || from > to || to > today ||
          Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 30 * 86400000) {
          c.res = c.json({ error: 'invalid_query' }, 400); return;
        }
        const start = Date.parse(`${from}T05:00:00Z`), end = Date.parse(`${to}T05:00:00Z`) + 86400000;
        const attendance = count('attendance', `local_date BETWEEN ?7 AND ?10${role === 'Trainer'
          ? ` AND EXISTS (SELECT 1 FROM member_trainer_assignments x
              WHERE x.member_id = attendance.member_id AND x.staff_id = auth.id)` : ''}`);
        const workouts = count('workout_sessions',
          `status = 'completed' AND ${within('completed_at')}${role === 'Trainer'
          ? ` AND EXISTS (SELECT 1 FROM member_trainer_assignments x
              WHERE x.member_id = workout_sessions.member_id AND x.staff_id = auth.id)` : ''}`);
        const fields = [`${attendance} AS attendance`];
        if (role !== 'Reception') fields.push(`${workouts} AS workouts`);
        if (role === 'Admin') {
          fields.push(`${count('entry_rejections', within('created_at'))} AS rejected`,
            `(SELECT CAST(count(DISTINCT member_id) AS TEXT) FROM memberships
              WHERE cancelled_at IS NULL AND start_date <= ?11 AND end_date_exclusive > ?11) AS active`,
            `EXISTS (SELECT 1 FROM cash_sessions WHERE closed_at IS NULL) AS cashOpen`,
            ...financeFields.map(([key, sql]) => `${guarded(sql)} AS ${key}`));
        }
        try {
          const row = await c.env.DB.prepare(`WITH auth AS (${auth}) SELECT ${fields.join(',\n')} FROM auth`)
            .bind(actor.sessionHash, actor.id, clock(), role, actor.password_salt, actor.password_hash,
              from, start, end, to, today).first<Record<string, unknown>>();
          if (!row) { c.res = c.json({ error: 'unavailable' }, 503); return; }
          const attendanceCount = safe(row.attendance);
          if (role === 'Reception') { c.res = c.json({ date: today, attendanceCount }); return; }
          const completedWorkoutCount = safe(row.workouts), selectedRange = { from, to };
          if (role === 'Trainer') {
            c.res = c.json({ range: selectedRange, attendanceCount, completedWorkoutCount }); return;
          }
          let finance: object = { status: 'unavailable' };
          if (row.cashOpen === 0) {
            const method = (name: string) => {
              const grossCentimos = safe(row[`${name}Gross`]), reversalCentimos = safe(row[`${name}Reversal`]);
              const netCentimos = grossCentimos - reversalCentimos;
              if (!Number.isSafeInteger(netCentimos)) throw new Error('Unsafe net');
              return { grossCentimos, reversalCentimos, netCentimos };
            };
            finance = { status: 'available', sales: { count: safe(row.salesCount), bookedGrossCentimos: safe(row.bookedGross),
              cancelledCount: safe(row.cancelledCount), cancelledSubtotalCentimos: safe(row.cancelledSubtotal) },
            collections: { cash: method('cash'), yape: method('yape'), plin: method('plin') } };
          } else if (row.cashOpen !== 1) throw new Error('Invalid cash state');
          c.res = c.json({ range: selectedRange, attendanceCount, rejectedCount: safe(row.rejected),
            completedWorkoutCount, activeMembersToday: safe(row.active), finance });
        } catch { c.res = c.json({ error: 'unavailable' }, 503); }
      });
      return response ?? c.res;
    });
  }
}
