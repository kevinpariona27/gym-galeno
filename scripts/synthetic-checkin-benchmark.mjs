// Fixed synthetic local benchmark. No target, data, path, or concurrency parameters are accepted.
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !['--help', '--smoke'].includes(args[0]))) {
  console.error('Invalid arguments. Use --help or --smoke only.');
  process.exitCode = 1;
} else if (args[0] === '--help') {
  console.log('Usage: node scripts/synthetic-checkin-benchmark.mjs [--smoke|--help]\n' +
    'Default: three independent local runs of 500 members; --smoke: one run of 10.');
} else {
  try {
    const { build } = await import('esbuild');
    const { Miniflare, convertV4MiniflareOptions } = await import('miniflare');
    const { migrateIdentity } = await import('./local-identity.mjs');
    const { createHash } = await import('node:crypto');
    const { performance } = await import('node:perf_hooks');
    const { cpus, platform, arch, release } = await import('node:os');
    const assert = (condition, message) => { if (!condition) throw new Error(message); };
    const digest = value => createHash('sha256').update(value).digest('hex');
    const measuredTime = Date.parse('2027-01-18T15:00:00Z');
    const warmTime = Date.parse('2027-01-17T15:00:00Z');
    const count = args[0] === '--smoke' ? 10 : 500;
    const warmCount = count === 10 ? 5 : 20;
    const bundle = await build({ stdin: { contents: `
      import { createStaffIdentityApp } from './apps/api/src/index.ts';
      const phases = new Map([${warmTime}, ${measuredTime}].map(now => [String(now), createStaffIdentityApp({ now: () => now })]));
      export default { async fetch(request, env, ctx) {
        const app = phases.get(request.headers.get('x-benchmark-time'));
        if (!app) return new Response(null, { status: 400 });
        const started = performance.now();
        const response = await app.fetch(request, { ...env, QR_SIGNING_KEY_HEX: '${'ab'.repeat(32)}' }, ctx);
        const body = await response.arrayBuffer();
        const duration = performance.now() - started;
        const headers = new Headers(response.headers);
        headers.set('Server-Timing', 'checkin;dur=' + duration);
        return new Response(response.status === 204 ? null : body, { status: response.status, headers });
      } };
    `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
    const stats = samples => {
      const sorted = [...samples].sort((a, b) => a - b);
      const rank = p => sorted[Math.ceil(p * sorted.length) - 1];
      return { count: sorted.length, p50: rank(0.5), p95: rank(0.95), p99: rank(0.99), max: sorted.at(-1) };
    };
    async function run() {
      const runtime = new Miniflare(convertV4MiniflareOptions({
        name: 'benchmark', modules: true, script: bundle.outputFiles[0].text,
        compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
        d1Databases: { DB: 'synthetic-benchmark' }, r2Buckets: { ENTRY_PHOTOS: 'synthetic-photos' }
      }));
      try {
        const db = await runtime.getD1Database('DB', 'benchmark');
        const bucket = await runtime.getR2Bucket('ENTRY_PHOTOS', 'benchmark');
        await migrateIdentity(db);
        const staff = Array.from({ length: 5 }, (_, i) => ({
          id: `staff-${i}`, token: digest(`synthetic staff token ${i}`)
        }));
        for (const s of staff) {
          await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,created_at)
            VALUES (?,?,'12345678',?,'Reception','salt','hash',?)`)
            .bind(s.id, s.id, `${s.id}@example.test`, warmTime).run();
          await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
            .bind(digest(s.token), s.id, measuredTime + 86400000).run();
        }
        const members = Array.from({ length: count }, (_, i) => ({
          id: `member-${i}`, name: `Synthetic Member ${i}`, dni: String(i + 1).padStart(8, '0'),
          token: digest(`synthetic member token ${i}`), method: i % 2 === 0 ? 'qr' : 'dni',
          photo: `photo-${i}`, bytes: new Uint8Array([137, 80, 78, 71, i >> 8, i & 255])
        }));
        for (const m of members) {
          await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,photo,
            registration_consent_at) VALUES (?,?,?,'555','Contact','556',?,?)`)
            .bind(m.id, m.dni, m.name, m.photo, warmTime).run();
          await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
            list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,
            created_by,created_at) VALUES (?,?,'monthly','2027-01-01','2027-02-01','2027-02-01',
            7000,0,0,7000,7000,?,?)`).bind(`membership-${m.id}`, m.id, staff[0].id, warmTime).run();
          if (m.method === 'qr') {
            await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
              .bind(digest(m.token), m.id, measuredTime + 86400000).run();
            await bucket.put(m.photo, m.bytes, { httpMetadata: { contentType: 'image/png' },
              customMetadata: { memberId: m.id } });
          }
        }
        const statuses = {};
        async function request(path, token, time, body, phase, expected) {
          const response = await runtime.dispatchFetch(`http://127.0.0.1/api/v1${path}`, {
            method: 'POST', headers: { cookie: `session=${token}`, 'content-type': 'application/json',
              'x-benchmark-time': String(time) }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
          });
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (phase === 'exit') {
            assert(response.status === expected && bytes.length === 0, `exit: unexpected response ${response.status}`);
            return;
          }
          statuses[`${phase}:${response.status}`] = (statuses[`${phase}:${response.status}`] || 0) + 1;
          assert(response.status === expected, `${phase}: unexpected status ${response.status}`);
          const timing = /^checkin;dur=(\d+(?:\.\d+)?)$/.exec(response.headers.get('server-timing') ?? '');
          assert(timing, `Missing Worker timing for ${phase}`);
          return { data: phase === 'photo' ? bytes : JSON.parse(new TextDecoder().decode(bytes)), serverMs: Number(timing[1]) };
        }
        let active = 0;
        let peak = 0;
        const samples = { qr: [], dni: [] };
        const serverSamples = { qr: [], dni: [] };
        async function issueTokens(population, time) {
          const tokens = new Map();
          for (const member of population) {
            if (member.method !== 'qr') continue;
            const { data: { token } } = await request('/me/entry-qr', member.token, time, undefined, 'issue', 201);
            assert(typeof token === 'string', 'Missing QR token');
            tokens.set(member.id, token);
          }
          return tokens;
        }
        async function flow(m, s, time, measured, tokens) {
          active++;
          peak = Math.max(peak, active);
          assert(active <= 5, 'More than five concurrent desks');
          try {
            const token = tokens.get(m.id);
            if (m.method === 'qr') assert(token, 'Missing pre-issued QR token');
            const start = performance.now();
            const { data: check, serverMs: lookupMs } = await request(m.method === 'qr' ? '/entry/qr-scans' : '/entry/dni-lookups',
              s.token, time, m.method === 'qr' ? { token } : { dni: m.dni }, m.method, 200);
            assert(check.name === m.name && check.method === m.method && typeof check.checkId === 'string',
              'Check identity or method mismatch');
            let photoMs = 0;
            if (m.method === 'qr') {
              const { data: photo, serverMs } = await request(`/entry/checks/${check.checkId}/photo`, s.token, time, undefined, 'photo', 200);
              photoMs = serverMs;
              assert(photo.length === m.bytes.length && photo.every((b, i) => b === m.bytes[i]), 'Photo mismatch');
            }
            const { data: result, serverMs: confirmationMs } = await request(`/entry/checks/${check.checkId}/confirmation`, s.token, time,
              { physicalIdentityConfirmed: true }, 'confirm', 201);
            const elapsed = performance.now() - start;
            assert(result.method === m.method && result.localDate === (measured ? '2027-01-18' : '2027-01-17') &&
              typeof result.attendanceId === 'string', 'Confirmation mismatch');
            if (measured) {
              samples[m.method].push(elapsed);
              serverSamples[m.method].push(lookupMs + photoMs + confirmationMs);
            }
            return { member: m.id, staff: s.id, method: m.method, attendanceId: result.attendanceId };
          } finally { active--; }
        }
        async function lanes(population, time, measured, tokens) {
          let next = 0;
          const records = [];
          const results = await Promise.allSettled(staff.map(async s => {
            while (next < population.length) {
              const m = population[next++];
              records.push(await flow(m, s, time, measured, tokens));
              await request('/entry/exits', s.token, time, { dni: m.dni }, 'exit', 204);
            }
          }));
          const failed = results.find(r => r.status === 'rejected');
          if (failed) throw failed.reason;
          return records;
        }
        const warmMembers = members.slice(0, warmCount);
        await lanes(warmMembers, warmTime, false, await issueTokens(warmMembers, warmTime));
        const tokens = await issueTokens(members, measuredTime);
        peak = 0;
        for (const key of Object.keys(statuses)) delete statuses[key];
        const start = performance.now();
        const records = await lanes(members, measuredTime, true, tokens);
        const duration = performance.now() - start;
        const rows = (await db.prepare(`SELECT id,member_id,staff_id,method FROM attendance
          WHERE local_date = '2027-01-18'`).all()).results;
        assert(peak === 5 && records.length === count && rows.length === count, 'Concurrency or count mismatch');
        const byId = new Map(rows.map(row => [row.id, row]));
        assert(byId.size === count && new Set(rows.map(row => row.member_id)).size === count,
          'Duplicate attendance or member');
        for (const record of records) {
          const row = byId.get(record.attendanceId);
          assert(row && row.member_id === record.member && row.staff_id === record.staff && row.method === record.method,
            'Attendance identity, staff or method mismatch');
        }
        assert(samples.qr.length === count / 2 && samples.dni.length === count / 2, 'Method split mismatch');
        return { count, errors: 0, statuses, peak, warmup: warmCount, attendanceVerified: true,
          flow: stats([...samples.qr, ...samples.dni]), methods: { qr: stats(samples.qr), dni: stats(samples.dni) },
          serverFlow: stats([...serverSamples.qr, ...serverSamples.dni]),
          serverMethods: { qr: stats(serverSamples.qr), dni: stats(serverSamples.dni) },
          throughputPerSecond: count / (duration / 1000), durationMs: duration };
      } finally { await runtime.dispose(); }
    }
    const runs = [];
    for (let i = 0; i < (count === 10 ? 1 : 3); i++) runs.push(await run());
    console.log(JSON.stringify({ scope: 'Synthetic local simulator with separate Node and Worker elapsed timings',
      units: 'milliseconds; nearest-rank percentiles',
      serverTimingScope: 'Sum of local Worker elapsed time through response body completion for lookup, optional photo and confirmation; excludes browser, network, operator time, QR issuance and warm-up; no cloud performance claim',
      throughputDenominator: 'elapsed wall time for all measured desk lanes including synthetic exits; excludes QR issuance and warm-up',
      environment: { node: process.version, platform: platform(), architecture: arch(), osRelease: release(),
        cpuCount: cpus().length, miniflareCompatibilityDate: '2026-12-04', freshIndependentRuntimes: runs.length }, runs }));
  } catch (error) {
    console.error(`Synthetic benchmark failed: ${error.message}`);
    process.exitCode = 1;
  }
}
