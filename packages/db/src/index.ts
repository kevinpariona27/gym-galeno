/// <reference types="@cloudflare/workers-types" />
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

// Schema definitions mirror migrations/0001_identity.sql; the migration is authoritative.
export const staff = sqliteTable('staff', {
  id: text('id').primaryKey(), name: text('name').notNull(), dni: text('dni').notNull(),
  email: text('email').notNull().unique(), role: text('role', { enum: ['Admin', 'Reception', 'Trainer'] }).notNull(),
  passwordSalt: text('password_salt'), passwordHash: text('password_hash'),
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull(),
  createdAt: integer('created_at').notNull()
});
export const identityAudit = sqliteTable('identity_audit', {
  id: text('id').primaryKey(), actorId: text('actor_id'), targetId: text('target_id').notNull(),
  action: text('action').notNull(), createdAt: integer('created_at').notNull()
});
export const identityMigrations = sqliteTable('identity_migrations', {
  version: integer('version').primaryKey(), appliedAt: integer('applied_at').notNull()
});

// Deployed Workers reject PBKDF2 above 100,000 iterations; local workerd does not.
// Stored hashes carry no iteration count, so changing this invalidates existing credentials.
export const PASSWORD_ITERATIONS = 100000;
export function validNewPassword(value: unknown): value is string {
  return typeof value === 'string' && Array.from(value).length >= 15 && Array.from(value).length <= 128;
}
const hex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
function unhex(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/.test(value)) throw new Error('Invalid encoded bytes');
  return Uint8Array.from(value.match(/../g)!, part => parseInt(part, 16));
}
async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PASSWORD_ITERATIONS }, key, 256));
}
export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  if (!validNewPassword(password)) throw new Error('Invalid new password');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: hex(await derive(password, salt)) };
}
export async function verifyPassword(password: string, salt: string, hash: string): Promise<boolean> {
  let expected: Uint8Array, saltBytes: Uint8Array<ArrayBuffer>;
  try {
    expected = unhex(hash);
    saltBytes = unhex(salt);
  } catch { return false; }
  if (expected.length !== 32) return false;
  // A derivation failure is a runtime fault, not a wrong password: let it propagate.
  const actual = await derive(password, saltBytes);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}
export interface BootstrapInput { name: string; dni: string; email: string; password: string }
export function validateBootstrap(value: unknown): BootstrapInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (Object.keys(data).sort().join(',') !== 'dni,email,name,password') return null;
  if (typeof data.name !== 'string' || !data.name.trim() || typeof data.dni !== 'string' || !/^[0-9]{8}$/.test(data.dni) || typeof data.email !== 'string' || !validNewPassword(data.password)) return null;
  const email = data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { name: data.name.trim(), dni: data.dni, email, password: data.password };
}

// The operator checks this marker before mutation to reject a stale compiled package.
export const BOOTSTRAP_RETURNS_ID = true;
/** Atomic guarded insert and audit: zero inserted rows means another admin already exists. */
export async function bootstrap(db: D1Database, input: BootstrapInput, now = Date.now()): Promise<string | null> {
  const credential = await hashPassword(input.password);
  const id = crypto.randomUUID();
  const result = await db.batch([
    db.prepare("INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at) SELECT ?,?,?,?,'Admin',?,?,1,? WHERE NOT EXISTS (SELECT 1 FROM staff WHERE role = 'Admin')").bind(id, input.name, input.dni, input.email, credential.salt, credential.hash, now),
    db.prepare("INSERT INTO identity_audit (id,actor_id,target_id,action,created_at) SELECT ?,NULL,id,'bootstrap',? FROM staff WHERE id = ?").bind(crypto.randomUUID(), now, id)
  ]);
  return result[0].meta.changes === 1 ? id : null;
}
export interface SoleAdminRecoveryInput {
  email: string;
  observedDni: string;
  originalDocumentChecked: true;
  temporaryPassword: string;
}

export function validateSoleAdminRecovery(value: unknown): SoleAdminRecoveryInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (Object.keys(data).sort().join(',') !== 'email,observedDni,originalDocumentChecked,temporaryPassword') return null;
  if (data.originalDocumentChecked !== true || typeof data.observedDni !== 'string'
    || !/^[0-9]{8}$/.test(data.observedDni) || typeof data.email !== 'string'
    || !validNewPassword(data.temporaryPassword)) return null;
  const email = data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { email, observedDni: data.observedDni, originalDocumentChecked: true, temporaryPassword: data.temporaryPassword };
}

export async function recoverSoleAdmin(db: D1Database, input: SoleAdminRecoveryInput, now = Date.now()): Promise<boolean> {
  if (input.originalDocumentChecked !== true) return false;
  const target = await db.prepare(`
    SELECT id, password_salt, password_hash FROM staff
    WHERE role = 'Admin' AND password_hash IS NOT NULL AND email = ? AND dni = ?
      AND (SELECT count(*) FROM staff WHERE role = 'Admin' AND password_hash IS NOT NULL) = 1`)
    .bind(input.email, input.observedDni).first<{ id: string; password_salt: string | null; password_hash: string | null }>();
  if (!target) return false;
  if (target.password_salt && target.password_hash
    && await verifyPassword(input.temporaryPassword, target.password_salt, target.password_hash)) return false;
  const replacement = await hashPassword(input.temporaryPassword);
  const selector = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input.email))));
  const audit = crypto.randomUUID();
  const [changed] = await db.batch([
    db.prepare(`
      UPDATE staff SET password_salt = ?, password_hash = ?, must_change_password = 1
      WHERE id = ? AND role = 'Admin' AND email = ? AND dni = ?
        AND password_salt IS ? AND password_hash IS ?
        AND (SELECT count(*) FROM staff WHERE role = 'Admin' AND password_hash IS NOT NULL) = 1`)
      .bind(replacement.salt, replacement.hash, target.id, input.email, input.observedDni,
        target.password_salt, target.password_hash),
    db.prepare(`
      INSERT INTO identity_audit (id, actor_id, target_id, action, created_at)
      SELECT ?, NULL, ?, 'operator_sole_admin_recovery', ? WHERE changes() = 1`).bind(audit, target.id, now),
    db.prepare(`
      DELETE FROM staff_sessions WHERE staff_id = ?
        AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)`).bind(target.id, audit),
    db.prepare(`
      UPDATE staff_recovery SET consumed = 1 WHERE staff_id = ? AND consumed = 0
        AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)`).bind(target.id, audit),
    db.prepare(`
      DELETE FROM identity_email_tokens WHERE account_kind = 'staff' AND account_id = ?
        AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)`).bind(target.id, audit),
    db.prepare(`
      DELETE FROM login_attempts WHERE selector_hash = ?
        AND EXISTS (SELECT 1 FROM identity_audit WHERE id = ?)`).bind(selector, audit)
  ]);
  return changed.meta.changes === 1;
}

export async function identityStatus(db: D1Database): Promise<{ migrated: boolean; staff: number; admins: number; audits: number }> {
  const exists = await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='identity_migrations'").first<{ n: number }>();
  if (!exists?.n) return { migrated: false, staff: 0, admins: 0, audits: 0 };
  const migration = await db.prepare('SELECT count(*) AS n FROM identity_migrations WHERE version = 1').first<{ n: number }>();
  if (!migration?.n) return { migrated: false, staff: 0, admins: 0, audits: 0 };
  const counts = await db.prepare("SELECT (SELECT count(*) FROM staff) AS staff, (SELECT count(*) FROM staff WHERE role='Admin') AS admins, (SELECT count(*) FROM identity_audit) AS audits").first<{ staff: number; admins: number; audits: number }>();
  if (!counts) throw new Error('Missing status');
  return { migrated: true, ...counts };
}
