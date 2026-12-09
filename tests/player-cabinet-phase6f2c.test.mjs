import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createImageAdmission} from '../lib/player-image-admission.mjs';
import {imageWriteSwitches,createPlayerImageAdapters} from '../lib/player-image-adapters.mjs';
import {storedImageOperation} from '../lib/player-image-operation.mjs';
import {RECOVERY_ATTESTATION,imageRecoverySwitches,parseImageRecoveryCommand,listPendingPlayerImages,recoverPlayerImage} from '../lib/player-image-recovery.mjs';
const id='11111111-1111-4111-8111-111111111111',uid='22222222-2222-4222-8222-222222222222',adminId='33333333-3333-4333-8333-333333333333';
const actor={kind:'admin',userId:adminId,discordId:'123456789012345678'};
const row={id,player_id:'andrew-sm',slot:'emblem',action:'replace',actor_kind:'player',actor_user_id:uid,actor_discord_id:'999999999999999999',bucket:'player-emblems',old_path:'andrew-sm/old.webp',new_path:`andrew-sm/${id}.webp`,state:'pending',resolved_at:null};
const terminal=(state='aborted')=>({...row,state,resolved_at:'2026-12-08T00:00:00Z'});
const preview={mode:'preview',operationId:id};
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function fixture(){const calls=[];let current=row;const deps={readOperation:async op=>{calls.push(['read',op]);return current;},listPending:async p=>{calls.push(['list',p]);return {rows:[current],count:1};},resolve:async(op,resolution)=>{calls.push(['resolve',op,resolution]);current=terminal();return current;},candidates:async()=>{calls.push(['candidates']);return [{bucket:row.bucket,image_path:row.new_path}];},remove:async(...a)=>calls.push(['remove',...a]),ack:async(...a)=>{calls.push(['ack',...a]);return true;}};return {calls,deps,set:r=>{current=r;}};}
async function abortCommand(f,a=actor){const p=await recoverPlayerImage(preview,a,f.deps);return {mode:'abort',operationId:id,previewHash:p.previewHash,attestation:RECOVERY_ATTESTATION};}
test('6F2C bounded admission is per actor and per instance, no queue, release is idempotent',()=>{
  const acquire=createImageAdmission();assert.equal(acquire('bad'),null);const a=acquire(uid),b=acquire(adminId);assert.equal(typeof a,'function');assert.equal(typeof b,'function');assert.equal(acquire(uid),null);assert.equal(acquire(id),null);a();const c=acquire(uid);assert.equal(typeof c,'function');a();assert.equal(acquire(uid),null);b();c();for(let i=0;i<100;i++){const d=acquire(uid);assert.equal(typeof d,'function');d();}assert.throws(()=>createImageAdmission(0));assert.throws(()=>createImageAdmission(Infinity));
});
test('6F2C maintenance is mutually exclusive with writes, exact flags and source fences',()=>{
  const env={IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'};assert.equal(imageWriteSwitches(env,true),true);assert.equal(imageWriteSwitches({...env,IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'false'},true),true);assert.equal(imageRecoverySwitches(env,true),false);
  for(const value of ['true','TRUE','1',''])assert.equal(imageWriteSwitches({...env,IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:value},true),false);
  const maint={...env,IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'false',IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'};assert.equal(imageRecoverySwitches(maint,true),true);assert.equal(imageRecoverySwitches(maint,false),false);assert.equal(imageWriteSwitches(maint,true),false);for(const key of Object.keys(maint))assert.equal(imageRecoverySwitches({...maint,[key]:undefined},true),false);
});
test('6F2C recovery commands do not accept client actor, arbitrary paths, password in projection or accidental abort',()=>{
  assert.deepEqual(parseImageRecoveryCommand({mode:'preview',password:'x',operationId:id}),preview);assert.deepEqual(parseImageRecoveryCommand({mode:'list',password:'x',playerId:'andrew-sm'}),{mode:'list',playerId:'andrew-sm'});
  const cmd={mode:'abort',password:'x',operationId:id,previewHash:'a'.repeat(64),attestation:RECOVERY_ATTESTATION};assert.equal(parseImageRecoveryCommand(cmd).password,undefined);for(const bad of [{...cmd,attestation:true},{...cmd,actor},{...cmd,path:'x'},{...cmd,operationId:'../x'},{...cmd,password:''},{...cmd,previewHash:'a'.repeat(63)}])assert.equal(parseImageRecoveryCommand(bad),null);
});
test('6F2C validates stored original actor and exact immutable paths before projecting recovery',()=>{
  assert.equal(storedImageOperation(row).actor.kind,'player');for(const bad of [{...row,new_path:'andrew-sm/other.webp'},{...row,old_path:'foreign/a.webp'},{...row,actor_user_id:'bad'},{...row,actor_discord_id:'bad'},{...row,bucket:'news-images'},{...row,state:'committed'},{...row,id:id+'\n'}])assert.equal(storedImageOperation(bad),null);
});
test('6F2C pending inventory exact count, distinct slots, owner target, no original actor exposure',async()=>{
  const f=fixture();const r=await listPendingPlayerImages('andrew-sm',f.deps);assert.equal(r.status,'ok');assert.equal(r.operations.length,1);assert.equal(r.operations[0].actor,undefined);assert.deepEqual(f.calls,[['list','andrew-sm']]);
  for(const result of [{rows:[],count:1},{rows:[row,row],count:2},{rows:[{...row,player_id:'foreign'}],count:1},{rows:[terminal()],count:1},{rows:Array(4).fill(row),count:4}])assert.equal((await listPendingPlayerImages('andrew-sm',{listPending:async()=>result})).status,'unavailable');assert.deepEqual(await listPendingPlayerImages('andrew-sm',{listPending:async()=>({rows:[],count:0})}),{status:'ok',operations:[]});
});
test('6F2C preview only reads; terminal or missing row never authorizes a new upload',async()=>{
  const f=fixture(),r=await recoverPlayerImage(preview,actor,f.deps);assert.equal(r.status,'pending');assert.equal(r.previewHash.length,64);assert.equal(r.operation.actor,undefined);assert.deepEqual(f.calls,[['read',id]]);f.set(terminal('committed'));const t=await recoverPlayerImage(preview,actor,f.deps);assert.equal(t.status,'committed');assert.equal(t.previewHash,undefined);f.set(null);assert.equal((await recoverPlayerImage(preview,actor,f.deps)).status,'not_found');
});
test('6F2C abort requires admin, explicit attestation and actor-bound current preview',async()=>{
  const f=fixture(),cmd=await abortCommand(f);f.calls.length=0;assert.equal((await recoverPlayerImage(cmd,{...actor,kind:'player'},f.deps)).status,'invalid');assert.equal((await recoverPlayerImage({...cmd,attestation:false},actor,f.deps)).status,'invalid');assert.deepEqual(f.calls,[]);assert.equal((await recoverPlayerImage(cmd,{...actor,userId:uid},f.deps)).status,'stale');f.set({...row,old_path:'andrew-sm/another.webp'});assert.equal((await recoverPlayerImage(cmd,actor,f.deps)).status,'stale');assert.ok(f.calls.every(c=>c[0]==='read'));
});
test('6F2C admin abort preserves original actor in returned row and does not upload, commit or clean immediately',async()=>{
  const f=fixture(),cmd=await abortCommand(f);f.calls.length=0;const r=await recoverPlayerImage(cmd,actor,f.deps);assert.equal(r.status,'aborted');assert.equal(r.operation.oldPath,row.old_path);assert.deepEqual(f.calls.map(c=>c[0]),['read','resolve']);assert.deepEqual(f.calls[1][1].actor,actor);assert.equal(f.calls[1][2],'abort');assert.equal((await recoverPlayerImage(cmd,actor,f.deps)).status,'stale');
});
test('6F2C lost abort reply reconciles once, pending stays uncertain, concurrent commit never reported as abort',async()=>{
  for(const state of ['aborted','committed','pending']){const f=fixture(),cmd=await abortCommand(f);f.calls.length=0;f.deps.resolve=async()=>{f.calls.push(['resolve']);if(state!=='pending')f.set(terminal(state));throw Error('unknown');};const r=await recoverPlayerImage(cmd,actor,f.deps);assert.equal(r.status,state==='pending'?'uncertain':state);assert.deepEqual(f.calls.map(c=>c[0]),['read','resolve','read']);}
});
test('6F2C separate cleanup uses only retired DB candidates and bounded acknowledgement',async()=>{
  const f=fixture();assert.equal((await recoverPlayerImage({mode:'cleanup'},actor,f.deps)).status,'invalid');assert.deepEqual(f.calls,[]);assert.deepEqual(await recoverPlayerImage({mode:'cleanup',attestation:RECOVERY_ATTESTATION},actor,f.deps),{status:'cleanup',cleaned:1,failed:0,unavailable:false});assert.deepEqual(f.calls.map(c=>c[0]),['candidates','remove','ack']);
});
test('6F2C live pending query is targeted with exact count and bounded limit',async()=>{
  const calls=[];const q={select:(...a)=>{calls.push(['select',...a]);return q;},eq:(...a)=>{calls.push(['eq',...a]);return q;},order:(...a)=>{calls.push(['order',...a]);return q;},limit:async n=>{calls.push(['limit',n]);return {data:[],count:0,error:null};}};const a=createPlayerImageAdapters({from:t=>{calls.push(['from',t]);return q;}},async()=>{});assert.deepEqual(await a.listPending('andrew-sm'),{rows:[],count:0});assert.deepEqual(calls.slice(2),[['eq','player_id','andrew-sm'],['eq','state','pending'],['order','slot'],['limit',4]]);assert.deepEqual(calls[1][2],{count:'exact'});
});
test('6F2C admission before body and released in finally, recovery route guarded before privileged import',()=>{
  const r=read('app/api/player-account/images/route.ts');assert.ok(r.indexOf('const release=acquirePlayerImageRequest')>r.indexOf("if(!access.authUserId"));assert.ok(r.indexOf('const release=acquirePlayerImageRequest')<r.indexOf('const parsed=await readImageIntentCommand'));assert.match(r,/finally \{ release\(\); \}/);assert.match(r,/429,access/);assert.match(r,/import \{ ADMIN_CUTOVER_IMPLEMENTED,/);assert.match(read('lib/player-image-adapters.mjs'),/export const ADMIN_CUTOVER_IMPLEMENTED=false/);
  const s=read('lib/player-image-recovery-server.ts'),route=read('app/api/admin/player-images-recovery/route.ts');assert.match(s,/import 'server-only'/);assert.match(s,/RECOVERY_CUTOVER_IMPLEMENTED=false/);assert.ok(s.indexOf('if(!recoveryEnabled')<s.indexOf("await import('./supabase-admin')"));const seq=['if(!maintenance&&!audit','const gate=checkAccountPost','withPlayerAccountAdminDiscordGuard(request,','if(!adminPasswordMatches','const release=acquirePlayerImageRequest','const parsed=await readAccountJson','await resolveAdminImageTarget','await handleVerifiedImageRecovery'];assert.ok(seq.every((k,i)=>route.includes(k)&&(!i||route.indexOf(k)>route.indexOf(seq[i-1]))));assert.match(route,/finally\{release\(\);\}/);assert.doesNotMatch(read('app/api/admin/player-emblems/route.ts'),/player-image-recovery/);
});
