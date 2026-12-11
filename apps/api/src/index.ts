/// <reference types="@cloudflare/workers-types" />
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { hashPassword, validNewPassword, verifyPassword } from '@gym/db';
import { registerMemberRoutes } from './member-onboarding.js';
import { registerMemberProfileRoute } from './member-profile.js';
import { registerEmailVerification, type SendLocalMail } from './email-verification.js';
import { registerMemberPassword, registerMemberRecovery } from './member-recovery.js';
import { registerMemberMedical } from './member-medical.js';
import { registerMemberships } from './memberships.js';
import { registerPromotions } from './promotions.js';
import { registerPaymentsCash } from './payments-cash.js';
import { registerEntryQr } from './entry-qr.js';
import { registerEntryPreflight } from './entry-preflight.js';
import { registerEntryConfirmation } from './entry-confirmation.js';
import { registerMemberAttendance } from './member-attendance.js';
import { registerTrainingCatalog } from './training-catalog.js';
import { registerTrainingAssignment } from './training-assignment.js';
import { registerTrainingRoutines } from './training-routines.js';
import { registerWorkoutSessions } from './workout-sessions.js';
import { registerWorkoutHistory } from './workout-history.js';
import { registerWorkoutRecords } from './workout-records.js';
import { registerStaffDashboards } from './staff-dashboards.js';
import { registerFrontDesk } from './front-desk.js';
import { notDeactivated, registerStaffDeactivation } from './staff-deactivation.js';
import { registerOwnSessions } from './own-sessions.js';
import { accountMismatch, matchesExpectedAccount } from './expected-account.js';
import { apiResponseHeaders } from './response-headers.js';

type Bindings = { DB: D1Database; MEDICAL_KEY_HEX?: string; QR_SIGNING_KEY_HEX?: string; ENTRY_PHOTOS?: R2Bucket };
type Actor = { id: string; name: string; role: string; password_salt: string; password_hash: string; must_change_password: number; sessionHash: string };
export type AppEnv = { Bindings: Bindings; Variables: { actor: Actor; emailSessionHash: string; medicalSessionHash: string } };
const loginSchema = z.strictObject({ email: z.email(), password: z.string().min(1) });
const encode = (data: Uint8Array) => Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('');
async function digest(input: string): Promise<string> {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))));
}
const failure = (code: string, message: string) => ({ code, message });
async function recordFailedAttempt(db: D1Database, key: string, now: number) {
  await db.prepare('INSERT INTO login_attempts (selector_hash, failures, locked_until) VALUES (?,1,0) ON CONFLICT(selector_hash) DO UPDATE SET failures = CASE WHEN locked_until > 0 AND locked_until <= ? THEN 1 ELSE failures + 1 END, locked_until = CASE WHEN locked_until > 0 AND locked_until <= ? THEN 0 WHEN failures + 1 >= 5 THEN ? ELSE 0 END').bind(key, now, now, now + 900000).run();
}
export function createStaffIdentityApp({ now: clock = Date.now, afterStaffLoginVerified, sendLocalMail }: {
  now?: () => number;
  afterStaffLoginVerified?: () => Promise<void>;
  sendLocalMail?: SendLocalMail;
} = {}) {
const app = new Hono<AppEnv>();
app.use('*', async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(apiResponseHeaders)) c.header(name, value);
});
app.onError((_error, c) => c.json(failure('internal_error', 'Request failed.'), 500));

// Reject ambiguous or non-canonical cookies rather than picking a duplicate.
const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header('origin');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && origin !== undefined && origin !== new URL(c.req.url).origin) {
    return c.json(failure('cross_origin', 'Cross-origin request denied.'), 403);
  }
  const cookies = (c.req.header('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith('session='));
  const token = cookies.length === 1 ? cookies[0].slice('session='.length) : '';
  if (!/^[0-9a-f]{64}$/.test(token)) return c.json(failure('unauthorized', 'Authentication required.'), 401);
  const sessionHash = await digest(token);
  const actor = await c.env.DB.prepare('SELECT staff.id, staff.name, staff.role, staff.password_salt, staff.password_hash, staff.must_change_password FROM staff_sessions JOIN staff ON staff.id = staff_sessions.staff_id WHERE staff_sessions.token_hash = ? AND staff_sessions.expires_at > ?').bind(sessionHash, clock()).first<Omit<Actor, 'sessionHash'>>();
  if (!actor || !actor.password_salt || !actor.password_hash) return c.json(failure('unauthorized', 'Authentication required.'), 401);
  c.set('actor', { ...actor, sessionHash });
  if (actor.must_change_password && c.req.path.startsWith('/api/v1/staff')) return c.json(failure('password_change_required', 'Password change required.'), 403);
  await next();
};
registerMemberPassword(app, clock);
app.use('/api/v1/me/password', authenticate);
app.use('/api/v1/staff', authenticate);
app.use('/api/v1/staff/*', authenticate);

app.patch('/api/v1/me/password', async c => {
  const actor = c.get('actor');
  if (!matchesExpectedAccount(c.req.header('X-Expected-Account'), 'staff', actor.id)) return c.json(accountMismatch, 409);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
  const parsed = z.strictObject({ currentPassword: z.string().min(1), newPassword: z.string().refine(validNewPassword) }).safeParse(body);
  if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
  if (!(await verifyPassword(parsed.data.currentPassword, actor.password_salt, actor.password_hash))) return c.json(failure('invalid_credentials', 'Invalid credentials.'), 401);
  const password = await hashPassword(parsed.data.newPassword);
  const auditId = crypto.randomUUID();
  const now = clock();
  const db = c.env.DB;
  // changes() links the audit to the successful conditional update; the random audit
  // id links session deletion to that same update, all within one D1 atomic batch.
  const results = await db.batch([
    db.prepare('UPDATE staff SET password_salt = ?, password_hash = ?, must_change_password = 0 WHERE id = ? AND password_salt = ? AND password_hash = ? AND EXISTS (SELECT 1 FROM staff_sessions WHERE token_hash = ? AND staff_id = ? AND expires_at > ?)').bind(password.salt, password.hash, actor.id, actor.password_salt, actor.password_hash, actor.sessionHash, actor.id, now),
    db.prepare("INSERT INTO identity_audit (id,actor_id,target_id,action,created_at) SELECT ?,?,?,'password_change',? WHERE changes() = 1").bind(auditId, actor.id, actor.id, now),
    db.prepare('DELETE FROM staff_sessions WHERE staff_id = ? AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)').bind(actor.id, auditId)
  ]);
  if (results[0].meta.changes !== 1) return c.json(failure('conflict', 'Credential changed; sign in again.'), 409);
  c.header('Set-Cookie', 'session=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict');
  return c.body(null, 204);
});

app.post('/api/v1/staff', async c => {
  const actor = c.get('actor');
  if (actor.role !== 'Admin') return c.json(failure('forbidden', 'Administrator access required.'), 403);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
  const schema = z.strictObject({
    name: z.string().trim().min(1),
    dni: z.string().regex(/^[0-9]{8}$/),
    email: z.string().trim().toLowerCase().pipe(z.email()),
    role: z.enum(['Admin', 'Reception', 'Trainer'])
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
  const { name, dni, email, role } = parsed.data;
  const id = crypto.randomUUID();
  const now = clock();
  const db = c.env.DB;
  // The insertion checks current role, credential and session inside the atomic
  // batch; changes() ensures a rejected insert cannot create an audit entry.
  const results = await db.batch([
    db.prepare("INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) SELECT ?,?,?,?,?,NULL,NULL,1,? WHERE EXISTS (SELECT 1 FROM staff_sessions JOIN staff AS issuer ON issuer.id = staff_sessions.staff_id WHERE staff_sessions.token_hash = ? AND staff_sessions.staff_id = ? AND staff_sessions.expires_at > ? AND issuer.role = 'Admin' AND issuer.must_change_password = 0 AND issuer.password_hash = ?) AND NOT EXISTS (SELECT 1 FROM staff WHERE email = ?)").bind(id, name, dni, email, role, now, actor.sessionHash, actor.id, now, actor.password_hash, email),
    db.prepare("INSERT INTO identity_audit (id,actor_id,target_id,action,created_at) SELECT ?,?,?,'staff_create',? WHERE changes() = 1").bind(crypto.randomUUID(), actor.id, id, now)
  ]);
  if (results[0].meta.changes !== 1) {
    const issuer = await db.prepare("SELECT staff.id FROM staff_sessions JOIN staff ON staff.id = staff_sessions.staff_id WHERE staff_sessions.token_hash = ? AND staff.id = ? AND staff_sessions.expires_at > ? AND staff.role = 'Admin' AND staff.must_change_password = 0 AND staff.password_hash = ?").bind(actor.sessionHash, actor.id, clock(), actor.password_hash).first();
    if (!issuer) return c.json(failure('conflict', 'Credential changed; sign in again.'), 409);
    return c.json(failure('duplicate_email', 'Staff email already exists.'), 409);
  }
  return c.json({ staffId: id }, 201);
});

app.post('/api/v1/staff/:staffId/assisted-recovery', async c => {
  const actor = c.get('actor');
  if (actor.role !== 'Admin') return c.json(failure('forbidden', 'Administrator access required.'), 403);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
  const parsed = z.strictObject({ originalDocumentChecked: z.literal(true), observedDni: z.string().regex(/^[0-9]{8}$/) }).safeParse(body);
  if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
  const db = c.env.DB;
  const targetId = c.req.param('staffId');
  const target = await db.prepare("SELECT id, dni, role, password_hash, EXISTS (SELECT 1 FROM staff_deactivations WHERE staff_id = staff.id) AS deactivated, (SELECT count(*) FROM staff WHERE role = 'Admin' AND password_hash IS NOT NULL) AS admins FROM staff WHERE id = ?").bind(targetId).first<{ id: string; dni: string; role: string; password_hash: string | null; deactivated: number; admins: number }>();
  if (!target || target.dni !== parsed.data.observedDni) return c.json(failure('identity_mismatch', 'Identity verification failed.'), 403);
  if (target.deactivated) return c.json(failure('staff_deactivated', 'Reactivate the account first.'), 409);
  if (target.role === 'Admin' && target.password_hash && target.admins <= 1) return c.json(failure('operator_required', 'Operator recovery required.'), 403);
  const selector = encode(crypto.getRandomValues(new Uint8Array(16)));
  const secret = encode(crypto.getRandomValues(new Uint8Array(32)));
  const now = clock();
  const expires = now + 1800000;
  const auditId = crypto.randomUUID();
  const result = await db.batch([
    db.prepare("INSERT INTO staff_recovery (selector,staff_id,secret_hash,expires_at,consumed) SELECT ?,target.id,?,?,0 FROM staff AS target WHERE target.id = ? AND target.dni = ? AND " + notDeactivated('target.id') + " AND NOT (target.role = 'Admin' AND target.password_hash IS NOT NULL AND (SELECT count(*) FROM staff WHERE role = 'Admin' AND password_hash IS NOT NULL) <= 1) AND EXISTS (SELECT 1 FROM staff_sessions JOIN staff AS issuer ON issuer.id = staff_sessions.staff_id WHERE staff_sessions.token_hash = ? AND staff_sessions.staff_id = ? AND staff_sessions.expires_at > ? AND issuer.role = 'Admin' AND issuer.must_change_password = 0 AND issuer.password_hash = ?)").bind(selector, await digest(secret), expires, targetId, parsed.data.observedDni, actor.sessionHash, actor.id, now, actor.password_hash),
    db.prepare('UPDATE staff_recovery SET consumed = 1 WHERE staff_id = ? AND selector <> ? AND EXISTS (SELECT 1 FROM staff_recovery WHERE selector = ?)').bind(targetId, selector, selector),
    db.prepare("INSERT INTO identity_audit (id,actor_id,target_id,action,created_at) SELECT ?,?,?,'staff_recovery_issue',? WHERE EXISTS (SELECT 1 FROM staff_recovery WHERE selector = ?)").bind(auditId, actor.id, targetId, now, selector)
  ]);
  if (result[0].meta.changes !== 1) return c.json(failure('conflict', 'Identity or authorization changed.'), 409);
  return c.json({ staffId: targetId, token: `${selector}.${secret}`, expiresAt: new Date(expires).toISOString() }, 200);
});

registerMemberRecovery(app, authenticate, clock, sendLocalMail);

app.post('/api/v1/recovery/completions', async c => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
  const parsed = z.strictObject({ token: z.string().regex(/^[0-9a-f]{32}\.[0-9a-f]{64}$/), newPassword: z.string().refine(validNewPassword) }).safeParse(body);
  if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
  const [selector, secret] = parsed.data.token.split('.');
  const db = c.env.DB;
  const now = clock();
  const record = await db.prepare('SELECT staff_recovery.staff_id, staff_recovery.secret_hash, staff_recovery.expires_at, staff_recovery.consumed, staff.email FROM staff_recovery JOIN staff ON staff.id = staff_recovery.staff_id WHERE staff_recovery.selector = ?').bind(selector).first<{ staff_id: string; secret_hash: string; expires_at: number; consumed: number; email: string }>();
  const accountKey = await digest(record ? record.email : `recovery:${selector}`);
  const attempts = await db.prepare('SELECT locked_until FROM login_attempts WHERE selector_hash = ?').bind(accountKey).first<{ locked_until: number }>();
  if (attempts && attempts.locked_until > now) return c.json(failure('locked', 'Try again later.'), 429);
  const actual = await digest(secret);
  const expected = record?.secret_hash ?? '0'.repeat(64);
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  if (!record || diff !== 0 || record.consumed || record.expires_at <= now) {
    await recordFailedAttempt(db, accountKey, now);
    return c.json(failure('invalid_recovery', 'Invalid recovery credential.'), 401);
  }
  const credential = await hashPassword(parsed.data.newPassword);
  const auditId = crypto.randomUUID();
  const result = await db.batch([
    db.prepare(`
      UPDATE staff SET password_salt = ?, password_hash = ?, must_change_password = 0
      WHERE id = ? AND ${notDeactivated('staff.id')} AND EXISTS (
        SELECT 1 FROM staff_recovery AS recovery
        LEFT JOIN staff_recovery_email AS mail ON mail.selector = recovery.selector
        WHERE recovery.selector = ? AND recovery.staff_id = ? AND recovery.secret_hash = ?
          AND recovery.consumed = 0 AND recovery.expires_at > ?
          AND (mail.selector IS NULL OR (
            staff.must_change_password = 0 AND mail.email = staff.email
            AND EXISTS (SELECT 1 FROM staff_email_verification AS verified
              WHERE verified.staff_id = staff.id AND verified.email = mail.email)
            AND (staff.role <> 'Admin' OR (SELECT count(*) FROM staff AS admins
              WHERE admins.role = 'Admin' AND admins.password_hash IS NOT NULL) > 1)
          ))
      ) AND NOT EXISTS (SELECT 1 FROM login_attempts WHERE selector_hash = ? AND locked_until > ?)`)
      .bind(credential.salt, credential.hash, record.staff_id, selector, record.staff_id, actual, now, accountKey, now),
    db.prepare("INSERT INTO identity_audit (id,actor_id,target_id,action,created_at) SELECT ?,NULL,?,'staff_recovery_complete',? WHERE changes() = 1").bind(auditId, record.staff_id, now),
    db.prepare('UPDATE staff_recovery SET consumed = 1 WHERE selector = ? AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)').bind(selector, auditId),
    db.prepare('DELETE FROM staff_sessions WHERE staff_id = ? AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)').bind(record.staff_id, auditId),
    db.prepare('DELETE FROM login_attempts WHERE selector_hash = ? AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)').bind(accountKey, auditId)
  ]);
  if (result[0].meta.changes !== 1) {
    const current = await db.prepare('SELECT locked_until FROM login_attempts WHERE selector_hash = ?').bind(accountKey).first<{ locked_until: number }>();
    if (current && current.locked_until > clock()) return c.json(failure('locked', 'Try again later.'), 429);
    await recordFailedAttempt(db, accountKey, clock());
    return c.json(failure('invalid_recovery', 'Invalid recovery credential.'), 401);
  }
  return c.body(null, 204);
});

app.post('/api/v1/sessions/staff', async c => {
  let data: unknown;
  try { data = await c.req.json(); } catch { return c.json(failure('invalid_request', 'Invalid request.'), 400); }
  const parsed = loginSchema.safeParse(data);
  if (!parsed.success) return c.json(failure('invalid_request', 'Invalid request.'), 400);
  const now = clock();
  const selector = await digest(parsed.data.email.trim().toLowerCase());
  const db = c.env.DB;
  const attempt = await db.prepare('SELECT locked_until FROM login_attempts WHERE selector_hash = ?').bind(selector).first<{ locked_until: number }>();
  if (attempt && attempt.locked_until > now) return c.json(failure('locked', 'Try again later.'), 429);
  const account = await db.prepare('SELECT id, password_salt, password_hash FROM staff WHERE email = ?').bind(parsed.data.email.trim().toLowerCase()).first<{ id: string; password_salt: string | null; password_hash: string | null }>();
  const valid = await verifyPassword(parsed.data.password, account?.password_salt ?? '00000000000000000000000000000000', account?.password_hash ?? '0000000000000000000000000000000000000000000000000000000000000000');
  if (!account || !account.password_hash || !valid) {
    await recordFailedAttempt(db, selector, now);
    return c.json(failure('invalid_credentials', 'Invalid credentials.'), 401);
  }
  // Trusted factory-only scheduling hook; no request input controls it.
  if (afterStaffLoginVerified) await afterStaffLoginVerified();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = encode(bytes);
  const tokenHash = await digest(token);
  const grantTime = clock();
  // Verify the exact credentials and lock state again inside the same atomic
  // batch that grants the session; a losing grant cannot clear any failures.
  const result = await db.batch([
    db.prepare(`INSERT INTO staff_sessions (token_hash,staff_id,expires_at,started_at)
      SELECT ?,id,?,? FROM staff
      WHERE id = ? AND email = ? AND password_salt = ? AND password_hash = ?
        AND NOT EXISTS (SELECT 1 FROM login_attempts WHERE selector_hash = ? AND locked_until > ?)`)
      .bind(tokenHash, grantTime + 28800000, grantTime, account.id, parsed.data.email.trim().toLowerCase(), account.password_salt, account.password_hash, selector, grantTime),
    db.prepare('DELETE FROM login_attempts WHERE selector_hash = ? AND changes() = 1').bind(selector)
  ]);
  if (result[0].meta.changes !== 1) {
    const current = await db.prepare('SELECT locked_until FROM login_attempts WHERE selector_hash = ?').bind(selector).first<{ locked_until: number }>();
    if (current && current.locked_until > clock()) return c.json(failure('locked', 'Try again later.'), 429);
    return c.json(failure('invalid_credentials', 'Invalid credentials.'), 401);
  }
  c.header('Set-Cookie', `session=${token}; Path=/api/v1; Max-Age=28800; Secure; HttpOnly; SameSite=Strict`);
  return c.body(null, 204);
});
registerMemberRoutes(app, authenticate, clock);
registerOwnSessions(app, clock, digest);
registerMemberProfileRoute(app, authenticate, clock);
registerEmailVerification(app, clock, sendLocalMail);
registerMemberMedical(app, clock);
registerMemberships(app, authenticate, clock);
registerPromotions(app, authenticate, clock);
registerPaymentsCash(app, authenticate, clock);
registerOpeningHours(app, authenticate, clock);
registerEntryQr(app, clock);
registerEntryPreflight(app, authenticate, clock);
registerEntryConfirmation(app, authenticate, clock);
registerMemberAttendance(app, authenticate, clock);
registerTrainingCatalog(app, authenticate, clock);
registerTrainingAssignment(app, authenticate, clock);
registerTrainingRoutines(app, authenticate, clock);
registerWorkoutSessions(app, authenticate, clock);
registerWorkoutHistory(app, authenticate, clock);
registerWorkoutRecords(app, authenticate, clock);
registerStaffDashboards(app, authenticate, clock);
registerFrontDesk(app, authenticate, clock);
registerStaffDeactivation(app, clock);
return app;
}

const interval = z.strictObject({ weekday: z.number().int().min(1).max(7), opensAt: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/), closesAt: z.string().regex(/^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/) });
const schema = z.strictObject({ weeklyHours: z.array(interval).max(56), closedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(366) }).refine(s => {
  if (new Set(s.closedDates).size !== s.closedDates.length) return false;
  if (s.closedDates.some(d => { const date = new Date(`${d}T00:00:00Z`); return !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== d; })) return false;
  return s.weeklyHours.every((a, i) => a.opensAt < a.closesAt && s.weeklyHours.every((b, j) => i === j || a.weekday !== b.weekday || a.closesAt <= b.opensAt || b.closesAt <= a.opensAt));
});
type Schedule = z.infer<typeof schema>;
const rejected = { error: 'rejected' } as const;
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone:'America/Lima', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
function registerOpeningHours(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  const paths = ['/api/v1/opening-hours', '/api/v1/entry/opening-hours-advisory'];
  for (const path of paths) app.use(path, authenticate);
  const authorized = (role: string, change: number, advisory = false) => !change && (role === 'Admin' || (advisory && role === 'Reception'));
  app.get(paths[0], async c => {
    const a = c.get('actor'); if (!authorized(a.role, a.must_change_password)) return c.json(rejected, 403);
    const row = await c.env.DB.prepare('SELECT schedule FROM opening_hours WHERE id = 1').first<{schedule:string}>();
    return c.json({schedule: row ? JSON.parse(row.schedule) as Schedule : null});
  });
  app.put(paths[0], async c => {
    const a = c.get('actor'); if (!authorized(a.role, a.must_change_password)) return c.json(rejected, 403);
    let body: unknown; try { body = await c.req.json(); } catch { return c.json(rejected, 400); }
    const parsed = schema.safeParse(body); if (!parsed.success) return c.json(rejected, 400);
    const result = await c.env.DB.prepare(`INSERT INTO opening_hours (id, schedule) SELECT 1, ? WHERE EXISTS (SELECT 1 FROM staff_sessions s JOIN staff a ON a.id = s.staff_id WHERE s.token_hash = ? AND a.id = ? AND s.expires_at > ? AND a.password_hash = ? AND a.must_change_password = 0 AND a.role = 'Admin') ON CONFLICT(id) DO UPDATE SET schedule = excluded.schedule`).bind(JSON.stringify(parsed.data), a.sessionHash, a.id, clock(), a.password_hash).run();
    if (!result.meta.changes) return c.json(rejected, 403);
    return c.body(null, 204);
  });
  app.get(paths[1], async c => {
    const a = c.get('actor'); if (!authorized(a.role, a.must_change_password, true)) return c.json(rejected, 403);
    const row = await c.env.DB.prepare('SELECT schedule FROM opening_hours WHERE id = 1').first<{schedule:string}>();
    if (!row) return c.json({warning:null});
    const schedule = JSON.parse(row.schedule) as Schedule;
    const parts = Object.fromEntries(formatter.formatToParts(new Date(clock())).map(p => [p.type, p.value]));
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1;
    const time = `${parts.hour}:${parts.minute}`;
    const warning = schedule.closedDates.includes(date) ? 'closed_date' : schedule.weeklyHours.some(i => i.weekday === weekday && i.opensAt <= time && time < i.closesAt) ? null : 'outside_opening_hours';
    return c.json({warning});
  });
}

const app = createStaffIdentityApp();
export default app;
