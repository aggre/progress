import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { always, zipObj } from 'ramda';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import type { EventInput } from '@little/shared/events';
import type { LoginChallenge, Identity, ScheduleRecord, RouletteRecord } from '@little/shared/api';

const origin='http://127.0.0.1:4321';
const script=(await build({entryPoints:['apps/api/src/index.ts'],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'})).outputFiles[0].text;
type MigrationState = Readonly<{pending:string; statements:Readonly<Record<number,string>>; count:number}>;
function migrationLine(state:MigrationState,line:string):MigrationState {
 const pending=state.pending+line+'\n';
 const trigger=/^CREATE TRIGGER\b/i.test(pending.trimStart());
 const complete=trigger ? /^END;\s*$/.test(line) : /;\s*$/.test(line);
 return !line.trim()||line.trimStart().startsWith('--') ? state
  : complete ? {pending:'',statements:{...state.statements,[state.count]:pending},count:state.count+1}
  : {...state,pending};
}
// eslint-disable-next-line functional/prefer-immutable-types -- The native test context owns runtime cleanup, and fixture setup returns its environment completion Promise.
async function fixture(t:TestContext,extraBindings:Readonly<Record<string,string>>={}){
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the mutable Miniflare runtime handle for this test environment.
 const mf=new Miniflare(convertV4MiniflareOptions({name:'api',modules:true,script,compatibilityDate:'2026-10-21',compatibilityFlags:['nodejs_compat'],bindings:{FRONTEND_ORIGIN:origin,APP_BASE_URL:origin+'/',...extraBindings},d1Databases:{DB:randomUUID()}}));
 // eslint-disable-next-line functional/no-expression-statements, functional/functional-parameters, functional/prefer-immutable-types -- Register runtime disposal with the test lifecycle; its callback returns the native cleanup Promise.
 t.after(()=>mf.dispose());
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native D1 database handle used by this isolated test environment.
 const db=await mf.getD1Database('DB');
 // eslint-disable-next-line functional/no-loop-statements -- Read and apply migration files in order against this isolated D1 environment.
 for(const file of ['0001_events.sql','0002_family_auth.sql','0003_web_push.sql','0004_roulettes.sql','0005_activity_plans.sql','0006_mascot.sql','0007_elastic_day.sql','0008_allowance_wallet.sql','0009_creature_inventory.sql','0010_add_cat_species.sql']){
  const source=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
  const migration=source.split('\n').reduce(migrationLine,{pending:'',statements:{},count:0});
  // eslint-disable-next-line functional/no-loop-statements -- Await each D1 schema write before applying dependent migration statements.
  for(const statement of Object.values(migration.statements)){
   // eslint-disable-next-line functional/no-expression-statements -- Apply migration statements sequentially to the isolated D1 test database.
   await db.prepare(statement).run();
  }
  // eslint-disable-next-line functional/no-expression-statements -- Verify migration file termination after applying its schema writes to the isolated D1 test environment.
  assert.equal(migration.pending.trim(),'','migration statement was not terminated');
 }
 // eslint-disable-next-line functional/prefer-immutable-types -- Dispatch an HTTP request through Miniflare and return its native completion Promise.
 const request=(path:string,method='GET',body?:unknown,token?:string,from:string|undefined=origin)=>mf.dispatchFetch('https://api.example'+path,{method,headers:{...(from?{Origin:from}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 // eslint-disable-next-line functional/prefer-immutable-types -- Challenge setup completes the native HTTP request and JSON-body read through its Promise.
 async function challenge(name:string){
  // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response to check its status and consume its JSON body.
  const response=await request('/api/auth/challenges','POST',{username:name});
  return (assert.equal(response.status,201), await response.json() as LoginChallenge);
 }
 // eslint-disable-next-line functional/prefer-immutable-types -- The operator bootstrap writes to D1 and returns its native completion Promise.
 async function bootstrap(challenge:Readonly<LoginChallenge>,name:string,claimLegacy=0){
  const familyId=randomUUID(),userId=randomUUID();
  // eslint-disable-next-line functional/no-expression-statements -- Persist the operator approval in the isolated D1 test database so its bootstrap trigger can run.
  await db.prepare('INSERT INTO bootstrap_approvals (singleton,challenge_id,expected_username,family_id,user_id,family_name,claim_legacy) VALUES (1,?,?,?,?,?,?)').bind(challenge.id,name,familyId,userId,'Test family',claimLegacy).run();
  return {familyId,userId};
 }
 return {mf,db,request,challenge,bootstrap};
}

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('empty installation exposes no app data and has no public registration or bootstrap route',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t);
  // Previous browser bundles stay protected.
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const path of (assert.deepEqual([await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),(await f.request('/api/events')).status],[0,401]), ['/api/me','/api/schedules','/api/family']))assert.equal((await f.request(path)).status,401);

 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const path of (assert.equal((await f.request('/api/family/members','POST',{username:'new-user'})).status,401), ['/api/auth/register','/api/auth/bootstrap','/api/register','/api/bootstrap']))assert.equal((await f.request(path,'POST',{username:'new-user'})).status,404);
 const c:Readonly<LoginChallenge>=await f.challenge('unknown-user');
 return assert.deepEqual([(await f.request('/api/me','GET',undefined,c.sessionToken)).status,(await f.request(`/api/auth/challenges/${c.id}/poll`,'POST',{pollToken:c.pollToken})).status,await f.db.prepare('SELECT count(*) AS n FROM users').first('n')],[401,200,0]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('operator bootstrap atomically creates one family/user and activates only the applicant token',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),c:Readonly<LoginChallenge>=await f.challenge('first-user');
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const token of [c.pollToken,c.approvalToken,c.sessionToken])assert.equal((await f.request('/api/me','GET',undefined,token)).status,401);
 const created:Readonly<{familyId:string;userId:string}>=(await assert.rejects(f.bootstrap(c,'wrong-user')), assert.deepEqual([await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),await f.db.prepare('SELECT count(*) AS n FROM families').first('n')],[0,0]), await f.bootstrap(c,'first-user'));
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const response=await f.request('/api/me','GET',undefined,c.sessionToken);
 const identity=(assert.equal(response.status,200), await response.json() as Readonly<{user:Readonly<Identity['user']>;family:Identity['family']}>);
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const token of (assert.deepEqual([identity.user.id,identity.family.id],[created.userId,created.familyId]), [c.pollToken,c.approvalToken]))assert.equal((await f.request('/api/me','GET',undefined,token)).status,401);


 // D1 stores only token hashes, never the three capabilities returned to the browser.
 const row=(await (assert.deepEqual([await (await f.request(`/api/auth/challenges/${c.id}/poll`,'POST',{pollToken:c.pollToken})).json(),await f.db.prepare('SELECT count(*) AS n FROM sessions').first('n')],[{status:'approved'},1]), assert.rejects(f.bootstrap(await f.challenge('second-user'),'second-user'))), assert.equal(await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),1), await f.db.prepare('SELECT poll_hash,approval_hash,session_hash FROM login_challenges WHERE id=?').bind(c.id).first<Readonly<Record<string,string>>>());
 return void ([{field:'poll_hash',token:c.pollToken},{field:'approval_hash',token:c.approvalToken},{field:'session_hash',token:c.sessionToken}] as const).every(entry => (assert.equal(row?.[entry.field],createHash('sha256').update(entry.token).digest('hex')), true));
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('unknown and registered usernames have the same challenge response and secrets are not interchangeable',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),first:Readonly<LoginChallenge>=await f.challenge('registered-user');
 // eslint-disable-next-line functional/no-expression-statements -- Approve the first test user through the isolated D1 bootstrap operation.
 await f.bootstrap(first,'registered-user');
 const known:Readonly<LoginChallenge>=await f.challenge('registered-user'),unknown:Readonly<LoginChallenge>=await f.challenge('unknown-user');

 // eslint-disable-next-line functional/no-loop-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const token of (assert.deepEqual([
  Object.keys(known).sort(),
  known.pollInterval,
  Math.abs(known.expiresAt-unknown.expiresAt)<=1000,
  new Set([known.pollToken,known.approvalToken,known.sessionToken]).size,
 ],[Object.keys(unknown).sort(),unknown.pollInterval,true,3]), [known.approvalToken,known.sessionToken])){
  // eslint-disable-next-line functional/no-expression-statements -- Send the HTTP request and verify its response before the next isolated API operation.
  assert.equal((await f.request(`/api/auth/challenges/${known.id}/poll`,'POST',{pollToken:token})).status,404);
 }
 return assert.deepEqual([(await f.request(`/api/auth/challenges/${known.id}/approve`,'POST',{approvalToken:known.pollToken},first.sessionToken)).status,(await f.request(`/api/auth/challenges/${known.id}/approve`,'POST',{approvalToken:known.approvalToken})).status,(await f.request(`/api/auth/challenges/${unknown.id}/inspect`,'POST',{approvalToken:unknown.approvalToken},first.sessionToken)).status,(await f.request('/api/me','GET',undefined,known.sessionToken)).status],[404,401,404,401]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('same-family approval works across users, is idempotent, and cannot reactivate a logged-out session',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),first:Readonly<LoginChallenge>=await f.challenge('first-user');const owner:Readonly<{familyId:string;userId:string}>=await f.bootstrap(first,'first-user');
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const add=await f.request('/api/family/members','POST',{username:' Family_Member '},first.sessionToken);
 const added=(assert.equal(add.status,201), await add.json() as Readonly<{user:Readonly<Identity['user']>}>);
 const member:Readonly<LoginChallenge>=(assert.deepEqual([
  added.user.username,
  added.user.familyId,
  (await f.request('/api/family/members','POST',{username:'elsewhere',familyId:'forged-family'},first.sessionToken)).status,
 ],['family_member',owner.familyId,400]), await f.challenge('family_member'));

 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const inspected=(assert.equal((await f.request('/api/me','GET',undefined,member.sessionToken)).status,401), await f.request(`/api/auth/challenges/${member.id}/inspect`,'POST',{approvalToken:member.approvalToken},first.sessionToken));
 const inspection=(assert.equal(inspected.status,200), await inspected.json() as Readonly<{username:string;verificationCode:string}>);
 // eslint-disable-next-line functional/functional-parameters, functional/prefer-immutable-types -- Each independent concurrent approval callback needs no input and returns its native HTTP completion Promise.
 const approvals:Readonly<Record<string,number>>=(assert.deepEqual([inspection.username,inspection.verificationCode],['family_member',member.verificationCode]), await Promise.all([1,2].map(async()=>(await f.request(`/api/auth/challenges/${member.id}/approve`,'POST',{approvalToken:member.approvalToken},first.sessionToken)).status)).then(zipObj(['first','second'])));
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const pollToken of (assert.deepEqual([approvals.first,approvals.second],[200,200]), [member.pollToken,member.pollToken]))assert.deepEqual(await (await f.request(`/api/auth/challenges/${member.id}/poll`,'POST',{pollToken})).json(),{status:'approved'});

 const memberCount=(assert.deepEqual([await f.db.prepare('SELECT count(*) AS n FROM sessions WHERE challenge_id=?').bind(member.id).first('n'),(await f.request('/api/me','GET',undefined,member.sessionToken)).status],[1,200]), ((await (await f.request('/api/family','GET',undefined,member.sessionToken)).json()) as Readonly<{members:ReadonlyArray<Identity['user']>}>).members.length);

 // Even cleanup removing the expired row must not make a replay activate it again.
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await ((assert.deepEqual([
  memberCount,
  (await f.request('/api/auth/logout','POST',{},member.sessionToken)).status,
 ],[2,200]), assert.deepEqual([(await f.request('/api/me','GET',undefined,member.sessionToken)).status,(await f.request(`/api/auth/challenges/${member.id}/approve`,'POST',{approvalToken:member.approvalToken},first.sessionToken)).status],[401,409])), f.db.prepare('DELETE FROM sessions WHERE expires_at=0').run());
 return assert.deepEqual([(await f.request(`/api/auth/challenges/${member.id}/approve`,'POST',{approvalToken:member.approvalToken},first.sessionToken)).status,(await f.request('/api/me','GET',undefined,member.sessionToken)).status],[409,401]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('family members share existing and new schedules while only creators can change them',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),first:Readonly<LoginChallenge>=await f.challenge('first-user');const owner:Readonly<{familyId:string;userId:string}>=await f.bootstrap(first,'first-user');
 // eslint-disable-next-line functional/no-expression-statements -- Create the test family member through the API before checking shared schedule access.
 await f.request('/api/family/members','POST',{username:'family-member'},first.sessionToken);
 const member:Readonly<LoginChallenge>=await f.challenge('family-member');
 // eslint-disable-next-line functional/no-expression-statements -- Approve the test member through the isolated HTTP API before checking shared schedules.
 await f.request(`/api/auth/challenges/${member.id}/approve`,'POST',{approvalToken:member.approvalToken},first.sessionToken);
 const outsider:Readonly<LoginChallenge>=await f.challenge('outsider-user'),familyId=randomUUID(),userId=randomUUID();
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await f.db.batch([
  f.db.prepare('INSERT INTO families (id,name) VALUES (?,?)').bind(familyId,'Other family'),
  f.db.prepare('INSERT INTO users (id,username,family_id) VALUES (?,?,?)').bind(userId,'outsider-user',familyId),
  f.db.prepare("UPDATE login_challenges SET status='approved',approved_user_id=?,approved_at=unixepoch() WHERE id=?").bind(userId,outsider.id)
 ]);
 const attempt:Readonly<LoginChallenge>=await f.challenge('family-member');
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const action of ['inspect','approve'])assert.equal((await f.request(`/api/auth/challenges/${attempt.id}/${action}`,'POST',{approvalToken:attempt.approvalToken},outsider.sessionToken)).status,404);

 const event:Readonly<EventInput>=(assert.equal((await f.request('/api/me','GET',undefined,attempt.sessionToken)).status,401), {title:'Family event',emoji:'🌿',color:'#7ba989',startAt:'2026-10-01T00:00:00Z',targetAt:'2026-12-01T00:00:00Z',repeatUnit:'none',repeatEvery:1,timeZone:'Asia/Tokyo'});
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const created=await f.request('/api/schedules','POST',event,first.sessionToken);
 const saved=(assert.equal(created.status,201), await created.json() as Readonly<{event:Readonly<ScheduleRecord>}>);

 const shared=(assert.deepEqual([saved.event.createdBy.username,saved.event.canEdit],['first-user',true]), await (await f.request('/api/schedules','GET',undefined,member.sessionToken)).json() as Readonly<{events:ReadonlyArray<Readonly<ScheduleRecord>>}>);

 // eslint-disable-next-line functional/no-loop-statements -- Await each HTTP request and its assertion before sending the next request to the isolated API environment.
 for(const token of (assert.deepEqual([
  shared.events.length,
  shared.events[0].id,
  shared.events[0].createdBy,
  shared.events[0].canEdit,
  await (await f.request('/api/events','GET',undefined,member.sessionToken)).json(),
  await (await f.request('/api/schedules','GET',undefined,outsider.sessionToken)).json(),
  await (await f.request('/api/schedules?familyId='+owner.familyId,'GET',undefined,outsider.sessionToken)).json(),
 ],[1,saved.event.id,saved.event.createdBy,false,shared,{events:[]},{events:[]}]), [member.sessionToken,outsider.sessionToken])){
  // eslint-disable-next-line functional/no-expression-statements -- Send the HTTP request and verify its response before the next isolated API operation.
  assert.deepEqual([(await f.request('/api/schedules/'+saved.event.id,'PUT',{...event,title:'Stolen',canEdit:true},token)).status,(await f.request('/api/schedules/'+saved.event.id,'DELETE',undefined,token)).status],[404,404]);
 }

 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const updated=(assert.equal((await f.request('/api/schedules/'+saved.event.id,'PUT',{...event,color:'red'},first.sessionToken)).status,400), await f.request('/api/schedules/'+saved.event.id,'PUT',{...event,title:'Updated'},first.sessionToken));

 const owned=(assert.deepEqual([updated.status,((await updated.json()) as {event:ScheduleRecord}).event.canEdit],[200,true]), ((await (await f.request('/api/schedules','GET',undefined,first.sessionToken)).json()) as Readonly<{events:ReadonlyArray<ScheduleRecord>}>).events[0]);

 const refreshedTitle=(assert.deepEqual([owned.title,owned.canEdit],['Updated',true]), ((await (await f.request('/api/schedules','GET',undefined,member.sessionToken)).json()) as Readonly<{events:ReadonlyArray<ScheduleRecord>}>).events[0].title);
 // Member-created events are shared in the opposite direction, too.
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const memberCreated=(assert.equal(refreshedTitle,'Updated'), await f.request('/api/schedules','POST',{...event,title:'Member event'},member.sessionToken));
 const memberEvent=(assert.equal(memberCreated.status,201), ((await memberCreated.json()) as {event:Readonly<ScheduleRecord>}).event);

 const combined=(assert.deepEqual([memberEvent.canEdit,memberEvent.createdBy.username],[true,'family-member']), await (await f.request('/api/schedules','GET',undefined,first.sessionToken)).json() as Readonly<{events:ReadonlyArray<Readonly<ScheduleRecord>>}>);
 return assert.deepEqual([
  combined.events.length,
  combined.events.find((e:Readonly<ScheduleRecord>)=>e.id===memberEvent.id)?.canEdit,
  (await f.request('/api/schedules/'+memberEvent.id,'DELETE',undefined,first.sessionToken)).status,
  (await f.request('/api/schedules/'+saved.event.id,'DELETE',undefined,first.sessionToken)).status,
  (await f.request('/api/schedules/'+memberEvent.id,'DELETE',undefined,member.sessionToken)).status,
  await (await f.request('/api/schedules','GET',undefined,member.sessionToken)).json(),
 ],[2,false,404,200,200,{events:[]}]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('family schedule reads include existing events beyond the former 500-event read limit',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),first:Readonly<LoginChallenge>=await f.challenge('first-user');const owner:Readonly<{familyId:string;userId:string}>=await f.bootstrap(first,'first-user');
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const added=await f.request('/api/family/members','POST',{username:'family-member'},first.sessionToken);
 const member=((await added.json()) as {user:Readonly<Identity['user']>}).user;
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await f.db.prepare(`WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM numbers WHERE n<501)
  INSERT INTO events (id,owner_id,title,emoji,color,start_at,target_at,repeat_unit,repeat_every,time_zone,created_at,updated_at)
  SELECT 'existing-'||n, CASE WHEN n<=500 THEN ? ELSE ? END, 'Existing '||n, '🌿', '#7ba989',
   '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z', 'none', 1, 'UTC', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
  FROM numbers`).bind(owner.userId,member.id).run();
 const result=await (await f.request('/api/schedules','GET',undefined,first.sessionToken)).json() as Readonly<{events:ReadonlyArray<Readonly<ScheduleRecord>>}>;
 return assert.deepEqual([
  result.events.length,
  result.events.filter((e:Readonly<ScheduleRecord>)=>e.canEdit).length,
  result.events.find((e:Readonly<ScheduleRecord>)=>e.createdBy.id===member.id)?.canEdit,
  (await f.request('/api/schedules','POST',result.events[0],first.sessionToken)).status,
 ],[501,500,false,409]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('expired challenges and sessions cannot be approved or authenticated, and concurrent bootstrap has one winner',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t),expired:Readonly<LoginChallenge>=await f.challenge('expired-user');
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await f.db.prepare('UPDATE login_challenges SET expires_at=unixepoch()-1 WHERE id=?').bind(expired.id).run();
 const a:Readonly<LoginChallenge>=(assert.deepEqual(await (await f.request(`/api/auth/challenges/${expired.id}/poll`,'POST',{pollToken:expired.pollToken})).json(),{status:'expired'}), await assert.rejects(f.bootstrap(expired,'expired-user')), assert.equal(await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),0), await f.challenge('candidate-alpha')),b:Readonly<LoginChallenge>=await f.challenge('candidate-bravo');
 const statuses:Readonly<Record<string,'fulfilled'|'rejected'>>=await Promise.all([
  f.bootstrap(a,'candidate-alpha').then(always('fulfilled' as const),always('rejected' as const)),
  f.bootstrap(b,'candidate-bravo').then(always('fulfilled' as const),always('rejected' as const)),
 ]).then(zipObj(['first','second']));

 const winner=(assert.deepEqual([[statuses.first,statuses.second].filter(status=>status==='fulfilled').length,await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),await f.db.prepare('SELECT count(*) AS n FROM families').first('n')],[1,1,1]), statuses.first==='fulfilled'?a:b);

 const knownExpired:Readonly<LoginChallenge>=(assert.deepEqual([await f.db.prepare('SELECT count(*) AS n FROM sessions').first('n'),(await f.request('/api/me','GET',undefined,winner.sessionToken)).status],[1,200]), await f.challenge(statuses.first==='fulfilled'?'candidate-alpha':'candidate-bravo'));
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await f.db.prepare('UPDATE login_challenges SET expires_at=unixepoch()-1 WHERE id=?').bind(knownExpired.id).run();
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each expiry-protected HTTP operation before sending the next isolated API request.
 for(const action of ['inspect','approve'])assert.equal((await f.request(`/api/auth/challenges/${knownExpired.id}/${action}`,'POST',{approvalToken:knownExpired.approvalToken},winner.sessionToken)).status,404);
 // eslint-disable-next-line functional/no-expression-statements -- Complete this HTTP request and response assertion before the next isolated API operation.
 assert.equal((await f.request('/api/me','GET',undefined,knownExpired.sessionToken)).status,401);
 // eslint-disable-next-line functional/no-expression-statements -- Write test setup or expiry state to the isolated D1 database at this persistence boundary.
 await f.db.prepare('UPDATE sessions SET expires_at=unixepoch()-1').run();
 return assert.equal((await f.request('/api/me','GET',undefined,winner.sessionToken)).status,401);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('origin checks, request bounds, malformed input and login rate limits are enforced',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const f=await fixture(t);
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const foreign=await f.request('/api/auth/challenges','POST',{username:'first-user'},undefined,'https://evil.example');
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native HTTP response for status, header, or JSON-body assertions at this request boundary.
 const preflight=(assert.deepEqual([
  foreign.status,
  foreign.headers.get('Access-Control-Allow-Origin'),
  (await f.request('/api/auth/challenges','POST',{username:'first-user'})).status,
  (await f.mf.dispatchFetch('https://api.example/api/auth/challenges',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'first-user'})})).status,
 // eslint-disable-next-line functional/no-expression-statements -- Complete this HTTP request and response assertion before the next isolated API operation.
 ],[403,null,201,403]), await f.request('/api/auth/challenges','OPTIONS'));assert.deepEqual([
  preflight.status,
  preflight.headers.get('Access-Control-Allow-Origin'),
  preflight.headers.get('Access-Control-Allow-Origin')!=='*',
  (await f.request('/api/auth/challenges','POST',{username:'email@example.com'})).status,
  (await f.request('/api/auth/challenges','POST',{username:'a'.repeat(9000)})).status,
  (await f.request('/api/auth/challenges','POST',[])).status,
 ],[204,origin,true,400,413,400]);
 // eslint-disable-next-line functional/no-loop-statements, functional/no-expression-statements -- Await each rate-limit request before issuing the next request against the isolated API.
 for(const i of [0,1,2,3,4])await f.request('/api/auth/challenges','POST',{username:'rate-test-'+i});
 return assert.deepEqual([
  (await f.request('/api/auth/challenges','POST',{username:'rate-over-limit'})).status,
  await f.db.prepare('SELECT count(*) AS n FROM users').first('n'),
 ],[429,0]);
});

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register and await this integration test in the runner lifecycle, which supplies its mutable context and native completion Promise.
await test('legacy events are preserved and require an explicit operator ownership claim',async(t)=>{
 // eslint-disable-next-line functional/prefer-immutable-types -- Legacy setup receives the native test environment handles and returns its D1 completion Promise.
 const insertLegacy=async(f:Awaited<ReturnType<typeof fixture>>)=>{
  // eslint-disable-next-line functional/no-expression-statements -- Insert legacy rows directly into the isolated D1 database to exercise operator ownership claims.
  await f.db.prepare("INSERT INTO legacy_events (id,owner,title,emoji,color,start_at,target_at,repeat_unit,repeat_every,time_zone,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(randomUUID(),'legacy@example.test','Preserved legacy event','🌿','#7ba989','2026-01-01T00:00:00Z','2027-01-01T00:00:00Z','none',1,'UTC','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z').run();};
 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const unclaimed=await fixture(t);
 // eslint-disable-next-line functional/no-expression-statements -- Seed the isolated legacy database before exercising the operator ownership claim.
 await insertLegacy(unclaimed);const c:Readonly<LoginChallenge>=await unclaimed.challenge('first-user');
 // eslint-disable-next-line functional/no-expression-statements -- Apply the operator approval to this isolated test database.
 await unclaimed.bootstrap(c,'first-user',0);

 // eslint-disable-next-line functional/prefer-immutable-types -- Retain this isolated test environment’s native Miniflare, D1, and HTTP operation handles.
 const claimed=(assert.deepEqual([
  await (await unclaimed.request('/api/events','GET',undefined,c.sessionToken)).json(),
  await (await unclaimed.request('/api/schedules','GET',undefined,c.sessionToken)).json(),
  await unclaimed.db.prepare('SELECT count(*) AS n FROM legacy_events').first('n'),
 ],[{events:[]},{events:[]},1]), await fixture(t));
 // eslint-disable-next-line functional/no-expression-statements -- Seed the isolated legacy database before exercising the operator ownership claim.
 await insertLegacy(claimed);const d:Readonly<LoginChallenge>=await claimed.challenge('first-user');
 // eslint-disable-next-line functional/no-expression-statements -- Apply the operator approval to this isolated test database.
 await claimed.bootstrap(d,'first-user',1);
 const legacyTitle=((await (await claimed.request('/api/schedules','GET',undefined,d.sessionToken)).json()) as Readonly<{events:ReadonlyArray<Readonly<{title:string}>>}>).events[0].title;return assert.deepEqual([legacyTitle,await claimed.db.prepare('SELECT count(*) AS n FROM legacy_events').first('n')],['Preserved legacy event',1]);
});

/* eslint-disable functional/no-expression-statements, functional/prefer-immutable-types, functional/no-loop-statements -- Exercise HTTP requests and D1 setup sequentially at the integration-test runtime boundary. */
await test('roulettes persist for a family while only the creator can edit or delete them', async t => {
 const f = await fixture(t), owner = await f.challenge('wheel-owner');
 await f.bootstrap(owner, 'wheel-owner');
 await f.request('/api/family/members', 'POST', { username: 'wheel-member' }, owner.sessionToken);
 const member = await f.challenge('wheel-member');
 await f.request(`/api/auth/challenges/${member.id}/approve`, 'POST', { approvalToken: member.approvalToken }, owner.sessionToken);
 const outsider = await f.challenge('wheel-outsider'), familyId = randomUUID(), userId = randomUUID();
 await f.db.batch([
  f.db.prepare('INSERT INTO families (id,name) VALUES (?,?)').bind(familyId, 'Other family'),
  f.db.prepare('INSERT INTO users (id,username,family_id) VALUES (?,?,?)').bind(userId, 'wheel-outsider', familyId),
  f.db.prepare("UPDATE login_challenges SET status='approved',approved_user_id=?,approved_at=unixepoch() WHERE id=?").bind(userId, outsider.id),
 ]);
 const input = { title: ' Dinner ', options: [' Pasta ', 'カレー', 'Tacos'] };
 for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
  assert.equal((await f.request('/api/roulettes' + (['PUT', 'DELETE'].includes(method) ? '/unknown' : ''), method, method === 'POST' || method === 'PUT' ? input : undefined)).status, 401);
 }
 const created = await f.request('/api/roulettes', 'POST', input, owner.sessionToken);
 assert.equal(created.status, 201);
 const { roulette } = await created.json() as { roulette: RouletteRecord };
 assert.deepEqual([roulette.title, roulette.options, roulette.canEdit, roulette.createdBy.username], ['Dinner', ['Pasta', 'カレー', 'Tacos'], true, 'wheel-owner']);
 const list = await (await f.request('/api/roulettes', 'GET', undefined, member.sessionToken)).json() as { roulettes: readonly RouletteRecord[] };
 assert.deepEqual(list.roulettes, [{ ...roulette, canEdit: false }]);
 assert.deepEqual(await (await f.request('/api/roulettes?familyId=' + roulette.createdBy.id, 'GET', undefined, outsider.sessionToken)).json(), { roulettes: [] });
 for (const token of [member.sessionToken, outsider.sessionToken]) {
  assert.equal((await f.request('/api/roulettes/' + roulette.id, 'PUT', { title: 'Changed', options: ['a', 'b'] }, token)).status, 404);
  assert.equal((await f.request('/api/roulettes/' + roulette.id, 'DELETE', undefined, token)).status, 404);
 }
 for (const invalid of [{ ...input, ownerId: userId }, { ...input, familyId }, { ...input, options: ['only one'] }, { ...input, options: ['a', ''] }]) {
  assert.equal((await f.request('/api/roulettes', 'POST', invalid, owner.sessionToken)).status, 400);
 }
 assert.equal((await f.request('/api/roulettes/' + roulette.id, 'PUT', { ...input, options: [1, 2] }, owner.sessionToken)).status, 400);
 const updated = await f.request('/api/roulettes/' + roulette.id, 'PUT', { title: 'Weekend', options: ['Park', 'Museum'] }, owner.sessionToken);
 assert.equal(updated.status, 200);
 const shared = await (await f.request('/api/roulettes', 'GET', undefined, member.sessionToken)).json() as { roulettes: readonly RouletteRecord[] };
 assert.deepEqual([shared.roulettes[0].title, shared.roulettes[0].options, shared.roulettes[0].createdAt], ['Weekend', ['Park', 'Museum'], roulette.createdAt]);
 const memberCreated = await f.request('/api/roulettes', 'POST', { title: 'Member wheel', options: ['Yes', 'No'] }, member.sessionToken);
 assert.equal(memberCreated.status, 201);
 assert.equal((await f.request('/api/roulettes/' + roulette.id, 'DELETE', undefined, owner.sessionToken)).status, 200);
 const remaining = await (await f.request('/api/roulettes', 'GET', undefined, owner.sessionToken)).json() as { roulettes: readonly RouletteRecord[] };
 assert.equal(remaining.roulettes.length, 1);
 assert.equal(remaining.roulettes[0].createdBy.username, 'wheel-member');
 assert.equal((await f.request('/api/roulettes/' + roulette.id, 'DELETE', undefined, owner.sessionToken)).status, 404);
});
/* eslint-enable functional/no-expression-statements, functional/prefer-immutable-types, functional/no-loop-statements */

/* eslint-disable functional/no-expression-statements, functional/prefer-immutable-types, functional/no-loop-statements -- Set up family identities and exercise sequential HTTP/D1 effects in this integration test. */
await test('roulette starts create one shared activity with a stable plan, safe retries, and starter ownership', async t => {
 const f = await fixture(t), owner = await f.challenge('play-owner');
 await f.bootstrap(owner, 'play-owner');
 await f.request('/api/family/members', 'POST', { username: 'play-member' }, owner.sessionToken);
 const member = await f.challenge('play-member');
 await f.request(`/api/auth/challenges/${member.id}/approve`, 'POST', { approvalToken: member.approvalToken }, owner.sessionToken);
 const outsider = await f.challenge('play-outsider'), familyId = randomUUID(), userId = randomUUID();
 await f.db.batch([
  f.db.prepare('INSERT INTO families (id,name) VALUES (?,?)').bind(familyId, 'Other family'),
  f.db.prepare('INSERT INTO users (id,username,family_id) VALUES (?,?,?)').bind(userId, 'play-outsider', familyId),
  f.db.prepare("UPDATE login_challenges SET status='approved',approved_user_id=?,approved_at=unixepoch() WHERE id=?").bind(userId, outsider.id),
 ]);
 const input = { title: 'Playtime', options: ['Drawing', 'LEGO'], playMinutes: 30, afterTask: { title: ' Clean up ', minutes: 5 } };
 const create = await f.request('/api/roulettes', 'POST', input, owner.sessionToken);
 assert.equal(create.status, 201);
 const { roulette } = await create.json() as { roulette: RouletteRecord };
 assert.deepEqual([roulette.playMinutes, roulette.afterTask], [30, { title: 'Clean up', minutes: 5 }]);
 const path = `/api/roulettes/${roulette.id}/start`, start = { choiceIndex: 0, requestId: randomUUID(), version: roulette.updatedAt };
 assert.equal((await f.request(path, 'POST', start)).status, 401);
 assert.equal((await f.request(path, 'POST', start, outsider.sessionToken)).status, 404);
 for (const invalid of [{ ...start, choiceIndex: 2 }, { ...start, choiceIndex: -1 }, { ...start, choiceIndex: 1.5 }, { ...start, requestId: 'invalid' }, { ...start, ownerId: userId }, { ...start, startAt: '2026-01-01' }]) {
  assert.equal((await f.request(path, 'POST', invalid, member.sessionToken)).status, 400);
 }
 assert.equal((await f.request(path, 'POST', { ...start, version: 'old-version' }, member.sessionToken)).status, 409);
 const before = Date.now();
 const [first, second] = await Promise.all([f.request(path, 'POST', start, member.sessionToken), f.request(path, 'POST', start, member.sessionToken)]);
 assert.ok([first.status, second.status].includes(201));
 assert.ok([first.status, second.status].includes(200));
 const saved = await first.json() as { event: ScheduleRecord }, replay = await second.json() as { event: ScheduleRecord };
 assert.deepEqual(saved, replay);
 const event = saved.event;
 assert.equal(event.title, 'Drawing');
 assert.equal(event.createdBy.username, 'play-member');
 assert.equal(event.canEdit, true);
 assert.ok(Date.parse(event.startAt) >= before && Date.parse(event.startAt) <= Date.now());
 assert.equal(Date.parse(event.targetAt) - Date.parse(event.startAt), 35 * 60000);
 assert.deepEqual(event.activity, { playMinutes: 30, afterTask: { title: 'Clean up', minutes: 5 }, source: { rouletteId: roulette.id, choiceIndex: 0, version: roulette.updatedAt } });
 const shared = await (await f.request('/api/schedules', 'GET', undefined, owner.sessionToken)).json() as { events: readonly ScheduleRecord[] };
 assert.deepEqual(shared.events, [{ ...event, canEdit: false }]);
 assert.deepEqual(await (await f.request('/api/schedules', 'GET', undefined, outsider.sessionToken)).json(), { events: [] });
 assert.equal((await f.request(path, 'POST', { ...start, choiceIndex: 1 }, member.sessionToken)).status, 409);
 assert.equal((await f.request('/api/schedules/' + event.id, 'PUT', { ...event, title: 'Tampered', targetAt: new Date(Date.parse(event.targetAt) + 60000).toISOString() }, member.sessionToken)).status, 404);
 const edited = await f.request('/api/roulettes/' + roulette.id, 'PUT', { ...input, options: ['Reading', 'Puzzle'], playMinutes: 10, afterTask: null }, owner.sessionToken);
 assert.equal(edited.status, 200);
 assert.deepEqual(await (await f.request(path, 'POST', start, member.sessionToken)).json(), saved);
 const changed = await edited.json() as { roulette: RouletteRecord };
 assert.equal((await f.request(path, 'POST', { ...start, requestId: randomUUID() }, member.sessionToken)).status, 409);
 const solo = await f.request(path, 'POST', { ...start, requestId: randomUUID(), version: changed.roulette.updatedAt }, owner.sessionToken);
 assert.equal(solo.status, 201);
 const soloEvent = (await solo.json() as { event: ScheduleRecord }).event;
 assert.equal(Date.parse(soloEvent.targetAt) - Date.parse(soloEvent.startAt), 10 * 60000);
 assert.equal(soloEvent.activity?.afterTask, null);
 assert.equal((await f.request('/api/roulettes/' + roulette.id, 'DELETE', undefined, owner.sessionToken)).status, 200);
 assert.deepEqual(await (await f.request(path, 'POST', start, member.sessionToken)).json(), saved);
 assert.equal((await f.request('/api/schedules/' + event.id, 'DELETE', undefined, owner.sessionToken)).status, 404);
 assert.equal((await f.request('/api/schedules/' + event.id, 'DELETE', undefined, member.sessionToken)).status, 200);
});
/* eslint-enable functional/no-expression-statements, functional/prefer-immutable-types, functional/no-loop-statements */

/* eslint-disable functional/no-expression-statements, functional/prefer-immutable-types -- Exercise per-user mascot persistence, goal toggling, and schedule reward claiming against isolated Miniflare D1. */
await test('mascot state is per-user, tracks growth and daily fatigue, and claims completed schedules idempotently', async t => {
 const f = await fixture(t), parent = await f.challenge('parent-user');
 await f.bootstrap(parent, 'parent-user');
 await f.request('/api/family/members', 'POST', { username: 'kid-user' }, parent.sessionToken);
 const kid = await f.challenge('kid-user');
 await f.request(`/api/auth/challenges/${kid.id}/approve`, 'POST', { approvalToken: kid.approvalToken }, parent.sessionToken);

 assert.equal((await f.request('/api/mascot')).status, 401);
 const initialRes = await f.request('/api/mascot?tz=Asia/Tokyo', 'GET', undefined, kid.sessionToken);
 assert.equal(initialRes.status, 200);
 const initial = await initialRes.json() as { profile: { xp: number; streak: number; effortPoints: number; restPoints: number; dayKey: string; springFeel: string }; goals: readonly { id: string; title: string; xpReward: number; effortDelta: number; completedToday: boolean }[] };
 assert.equal(initial.profile.xp, 0);
 assert.equal(initial.goals.length, 4);

 const effortGoal = initial.goals.find(g => g.effortDelta > 0)!;
 const restGoal = initial.goals.find(g => g.effortDelta < 0)!;

 // Completing a goal grows XP, advances streak, and adds effort; parent's own mascot remains isolated at 0 XP.
 const afterEffort = await (await f.request(`/api/mascot/goals/${effortGoal.id}/toggle`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(afterEffort.profile.xp, effortGoal.xpReward);
 assert.equal(afterEffort.profile.effortPoints, effortGoal.effortDelta);
 assert.equal(afterEffort.profile.streak, 1);
 assert.equal(afterEffort.goals.find(g => g.id === effortGoal.id)?.completedToday, true);

 const parentInitial = await (await f.request('/api/mascot?tz=Asia/Tokyo', 'GET', undefined, parent.sessionToken)).json() as typeof initial;
 assert.equal(parentInitial.profile.xp, 0);
 assert.equal(parentInitial.profile.effortPoints, 0);

 // Undoing a goal reverts XP and effort cleanly.
 const undone = await (await f.request(`/api/mascot/goals/${effortGoal.id}/toggle`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(undone.profile.xp, 0);
 assert.equal(undone.profile.effortPoints, 0);

 // Rest goal, breather, nap, and feel preference persist cleanly.
 const afterRest = await (await f.request(`/api/mascot/goals/${restGoal.id}/toggle`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(afterRest.profile.restPoints, Math.abs(restGoal.effortDelta));
 const afterBreather = await (await f.request('/api/mascot/breather', 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(afterBreather.profile.restPoints, Math.abs(restGoal.effortDelta) + 20);
 const napped = await (await f.request('/api/mascot/nap', 'POST', { napping: true, tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as { profile: { napping: boolean } };
 assert.equal(napped.profile.napping, true);
 const felt = await (await f.request('/api/mascot/preferences', 'POST', { springFeel: 'jelly', tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(felt.profile.springFeel, 'jelly');
 assert.equal((await f.request('/api/mascot/preferences', 'POST', { springFeel: 'invalid' }, kid.sessionToken)).status, 400);

 // Custom goals can be created and deleted up to bounds.
 const createdGoalRes = await f.request('/api/mascot/goals', 'POST', { title: 'Piano', emoji: '🎹', color: '#f8daae', xpReward: 30, effortDelta: 12 }, kid.sessionToken);
 assert.equal(createdGoalRes.status, 201);
 const { goal: customGoal } = await createdGoalRes.json() as { goal: { id: string } };
 assert.equal((await f.request(`/api/mascot/goals/${customGoal.id}`, 'DELETE', undefined, parent.sessionToken)).status, 404);
 assert.equal((await f.request(`/api/mascot/goals/${customGoal.id}`, 'DELETE', undefined, kid.sessionToken)).status, 200);

 // Claiming a completed timer today grants XP & effort exactly once (idempotent).
 const now = Date.now();
 const finishedTimer = await f.request('/api/schedules', 'POST', {
  title: 'Homework', emoji: '✏️', color: '#f2f6bd',
  startAt: new Date(now - 15 * 60000).toISOString(),
  targetAt: new Date(now - 1000).toISOString(),
  repeatUnit: 'none', repeatEvery: 1, timeZone: 'Asia/Tokyo',
 }, parent.sessionToken);
 const { event: timerEvent } = await finishedTimer.json() as { event: ScheduleRecord };
 const claim1 = await (await f.request('/api/mascot/claim-event', 'POST', { eventId: timerEvent.id, tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as { awarded: boolean; xpGain: number; effortDelta: number; state: typeof initial };
 assert.equal(claim1.awarded, true);
 assert.ok(claim1.xpGain > 0 && claim1.effortDelta > 0);
 const claim2 = await (await f.request('/api/mascot/claim-event', 'POST', { eventId: timerEvent.id, tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as { awarded: boolean; state: typeof initial };
 assert.equal(claim2.awarded, false);
 assert.equal(claim2.state.profile.xp, claim1.state.profile.xp);

 // Crossing into a new local day resets daily effort/rest/nap while preserving XP and streak when active yesterday.
 const yesterdayKey = new Date(Date.parse(initial.profile.dayKey + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
 await f.db.prepare('UPDATE mascot_profiles SET day_key = ?, last_active_day = ?, effort_points = 42, rest_points = 15, napping = 1 WHERE day_key = ?')
  .bind(yesterdayKey, yesterdayKey, initial.profile.dayKey).run();
 const rolled = await (await f.request('/api/mascot?tz=Asia/Tokyo', 'GET', undefined, kid.sessionToken)).json() as { profile: { xp: number; streak: number; effortPoints: number; restPoints: number; napping: boolean; dayKey: string } };
 assert.equal(rolled.profile.dayKey, initial.profile.dayKey);
 assert.equal(rolled.profile.effortPoints, 0);
 assert.equal(rolled.profile.restPoints, 0);
 assert.equal(rolled.profile.napping, false);
 assert.equal(rolled.profile.streak, 1);
 assert.equal(rolled.profile.xp, claim1.state.profile.xp);
});

await test('elastic day schedule is shared across the family and persists settings, blocks, and live runs', async (t) => {
 const f = await fixture(t);
 const parent = await f.challenge('day-parent');
 await f.bootstrap(parent, 'day-parent');
 assert.equal((await f.request('/api/family/members', 'POST', { username: 'day-kid' }, parent.sessionToken)).status, 201);
 const kid = await f.challenge('day-kid');
 assert.equal((await f.request(`/api/auth/challenges/${kid.id}/approve`, 'POST', { approvalToken: kid.approvalToken }, parent.sessionToken)).status, 200);

 // Unauthenticated requests are rejected.
 assert.equal((await f.request('/api/day')).status, 401);

 // First read seeds starter blocks and default wake/bedtime settings.
 const initialRes = await f.request('/api/day?tz=Asia/Tokyo', 'GET', undefined, parent.sessionToken);
 assert.equal(initialRes.status, 200);
 const initial = await initialRes.json() as {
  dayKey: string;
  settings: { wakeTimeMin: number; bedtimeMin: number; timeZone: string };
  blocks: Array<{ id: string; title: string; role: string; plannedStartMin: number; plannedDurationMin: number; minDurationMin: number }>;
  runs: Array<{ blockId: string; status: string; startedAt: string | null }>;
 };
 assert.equal(initial.settings.wakeTimeMin, 420);
 assert.equal(initial.settings.bedtimeMin, 1230);
 assert.ok(initial.blocks.length >= 5);

 // Update wake/bedtime settings and verify the child sees the same shared schedule.
 const settingsRes = await f.request('/api/day/settings', 'PUT', { wakeTimeMin: 450, bedtimeMin: 1260, timeZone: 'Asia/Tokyo' }, parent.sessionToken);
 assert.equal(settingsRes.status, 200);
 const kidView = await (await f.request('/api/day?tz=Asia/Tokyo', 'GET', undefined, kid.sessionToken)).json() as typeof initial;
 assert.equal(kidView.settings.wakeTimeMin, 450);
 assert.equal(kidView.settings.bedtimeMin, 1260);
 assert.equal(kidView.blocks.length, initial.blocks.length);

 // Create a today-only video call block, start it, verify only one block runs at a time, then complete it.
 const createRes = await f.request('/api/day/blocks', 'POST', {
  title: 'Video call', emoji: '📞', color: '#f4b8b1', role: 'absorbent', kind: 'video_call',
  plannedStartMin: 1020, plannedDurationMin: 30, minDurationMin: 0, activeDay: initial.dayKey,
 }, parent.sessionToken);
 assert.equal(createRes.status, 201);
 const { block: callBlock } = await createRes.json() as { block: { id: string } };

 const startRes = await f.request(`/api/day/blocks/${callBlock.id}/start`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 assert.equal(startRes.status, 200);
 const started = await startRes.json() as typeof initial;
 const callRun = started.runs.find(r => r.blockId === callBlock.id);
 assert.equal(callRun?.status, 'running');
 assert.ok(callRun?.startedAt);

 // Starting another block automatically clears the first running status.
 const otherBlock = initial.blocks.find(b => b.role === 'flexible')!;
 const startOther = await (await f.request(`/api/day/blocks/${otherBlock.id}/start`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof initial;
 assert.equal(startOther.runs.filter(r => r.status === 'running').length, 1);
 assert.equal(startOther.runs.find(r => r.blockId === otherBlock.id)?.status, 'running');

 // Completing a block persists status = done.
 const completeRes = await f.request(`/api/day/blocks/${otherBlock.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 assert.equal(completeRes.status, 200);
 const completed = await completeRes.json() as { state: typeof initial };
 assert.equal(completed.state.runs.find(r => r.blockId === otherBlock.id)?.status, 'done');

 // Stopping/resetting and deleting a block work cleanly.
 assert.equal((await f.request(`/api/day/blocks/${otherBlock.id}/stop`, 'POST', { tz: 'Asia/Tokyo' }, parent.sessionToken)).status, 200);
 assert.equal((await f.request(`/api/day/blocks/${callBlock.id}`, 'DELETE', undefined, parent.sessionToken)).status, 200);
});

await test('allowance wallet credits block rewards and day-complete bonus idempotently and records append-only parent payouts', async (t) => {
 const f = await fixture(t);
 const parent = await f.challenge('wallet-parent');
 await f.bootstrap(parent, 'wallet-parent');
 assert.equal((await f.request('/api/family/members', 'POST', { username: 'wallet-kid' }, parent.sessionToken)).status, 201);
 const kid = await f.challenge('wallet-kid');
 assert.equal((await f.request(`/api/auth/challenges/${kid.id}/approve`, 'POST', { approvalToken: kid.approvalToken }, parent.sessionToken)).status, 200);

 // Unauthenticated requests rejected.
 assert.equal((await f.request('/api/wallet')).status, 401);

 // Initial wallet starts at 0 yen with default 50 yen day-complete bonus.
 const initialWallet = await (await f.request('/api/wallet', 'GET', undefined, kid.sessionToken)).json() as {
  balanceYen: number;
  settings: { dayCompleteBonusYen: number; goalName: string; goalEmoji: string; goalTargetYen: number };
  transactions: Array<{ id: string; kind: string; amountYen: number; label: string }>;
 };
 assert.equal(initialWallet.balanceYen, 0);
 assert.equal(initialWallet.settings.dayCompleteBonusYen, 50);

 // Update savings goal and custom day-complete bonus.
 const goalRes = await f.request('/api/wallet/goal', 'PUT', {
  goalName: 'Craft kit', goalEmoji: '🎨', goalTargetYen: 500, dayCompleteBonusYen: 40,
 }, parent.sessionToken);
 assert.equal(goalRes.status, 200);
 const withGoal = await goalRes.json() as typeof initialWallet;
 assert.equal(withGoal.settings.goalName, 'Craft kit');
 assert.equal(withGoal.settings.goalTargetYen, 500);
 assert.equal(withGoal.settings.dayCompleteBonusYen, 40);

 // Seed starter day blocks (Homework capybara, Crafts mochi, Dance squirrel, Free play bunny, plus anchors).
 const day = await (await f.request('/api/day?tz=Asia/Tokyo', 'GET', undefined, kid.sessionToken)).json() as {
  blocks: Array<{ id: string; title: string; role: string; creatureSpecies: string }>;
 };
 const nonAnchors = day.blocks.filter(b => b.role !== 'anchor');
 assert.ok(nonAnchors.length >= 4);

 // Add a second capybara activity so the child can rescue two Lv.1 capybaras and merge them into Lv.2!
 const extraRes = await f.request('/api/day/blocks?tz=Asia/Tokyo', 'POST', {
  title: 'Reading', emoji: '📖', color: '#f2f6bd', role: 'flexible', kind: 'activity',
  plannedStartMin: 990, plannedDurationMin: 20, minDurationMin: 10, creatureSpecies: 'capybara',
 }, parent.sessionToken);
 assert.equal(extraRes.status, 201);
 const extraCreated = await extraRes.json() as { block: { id: string } };

 // Completing Homework rescues one Lv.1 capybara idempotently (undo + re-complete does not duplicate).
 const homework = nonAnchors.find(b => b.creatureSpecies === 'capybara')!;
 const firstDone = await (await f.request(`/api/day/blocks/${homework.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as {
  rescued: { id: string; species: string; level: number } | null;
  bonusCreature: { id: string; species: string; level: number } | null;
  inventory: { items: Array<{ id: string; species: string; level: number }> };
  wallet: typeof initialWallet;
 };
 assert.equal(firstDone.rescued?.species, 'capybara');
 assert.equal(firstDone.rescued?.level, 1);
 assert.equal(firstDone.bonusCreature, null);
 assert.equal(firstDone.wallet.balanceYen, 0);

 // Undo and re-complete does NOT duplicate the rescued creature.
 await f.request(`/api/day/blocks/${homework.id}/stop`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 const retryDone = await (await f.request(`/api/day/blocks/${homework.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof firstDone;
 assert.equal(retryDone.rescued, null);
 assert.equal(retryDone.inventory.items.length, 1);

 // Complete the second capybara block -> now we have two Lv.1 capybaras in inventory.
 const secondCapyDone = await (await f.request(`/api/day/blocks/${extraCreated.block.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof firstDone;
 assert.equal(secondCapyDone.rescued?.species, 'capybara');
 assert.equal(secondCapyDone.inventory.items.length, 2);

 // Merge the two Lv.1 capybaras into one Lv.2 Yuzu Capy (worth ¥25 instead of ¥10 + ¥10).
 const [capy1, capy2] = secondCapyDone.inventory.items;
 const mergeRes = await f.request('/api/inventory/merge', 'POST', { firstId: capy1.id, secondId: capy2.id }, kid.sessionToken);
 assert.equal(mergeRes.status, 201);
 const mergedPayload = await mergeRes.json() as {
  merged: { id: string; species: string; level: number };
  inventory: { items: Array<{ id: string; species: string; level: number }> };
 };
 assert.equal(mergedPayload.merged.species, 'capybara');
 assert.equal(mergedPayload.merged.level, 2);
 assert.equal(mergedPayload.inventory.items.length, 1);

 // Double-merging already consumed creatures fails cleanly.
 assert.equal((await f.request('/api/inventory/merge', 'POST', { firstId: capy1.id, secondId: capy2.id }, kid.sessionToken)).status, 404);

 // Complete every remaining non-anchor block cleanly -> earns their creatures + a Lv.2 full-day bonus creature.
 // eslint-disable-next-line functional/no-loop-statements -- Complete remaining planned blocks sequentially through the API.
 for (const block of nonAnchors.filter(b => b.id !== homework.id)) {
  await f.request(`/api/day/blocks/${block.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 }
 const afterAllInv = await (await f.request('/api/inventory', 'GET', undefined, kid.sessionToken)).json() as {
  items: Array<{ id: string; species: string; level: number; sourceLabel: string }>;
  totalRescued: number;
  totalMerged: number;
 };
 assert.ok(afterAllInv.items.some(item => item.level === 2 && item.sourceLabel.includes('Bonus')));
 assert.equal(afterAllInv.totalMerged, 1);

 // Sell the merged Lv.2 capybara (+¥25) and the Lv.2 bonus creature (+¥25) -> wallet reaches ¥50.
 const sell1 = await (await f.request(`/api/inventory/${mergedPayload.merged.id}/sell`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as {
  soldYen: number;
  wallet: typeof initialWallet;
 };
 assert.equal(sell1.soldYen, 25);
 assert.equal(sell1.wallet.balanceYen, 25);

 // Selling the same creature again is rejected.
 assert.equal((await f.request(`/api/inventory/${mergedPayload.merged.id}/sell`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).status, 404);

 const bonusItem = afterAllInv.items.find(item => item.sourceLabel.includes('Bonus'))!;
 const sell2 = await (await f.request(`/api/inventory/${bonusItem.id}/sell`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken)).json() as typeof sell1;
 assert.equal(sell2.soldYen, 25);
 assert.equal(sell2.wallet.balanceYen, 50);

 // Parent cannot pay out more than the balance, and valid payouts append a payout entry and reduce balance.
 assert.equal((await f.request('/api/wallet/payout', 'POST', { amountYen: 60 }, parent.sessionToken)).status, 400);
 const payoutRes = await f.request('/api/wallet/payout', 'POST', { amountYen: 30, label: 'Sunday cash' }, parent.sessionToken);
 assert.equal(payoutRes.status, 201);
 const afterPayout = await payoutRes.json() as typeof initialWallet;
 assert.equal(afterPayout.balanceYen, 20);
 assert.equal(afterPayout.transactions[0]?.kind, 'payout');
 assert.equal(afterPayout.transactions[0]?.amountYen, 30);
 assert.equal(afterPayout.transactions[0]?.label, 'Sunday cash');
});

await test('ALLOWED_ORIGINS allows Capacitor iOS origin while blocking unknown origins and serving /api/widget/summary', async (t) => {
 const f = await fixture(t, { ALLOWED_ORIGINS: `${origin},capacitor://localhost` });
 // Unauthenticated widget request is rejected even without an Origin header (native WidgetKit request).
 assert.equal((await f.request('/api/widget/summary', 'GET', undefined, undefined, '')).status, 401);

 // Capacitor iOS origin can create a login challenge via POST and receives matching CORS header.
 const challengeRes = await f.request('/api/auth/challenges', 'POST', { username: 'ios-user' }, undefined, 'capacitor://localhost');
 assert.equal(challengeRes.status, 201);
 assert.equal(challengeRes.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost');
 const iosChallenge = await challengeRes.json() as LoginChallenge;

 // Unknown origins remain blocked on both GET and POST.
 assert.equal((await f.request('/health', 'GET', undefined, undefined, 'https://evil.example')).status, 403);
 assert.equal((await f.request('/api/auth/challenges', 'POST', { username: 'ios-user' }, undefined, 'https://evil.example')).status, 403);

 await f.bootstrap(iosChallenge, 'ios-user');

 // Update wallet goal from Capacitor iOS origin.
 const goalRes = await f.request('/api/wallet/goal', 'PUT', {
  goalName: 'Stickers', goalEmoji: '🎀', goalTargetYen: 300, dayCompleteBonusYen: 50,
 }, iosChallenge.sessionToken, 'capacitor://localhost');
 assert.equal(goalRes.status, 200);

 // Native WidgetKit GET without Origin header succeeds with Bearer token and returns day + wallet summary.
 const widgetRes = await f.request('/api/widget/summary?tz=Asia/Tokyo', 'GET', undefined, iosChallenge.sessionToken, '');
 assert.equal(widgetRes.status, 200);
 const summary = await widgetRes.json() as {
  dayKey: string;
  timeZone: string;
  familyName: string;
  day: { blocks: Array<{ id: string }>; totalCount: number; completedCount: number };
  wallet: { balanceYen: number; goalName: string; goalEmoji: string; goalTargetYen: number; remainingYen: number };
 };
 assert.equal(summary.timeZone, 'Asia/Tokyo');
 assert.equal(summary.familyName, 'Test family');
 assert.ok(summary.day.blocks.length >= 4);
 assert.equal(summary.day.completedCount, 0);
 assert.equal(summary.wallet.goalName, 'Stickers');
 assert.equal(summary.wallet.goalEmoji, '🎀');
 assert.equal(summary.wallet.goalTargetYen, 300);
 assert.equal(summary.wallet.remainingYen, 300);
});

await test('a creature eaten (ghosted) by a long overrun is not rescued into inventory', async (t) => {
 const f = await fixture(t);
 const kid = await f.challenge('overrun-kid');
 await f.bootstrap(kid, 'overrun-kid');

 const day = await (await f.request('/api/day?tz=Asia/Tokyo', 'GET', undefined, kid.sessionToken)).json() as {
  dayKey: string;
  blocks: Array<{ id: string; title: string; role: string; creatureSpecies: string }>;
 };
 const homework = day.blocks.find(b => b.title === 'Homework')!;
 const freePlay = day.blocks.find(b => b.role === 'absorbent')!;

 // Start Homework, then wind its started_at back 120 minutes in D1 so its overrun eats Free play (45m absorbent).
 const startRes = await f.request(`/api/day/blocks/${homework.id}/start`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 assert.equal(startRes.status, 200);
 const longAgo = new Date(Date.now() - 120 * 60_000).toISOString();
 await f.db.prepare('UPDATE day_block_runs SET started_at = ? WHERE day_key = ? AND block_id = ?')
  .bind(longAgo, day.dayKey, homework.id).run();

 // Attempting to complete the eaten Free play block marks eaten=true and rescues NO creature.
 const eatenRes = await f.request(`/api/day/blocks/${freePlay.id}/complete`, 'POST', { tz: 'Asia/Tokyo' }, kid.sessionToken);
 assert.equal(eatenRes.status, 200);
 const eatenBody = await eatenRes.json() as {
  eaten: boolean;
  rescued: unknown;
  inventory: { items: Array<{ id: string }> };
 };
 assert.equal(eatenBody.eaten, true);
 assert.equal(eatenBody.rescued, null);
 assert.equal(eatenBody.inventory.items.length, 0);
});
/* eslint-enable functional/no-expression-statements, functional/prefer-immutable-types */
