import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';

// Public Miniflare APIs only. The binding name is local and never a Cloudflare resource ID.
export async function openLocalIdentity(stateDir, { scriptPath, port = 0, medicalKey } = {}) {
  const options = convertV4MiniflareOptions({
    name: 'local-identity', modules: true,
    ...(scriptPath ? { scriptPath } : { script: 'export default { fetch() { return new Response(null, { status: 404 }); } }' }),
    compatibilityDate: '2026-12-04', host: '127.0.0.1', port,
    ...(medicalKey ? { bindings: { MEDICAL_KEY_HEX: medicalKey } } : {}),
    d1Databases: { DB: 'synthetic-local-identity' }, resourcePersistencePath: stateDir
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
  '0014_payments_cash.sql'
];

export async function migrateIdentity(db) {
  for (const name of localIdentityMigrations) {
    const sql = await readFile(new URL(`../packages/db/migrations/${name}`, import.meta.url), 'utf8');
    const statements = sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s));
    await db.batch(statements);
  }
}
