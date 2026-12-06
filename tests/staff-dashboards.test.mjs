import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createHash } from 'node:crypto';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('role dashboards validate dates and expose only scoped atomic aggregates', async t => {
  const now = Date.parse('2026-12-05T15:00:00Z');
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    export default createStaffIdentityApp({ now: () => ${now} });`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name: 'local-identity', modules: true,
    script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-04', host: '127.0.0.1', port: 0,
    d1Databases: { DB: 'synthetic-dashboard' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  for (const [id, role, token, gate] of [['admin','Admin','1',0], ['reception','Reception','2',0],
    ['trainer','Trainer','3',0], ['temporary','Admin','4',1]]) {
    await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
      VALUES (?,?,?,?,?,'salt','hash',?,?)`).bind(id,id,'12345678',`${id}@example.test`,role,gate,now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
      .bind(createHash('sha256').update(token.repeat(64)).digest('hex'),id,now+86400000).run();
  }
  const get = (path, token) => worker.dispatchFetch(`https://gym.test/api/v1/dashboards/${path}`,
    { headers: token ? { cookie: `session=${token.repeat(64)}` } : {} });
  async function expect(path, token, status, body) {
    const r = await get(path, token); assert.equal(r.status, status, path);
    assert.equal(r.headers.get('cache-control'), 'no-store'); assert.deepEqual(await r.json(), body);
  }
  await expect('admin?bad=1', null, 401, {code:'unauthorized',message:'Authentication required.'});
  await expect('admin?bad=1', '2', 403, {code:'forbidden',message:'Access denied.'});
  await expect('admin', '4', 403, {code:'password_change_required',message:'Password change required.'});
  for (const query of ['?from=2026-12-05', '?from=2026-12-05&to=2026-12-06',
    '?from=2026-11-04&to=2026-12-05', '?from=2026-02-30&to=2026-12-05', '?from=x&from=x&to=x', '?x=1'])
    await expect(`admin${query}`, '1', 400, {error:'invalid_query'});
  await expect('reception?from=2026-12-05', '2', 400, {error:'invalid_query'});
  await expect('reception', '2', 200, {date:'2026-12-05',attendanceCount:0});
  await expect('trainer?from=2026-11-05&to=2026-12-05', '3', 200,
    {range:{from:'2026-11-05',to:'2026-12-05'},attendanceCount:0,completedWorkoutCount:0});
  const empty = {grossCentimos:0,reversalCentimos:0,netCentimos:0};
  const expected = {range:{from:'2026-12-05',to:'2026-12-05'},attendanceCount:0,rejectedCount:0,
    completedWorkoutCount:0,activeMembersToday:0,finance:{status:'available',sales:{count:0,bookedGrossCentimos:0,
      cancelledCount:0,cancelledSubtotalCentimos:0},collections:{cash:empty,yape:empty,plin:empty}}};
  await expect('admin','1',200,expected);
  await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
    VALUES ('member','12345678','member','1','contact','1',?)`).bind(now).run();
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('sale','member','monthly','2020-01-01','2099-01-01','2020-01-01',7000,0,0,7000,0,'admin',?)`).bind(now).run();
  await db.prepare("INSERT INTO member_trainer_assignments (member_id,staff_id) VALUES ('member','trainer')").run();
  await db.prepare("INSERT INTO entry_checks (id,member_id,staff_id,method,expires_at) VALUES ('check','member','admin','dni',?)").bind(now).run();
  await db.prepare(`INSERT INTO attendance (id,member_id,staff_id,check_id,method,local_date,created_at)
    VALUES ('a','member','admin','check','dni','2026-12-05',?)`).bind(now).run();
  await db.prepare("INSERT INTO member_training_routines (id,member_id,name,days_json) VALUES ('routine','member','r','[]')").run();
  await db.prepare(`INSERT INTO workout_sessions (id,member_id,membership_id,routine_id,day,exercises_json,
    started_at,local_date,status,completed_at) VALUES ('w','member','sale','routine',1,'[]',?,'2020-01-01','completed',?)`)
    .bind(now,now).run();
  await expect('trainer','3',200,{range:{from:'2026-12-05',to:'2026-12-05'},attendanceCount:1,completedWorkoutCount:1});
  await db.prepare("DELETE FROM member_trainer_assignments WHERE member_id = 'member'").run();
  await expect('trainer','3',200,{range:{from:'2026-12-05',to:'2026-12-05'},attendanceCount:0,completedWorkoutCount:0});
  await db.prepare(`INSERT INTO cash_sessions (local_date,opening_id,opened_by,opened_at,opening_float_centimos,
    expected_centimos,yape_centimos,plin_centimos,closed_by,closed_at,difference_centimos)
    VALUES ('2026-12-04','closed','admin',?,0,0,0,0,'admin',?,0)`).bind(now,now).run();
  await db.prepare(`INSERT INTO membership_payments (id,command_id,membership_id,session_date,method,amount_centimos,
    reference,staff_id,recorded_at) VALUES ('payment','p','sale','2026-12-04','yape',3000,'ref','admin',?)`)
    .bind(now-86400000).run();
  await db.prepare(`INSERT INTO payment_reversals (payment_id,command_id,staff_id,reversed_at,reason)
    VALUES ('payment','rev','admin',?,'test')`).bind(now).run();
  const withData = {...expected,attendanceCount:1,completedWorkoutCount:1,activeMembersToday:1,
    finance:{...expected.finance,sales:{count:1,bookedGrossCentimos:7000,cancelledCount:0,cancelledSubtotalCentimos:0},
      collections:{cash:empty,yape:{grossCentimos:0,reversalCentimos:3000,netCentimos:-3000},plin:empty}}};
  await expect('admin','1',200,withData);
  await db.prepare("UPDATE memberships SET cancelled_at = ?, cancelled_by = 'admin', cancellation_reason = 'test' WHERE id = 'sale'").bind(now).run();
  const cancelled = {...withData,activeMembersToday:0,finance:{...withData.finance,
    sales:{count:1,bookedGrossCentimos:7000,cancelledCount:1,cancelledSubtotalCentimos:7000}}};
  await expect('admin','1',200,cancelled);
  await db.prepare(`INSERT INTO cash_sessions (local_date,opening_id,opened_by,opened_at,opening_float_centimos,
    expected_centimos,yape_centimos,plin_centimos,counted_centimos,counted_by,counted_at)
    VALUES ('2026-12-05','open','admin',?,10,10,0,0,100,'admin',?)`).bind(now,now).run();
  await expect('admin','1',200,{...cancelled,finance:{status:'unavailable'}});
  await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
    list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
    VALUES ('large','member','monthly','2020-01-01','2099-01-01','2020-01-01',9007199254740991,0,0,
      9007199254740991,0,'admin',?)`).bind(now).run();
  await expect('admin','1',200,{...cancelled,activeMembersToday:1,finance:{status:'unavailable'}});
  await db.prepare(`UPDATE cash_sessions SET closed_by='admin',closed_at=?,difference_centimos=0
    WHERE local_date='2026-12-05'`).bind(now).run();
  await expect('admin','1',503,{error:'unavailable'});
});

test('member denial and Lima sale, renewal and reversal cohorts', async t => {
  const now = Date.parse('2026-12-05T15:00:00Z');
  const midnight = Date.parse('2026-12-05T05:00:00Z');
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts';
    export default createStaffIdentityApp({ now: () => ${now} });`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({ name:'local-identity', modules:true,
    script:bundle.outputFiles[0].text, compatibilityDate:'2026-12-04', host:'127.0.0.1', port:0,
    d1Databases:{ DB:'synthetic-dashboard-boundaries' } }));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB', 'local-identity');
  await migrateIdentity(db);
  await db.prepare(`INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,must_change_password,created_at)
    VALUES ('admin','admin','12345678','admin@example.test','Admin','salt','hash',0,?)`).bind(now).run();
  const tokenHash = token => createHash('sha256').update(token.repeat(64)).digest('hex');
  await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)')
    .bind(tokenHash('1'),'admin',now+86400000).run();
  await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
    VALUES ('member','87654321','member','1','contact','1',?)`).bind(now).run();
  await db.prepare(`INSERT INTO members (id,dni,name,phone,emergency_name,emergency_phone,registration_consent_at)
    VALUES ('other','11223344','other','1','contact','1',?)`).bind(now).run();
  await db.prepare('INSERT INTO member_sessions (token_hash,member_id,expires_at) VALUES (?,?,?)')
    .bind(tokenHash('a'),'member',now+86400000).run();
  const request = (path, token) => worker.dispatchFetch(`https://gym.test/api/v1/${path}`,
    { headers:{ cookie:`session=${token.repeat(64)}` } });
  // Prove this is an accepted member session, not just an unknown staff credential.
  assert.equal((await request('me/balance','a')).status, 200);
  for (const role of ['admin','reception','trainer']) {
    const response = await request(`dashboards/${role}`,'a');
    assert.equal(response.status, 401, role);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {code:'unauthorized',message:'Authentication required.'});
  }
  // U3 stores renewals as ordinary membership rows, with no distinct renewal marker.
  for (const [id,member,start,end,amount,created] of [
    ['original','member','2026-11-03','2026-12-04',4000,midnight-86400001],
    ['renewal','member','2026-12-04','2027-01-04',7000,midnight-1],
    ['boundary','other','2026-12-05','2027-01-05',5000,midnight]
  ]) {
    await db.prepare(`INSERT INTO memberships (id,member_id,plan,start_date,end_date_exclusive,payment_deadline,
      list_price_centimos,fixed_discount_percent,applied_discount_percent,total_centimos,paid_centimos,created_by,created_at)
      VALUES (?,?,'monthly',?,?,?, ?,0,0,?,0,'admin',?)`)
      .bind(id,member,start,end,start,amount,amount,created).run();
  }
  await db.prepare(`INSERT INTO cash_sessions (local_date,opening_id,opened_by,opened_at,opening_float_centimos,
    expected_centimos,yape_centimos,plin_centimos,closed_by,closed_at,difference_centimos)
    VALUES ('2026-12-04','closed','admin',?,0,0,0,0,'admin',?,0)`).bind(midnight-1,now).run();
  for (const [id,membership,amount,recorded] of [
    ['p1','renewal',1000,midnight-1], ['p2','renewal',2000,midnight-1],
    ['p3','boundary',3000,midnight], ['p4','boundary',4000,midnight]
  ]) {
    await db.prepare(`INSERT INTO membership_payments (id,command_id,membership_id,session_date,method,amount_centimos,
      reference,staff_id,recorded_at) VALUES (?,?,?,'2026-12-04','yape',?,?,'admin',?)`)
      .bind(id,`command-${id}`,membership,amount,`ref-${id}`,recorded).run();
  }
  for (const [id,reversed] of [['p1',midnight-1],['p2',midnight],['p3',midnight]]) {
    await db.prepare(`INSERT INTO payment_reversals (payment_id,command_id,staff_id,reversed_at,reason)
      VALUES (?,?,'admin',?,'test')`).bind(id,`reverse-${id}`,reversed).run();
  }
  const empty = {grossCentimos:0,reversalCentimos:0,netCentimos:0};
  async function expectDay(date, sales, yape, activeMembersToday = 2) {
    const response = await request(`dashboards/admin?from=${date}&to=${date}`,'1');
    assert.equal(response.status, 200, date);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), {range:{from:date,to:date},attendanceCount:0,rejectedCount:0,
      completedWorkoutCount:0,activeMembersToday,finance:{status:'available',sales,
        collections:{cash:empty,yape,plin:empty}}});
  }
  const renewal = {count:1,bookedGrossCentimos:7000,cancelledCount:0,cancelledSubtotalCentimos:0};
  const boundary = {count:1,bookedGrossCentimos:5000,cancelledCount:0,cancelledSubtotalCentimos:0};
  const previousYape = {grossCentimos:3000,reversalCentimos:1000,netCentimos:2000};
  const todayYape = {grossCentimos:7000,reversalCentimos:5000,netCentimos:2000};
  await expectDay('2026-12-04',renewal,previousYape);
  await expectDay('2026-12-05',boundary,todayYape);
  // A later cancellation changes the original sale cohort, not the cancellation date's cohort.
  await db.prepare(`UPDATE memberships SET cancelled_at=?,cancelled_by='admin',cancellation_reason='test'
    WHERE id='renewal'`).bind(now).run();
  await expectDay('2026-12-04',{...renewal,cancelledCount:1,cancelledSubtotalCentimos:7000},previousYape,1);
  await expectDay('2026-12-05',boundary,todayYape,1);
});
