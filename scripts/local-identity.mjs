import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';

// Public Miniflare APIs only. The binding name is local and never a Cloudflare resource ID.
export async function openLocalIdentity(stateDir, { scriptPath, port = 0, medicalKey, qrSigningKey } = {}) {
  const options = convertV4MiniflareOptions({
    name: 'local-identity', modules: true,
    ...(scriptPath ? { scriptPath } : { script: 'export default { fetch() { return new Response(null, { status: 404 }); } }' }),
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port,
    bindings: { ...(medicalKey ? { MEDICAL_KEY_HEX: medicalKey } : {}),
      ...(qrSigningKey ? { QR_SIGNING_KEY_HEX: qrSigningKey } : {}) },
    d1Databases: { DB: 'synthetic-local-identity' },
    r2Buckets: { ENTRY_PHOTOS: 'synthetic-entry-photos' }, resourcePersistencePath: stateDir
  });
  const runtime = new Miniflare(options);
  try {
    const db = await runtime.getD1Database('DB', 'local-identity');
    return { db, ready: runtime.ready, close: () => runtime.dispose() };
  } catch (error) {
    try { await runtime.dispose(); }
    catch { throw Object.assign(new Error('Runtime disposal uncertain'), { disposalUncertain: true }); }
    throw error;
  }
}
export const localIdentityMigrations = [
  '0001_identity.sql',
  '0002_identity_sessions.sql',
  '0003_identity_recovery.sql',
  '0004_member_onboarding.sql',
  '0005_member_profile.sql',
  '0006_member_dni_correction.sql',
  '0007_email_verification.sql',
  '0008_member_recovery.sql',
  '0009_staff_email_recovery.sql',
  '0010_member_medical.sql',
  '0011_membership_catalog.sql',
  '0012_membership_sales.sql',
  '0013_membership_events.sql',
  '0014_payments_cash.sql',
  '0015_entry_attendance.sql',
  '0016_training_routines.sql',
  '0017_workout_sessions.sql',
  '0018_promotions.sql',
  '0019_staff_deactivation.sql',
  '0020_opening_hours.sql',
  '0021_own_sessions.sql',
  '0022_registration_consent_version.sql',
  '0023_entry_visits.sql'
];

export async function migrateIdentity(db) {
  for (const name of localIdentityMigrations) {
    const version = Number(name.split('_')[0]);
    // Migration 1 creates the ledger. Later migrations can contain non-repeatable DDL.
    if (version > 1 && await db.prepare('SELECT 1 FROM identity_migrations WHERE version = ?').bind(version).first()) continue;
    const sql = await readFile(new URL(`../packages/db/migrations/${name}`, import.meta.url), 'utf8');
    const statements = sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s));
    await db.batch(statements);
  }
}
