import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log('Usage: node scripts/synthetic-restore-drill.mjs [--help]\nSynthetic fixed-fixture operator drill only; accepts no state paths or real data.\nNot a production or generic backup/restore tool.');
} else if (args.length) {
  console.error('Error: arguments are not accepted; use --help.');
  process.exitCode = 1;
} else {
  try {
    await drill();
  } catch (error) {
    console.error('Synthetic drill failed:', error.message);
    process.exitCode = 1;
  }
}

async function drill() {
  const { Miniflare, convertV4MiniflareOptions } = await import('miniflare');
  const { migrateIdentity } = await import('./local-identity.mjs');
  const root = await mkdtemp(join(tmpdir(), 'gym-synthetic-restore-'));
  const runtimes = [];
  let report;
  const tables = ['staff', 'members', 'memberships', 'cash_sessions', 'membership_payments'];
  const hash = value => createHash('sha256').update(value).digest('hex');
  const requireMatch = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    async function open(name) {
      const dir = join(root, name);
      await mkdir(dir);
      const runtime = new Miniflare(convertV4MiniflareOptions({
        name, modules: true, script: 'export default { fetch() { return new Response(null, { status: 404 }); } }',
        compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
        d1Databases: { DB: `synthetic-${name}` }, r2Buckets: { PHOTOS: `synthetic-${name}` },
        resourcePersistencePath: dir
      }));
      runtimes.push(runtime);
      const db = await runtime.getD1Database('DB', name);
      const bucket = await runtime.getR2Bucket('PHOTOS', name);
      await migrateIdentity(db);
      return { db, bucket };
    }
    const source = await open('source');
    await source.db.batch([
      source.db.prepare(`INSERT INTO staff (id,name,dni,email,role,created_at)
        VALUES ('staff','Synthetic Admin','00001111','admin@example.test','Admin',1)`),
      source.db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,photo,registration_consent_at)
        VALUES ('member','00002222','Synthetic Member','5550101','Synthetic Contact','5550102','synthetic/photo',1)`),
      source.db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
        list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,
        created_by,created_at)
        VALUES ('membership','member','monthly','2026-01-01','2026-02-01','2026-01-01',7000,0,0,7000,7000,'staff',1)`),
      source.db.prepare(`INSERT INTO cash_sessions (local_date,opening_id,opened_by,opened_at,opening_float_centimos,
        expected_centimos,yape_centimos,plin_centimos) VALUES ('2026-01-01','opening','staff',1,0,7000,0,0)`),
      source.db.prepare(`INSERT INTO membership_payments (id,command_id,membership_id,session_date,method,amount_centimos,
        staff_id,recorded_at) VALUES ('payment','command','membership','2026-01-01','cash',7000,'staff',1)`)
    ]);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6xQAAAAASUVORK5CYII=', 'base64');
    await source.bucket.put('synthetic/photo', png, {
      httpMetadata: { contentType: 'image/png' }, customMetadata: { memberId: 'member' }
    });
    async function snapshot({ db, bucket }) {
      const rows = {};
      for (const table of tables) rows[table] = (await db.prepare(`SELECT * FROM ${table}`).all()).results;
      const photos = [];
      for (const member of rows.members) {
        const object = await bucket.get(member.photo);
        requireMatch(object, 'Missing photo');
        photos.push({ key: object.key, contentType: object.httpMetadata.contentType,
          customMetadata: object.customMetadata, bytes: Buffer.from(await object.arrayBuffer()).toString('base64') });
      }
      return { rows, photos };
    }
    const original = await snapshot(source);
    const payload = { version: 1, ...original };
    const archivePath = join(root, 'archive.json');
    await writeFile(archivePath, JSON.stringify({ payload, sha256: hash(JSON.stringify(payload)) }));
    const destination = await open('destination');
    for (const table of tables) {
      requireMatch((await destination.db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n === 0, 'Destination not empty');
    }
    requireMatch((await destination.bucket.list()).objects.length === 0, 'Destination bucket not empty');
    const archive = JSON.parse(await readFile(archivePath, 'utf8'));
    requireMatch(archive.payload.version === 1 && archive.sha256 === hash(JSON.stringify(archive.payload)), 'Archive integrity failed');
    const statements = [];
    for (const table of tables) {
      for (const row of archive.payload.rows[table]) {
        const columns = Object.keys(row);
        requireMatch(columns.every(column => /^[a-z_]+$/.test(column)), 'Invalid column');
        const placeholders = columns.map(() => '?').join(',');
        statements.push(destination.db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${placeholders})`)
          .bind(...columns.map(column => row[column])));
      }
    }
    await destination.db.batch(statements);
    for (const photo of archive.payload.photos) {
      await destination.bucket.put(photo.key, Buffer.from(photo.bytes, 'base64'), {
        httpMetadata: { contentType: photo.contentType }, customMetadata: photo.customMetadata
      });
    }
    const restored = await snapshot(destination);
    requireMatch(isDeepStrictEqual(restored, { rows: archive.payload.rows, photos: archive.payload.photos }), 'Archive mismatch');
    requireMatch(isDeepStrictEqual(restored, original), 'Source mismatch');
    const { staff, members, memberships, cash_sessions: cash, membership_payments: payments } = restored.rows;
    requireMatch(tables.every(table => restored.rows[table].length === 1) && restored.photos.length === 1 &&
      memberships[0].member_id === members[0].id && memberships[0].created_by === staff[0].id &&
      cash[0].opened_by === staff[0].id && payments[0].membership_id === memberships[0].id &&
      payments[0].session_date === cash[0].local_date && payments[0].staff_id === staff[0].id &&
      restored.photos[0].key === members[0].photo && restored.photos[0].customMetadata.memberId === members[0].id,
    'Fixture links mismatch');
    report = { scope: 'fixed synthetic fixture only', archiveVersion: 1,
      integrity: 'sha256 verified', match: true, counts: { staff: staff.length, members: members.length,
        memberships: memberships.length, cashSessions: cash.length, payments: payments.length, photos: restored.photos.length } };
  } finally {
    const disposal = await Promise.allSettled(runtimes.reverse().map(runtime => runtime.dispose()));
    await rm(root, { recursive: true, force: true });
    const failure = disposal.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
  console.log(JSON.stringify(report));
}
