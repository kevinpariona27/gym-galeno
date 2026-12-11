import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { migrateIdentity } from '../scripts/local-identity.mjs';

test('private opening hours are persisted and advise without changing entry rules', async t => {
  const bundle = await build({ stdin: { contents: `import { createStaffIdentityApp } from './apps/api/src/index.ts'; export default { fetch(r,e,c) { return createStaffIdentityApp({now: () => Number(r.headers.get('x-now'))}).fetch(r,e,c); } }`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'browser', write: false });
  const worker = new Miniflare(convertV4MiniflareOptions({name:'hours', modules:true, script:bundle.outputFiles[0].text, compatibilityDate:'2026-12-04', host:'127.0.0.1', port:0, d1Databases:{DB:'hours'}}));
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB','hours');
  await migrateIdentity(db);
  const now = Date.parse('2026-12-07T13:00:00Z');
  for (const [id, role, token] of [['admin','Admin','11'],['reception','Reception','22'],['trainer','Trainer','33']]) {
    await db.prepare("INSERT INTO staff (id,name,dni,email,role,password_salt,password_hash,created_at) VALUES (?,?, '12345678',?,?, 'salt','hash',?)").bind(id,id,`${id}@example.test`,role,now).run();
    await db.prepare('INSERT INTO staff_sessions (token_hash,staff_id,expires_at) VALUES (?,?,?)').bind(createHash('sha256').update(token.repeat(32)).digest('hex'),id,now+86400000*10).run();
  }
  const req = (path, token, options = {}, time = now) => worker.dispatchFetch(`http://127.0.0.1/api/v1${path}`, { ...options, headers: {'x-now':String(time), ...(token ? {cookie:`session=${token.repeat(32)}`} : {}), ...(options.headers || {})} });
  const put = (token, body, headers = {}) => req('/opening-hours',token,{method:'PUT',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
  const schedule = {weeklyHours:[{weekday:1,opensAt:'08:00',closesAt:'12:00'},{weekday:1,opensAt:'23:00',closesAt:'24:00'}],closedDates:['2026-12-14']};
  assert.equal((await req('/opening-hours')).status,401);
  assert.equal((await req('/opening-hours','22')).status,403);
  assert.deepEqual(await (await req('/opening-hours','11')).json(),{schedule:null});
  assert.deepEqual(await (await req('/entry/opening-hours-advisory','22')).json(),{warning:null});
  assert.equal((await put('22',schedule)).status,403);
  assert.equal((await put('11',schedule,{origin:'https://other.example'})).status,403);
  for (const bad of [{...schedule,closedDates:['2026-02-30']},{...schedule,weeklyHours:[{weekday:1,opensAt:'23:00',closesAt:'01:00'}]},{...schedule,weeklyHours:[...schedule.weeklyHours,{weekday:1,opensAt:'11:59',closesAt:'12:30'}]}]) assert.equal((await put('11',bad)).status,400);
  assert.equal((await put('11',schedule)).status,204);
  assert.deepEqual(await (await req('/opening-hours','11')).json(),{schedule});
  for (const [time, warning] of [['2026-12-07T12:59:00Z','outside_opening_hours'],['2026-12-07T13:00:00Z',null],['2026-12-07T17:00:00Z','outside_opening_hours'],['2026-12-14T13:00:00Z','closed_date']]) assert.deepEqual(await (await req('/entry/opening-hours-advisory','22',{},Date.parse(time))).json(),{warning});
  assert.equal((await req('/entry/opening-hours-advisory','33')).status,403);
  assert.deepEqual(await (await req('/opening-hours','11')).json(),{schedule});
});
