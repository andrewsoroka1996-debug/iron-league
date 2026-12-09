import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createPlayerImageIntentService,createPlayerImageIntentAdapters} from '../lib/player-image-intent-v4.mjs';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor={kind:'player',userId:'11111111-1111-4111-8111-111111111111',discordId:'123456789012345678'};
const target={playerId:'andrew-sm',slot:'emblem',actor};
const bound={...target,intentId:id,action:'replace'};
const png=Uint8Array.of(137,80,78,71,13,10,26,10);
const webp=Uint8Array.of(82,73,70,70,0,0,0,0,87,69,66,80);
const input={...bound,bytes:png,mime:'image/png'};
const expiry='2026-12-09T11:45:00.123456+00:00';
const time='2026-12-09T11:30:00.123456+00:00';
const baseRow=b=>({id:b.intentId,player_id:b.playerId,slot:b.slot,action:b.action,actor_kind:b.actor.kind,actor_user_id:b.actor.userId,actor_discord_id:b.actor.discordId});
const opRow=b=>({...baseRow(b),bucket:b.slot==='emblem'?'player-emblems':'player-profile-images',old_path:b.action==='delete'?`${b.playerId}/old.webp`:null,new_path:b.action==='replace'?`${b.playerId}/${b.slot==='emblem'?'':b.slot+'/'}${b.intentId}.webp`:null,state:'pending',resolved_at:null,created_at:time});
function fixture(b=bound){
  const calls=[];let row=opRow(b);const deps={
    snapshot:async x=>{calls.push(['snapshot',x]);return {version:'0',pending:false,currentPath:null};},
    issue:async x=>{calls.push(['issue',x]);return {intentId:x.intentId,state:'issued',expiresAt:expiry};},
    readBinding:async x=>{calls.push(['binding',x]);return baseRow(b);},
    inspect:async (x,cancel)=>{calls.push(['inspect',x,cancel]);return {intentId:id,state:row.state,operationId:id};},
    consume:async x=>{calls.push(['consume',x]);return {created:true,operation:row};},
    optimize:async(bytes,mime,settings)=>{calls.push(['optimize',bytes,mime,settings]);return webp;},
    upload:async(...args)=>{calls.push(['upload',...args]);},
    resolve:async(x,resolution)=>{calls.push(['resolve',x,resolution]);row={...row,state:resolution==='commit'?'committed':'aborted',resolved_at:time};return row;},
  };return {calls,deps,service:createPlayerImageIntentService(deps),get row(){return row;},names:()=>calls.map(x=>x[0])};
}
test('6F4C3A snapshot projects one atomic pointer/version, rejects unsafe paths and unusable pending revisions',async()=>{
  const f=fixture();assert.deepEqual(await f.service.snapshot(target),{status:'ready',slot:'emblem',version:'0',pending:false,url:null});
  f.deps.snapshot=async()=>({version:'9007199254740993',pending:false,currentPath:'andrew-sm/old.webp'});
  assert.deepEqual(await f.service.snapshot(target),{status:'ready',slot:'emblem',version:'9007199254740993',pending:false,url:'https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/andrew-sm/old.webp'});
  f.deps.snapshot=async()=>({version:null,pending:true,currentPath:null});assert.equal((await f.service.snapshot(target)).pending,true);
  for(const r of [{version:'1',pending:true,currentPath:null},{version:null,pending:false,currentPath:null},{version:1,pending:false,currentPath:null},{version:'01',pending:false,currentPath:null},{version:'9223372036854775808',pending:false,currentPath:null},{version:'0',pending:false,currentPath:'andrew-sm/../x.webp'},{version:'0',pending:false,currentPath:'other/x.webp'},{version:'0',pending:false,currentPath:null,actor}]){f.deps.snapshot=async()=>r;assert.deepEqual(await f.service.snapshot(target),{status:'unavailable'});}
  f.deps.snapshot=async()=>({version:'2',pending:false,currentPath:`andrew-sm/game_profile/${id}.webp`});assert.equal((await f.service.snapshot({...target,slot:'game_profile'})).status,'ready');assert.equal((await f.service.snapshot({...target,slot:'main_squad'})).status,'unavailable');
});
test('6F4C3A issue returns server-issued receipt before consume, string generation without precision loss',async()=>{
  const f=fixture();const x=await f.service.issue({...target,action:'replace',version:'9007199254740993',intentId:id});assert.equal(x.status,'issued');assert.notEqual(x.intentId,id);assert.equal(x.expiresAt,expiry);assert.deepEqual(f.names(),['issue']);assert.equal(f.calls[0][1].version,'9007199254740993');assert.equal(f.calls[0][1].intentId,x.intentId);
  f.deps.issue=async()=>{throw Error('lost issue response');};const y=await f.service.issue({...target,action:'replace',version:'0'});assert.equal(y.status,'uncertain');assert.notEqual(x.intentId,y.intentId);assert.deepEqual(f.names(),['issue']);
});
test('6F4C3A malformed targets, generations and images fail before any dependency',async()=>{
  const f=fixture();for(const version of [0,'','-1','01','0\n','9223372036854775807','9223372036854775808'])assert.equal((await f.service.issue({...target,action:'replace',version})).status,'invalid');
  for(const bad of [{playerId:'../x'},{slot:'other'},{actor:{...actor,discordId:'x'}},{intentId:'x'},{action:'delete'},{mime:'image/webp'}])assert.equal((await f.service.consume({...input,...bad})).status,'invalid');assert.deepEqual(f.calls,[]);
});
test('6F4C3A durable binding mismatch or missing row blocks consume, inspect and cancel before side effects',async()=>{
  for(const row of [null,{...baseRow(bound),player_id:'other'},{...baseRow(bound),actor_kind:'admin'},{...baseRow(bound),action:'delete'},{...baseRow(bound),slot:'main_squad'},{...baseRow(bound),actor_discord_id:'222222222222222222'},{...baseRow(bound),path:'x'}]){
    const f=fixture();f.deps.readBinding=async()=>row;assert.equal((await f.service.consume(input)).status,'uncertain');assert.equal((await f.service.inspect(bound,true)).status,'uncertain');assert.equal((await f.service.inspect(bound)).status,'uncertain');assert.deepEqual(f.calls,[]);
  }
});
test('6F4C3A status and explicit unused cancellation return only validated states and IDs',async()=>{
  const f=fixture();for(const state of ['issued','cancelled','expired','stale']){f.deps.inspect=async(b,c)=>{assert.equal(c,true);return {intentId:b.intentId,state,expiresAt:expiry};};assert.deepEqual(await f.service.inspect(bound,true),{status:state,intentId:id,expiresAt:expiry});}
  for(const state of ['pending','committed','aborted']){f.deps.inspect=async()=>({intentId:id,state,operationId:id});assert.deepEqual(await f.service.inspect(bound,true),{status:state,intentId:id});}
  for(const bad of [{intentId:id,state:'committed',operationId:'other'},{intentId:id,state:'issued',expiresAt:'x'},{intentId:id,state:'pending',operationId:id,path:'secret'}]){f.deps.inspect=async()=>bad;assert.equal((await f.service.inspect(bound)).status,'uncertain');}
});
test('6F4C3A only new validated consumption uploads one immutable object for owner and admin all slots',async()=>{
  for(const kind of ['player','admin'])for(const slot of ['emblem','game_profile','main_squad']){
    const b={...bound,slot,actor:{...actor,kind}};const f=fixture(b);const r=await f.service.consume({...b,bytes:png,mime:'image/png'});assert.deepEqual(r,{status:'committed',intentId:id});assert.deepEqual(f.names(),['binding','consume','optimize','upload','resolve']);assert.equal(f.calls[3][1],slot==='emblem'?'player-emblems':'player-profile-images');assert.equal(f.calls[3][2],`${b.playerId}/${slot==='emblem'?'':slot+'/'}${id}.webp`);assert.equal(f.calls[2][3].width,slot==='emblem'?512:1920);assert.equal(f.calls[4][2],'commit');
  }
});
test('6F4C3A deletion and exact audited empty delete noop never optimize or upload',async()=>{
  const b={...bound,action:'delete'};const f=fixture(b);assert.equal((await f.service.consume(b)).status,'committed');assert.deepEqual(f.names(),['binding','consume','resolve']);
  const g=fixture(b);g.deps.consume=async()=>({created:true,noop:true,operation:{...g.row,old_path:null,state:'committed',resolved_at:time}});assert.equal((await g.service.consume(b)).status,'committed');assert.deepEqual(g.names(),['binding']);
  g.deps.consume=async()=>({created:true,noop:true,operation:{...g.row,state:'committed',resolved_at:time}});assert.equal((await g.service.consume(b)).status,'uncertain');
});
test('6F4C3A replay and stale tickets never authorize another upload, even when committed',async()=>{
  for(const state of ['pending','committed','aborted','cancelled','expired','stale']){
    const f=fixture();f.deps.consume=async()=>({created:false,intentId:id,state,...(['pending','committed','aborted'].includes(state)?{operationId:id}:{expiresAt:expiry})});assert.equal((await f.service.consume(input)).status,state);assert.deepEqual(f.names(),['binding']);
  }
  for(const transform of [r=>({...r,created:false}),r=>({...r,operation:{...r.operation,new_path:'other/x.webp'}}),r=>({...r,operation:{...r.operation,actor_user_id:id}}),r=>({...r,operation:{...r.operation,slot:'main_squad'}}),r=>({...r,operation:{...r.operation,state:'committed',resolved_at:time}}),r=>({...r,noop:true})]){
    const f=fixture();f.deps.consume=async()=>transform({created:true,operation:f.row});assert.equal((await f.service.consume(input)).status,'uncertain');assert.deepEqual(f.names(),['binding']);
  }
});
test('6F4C3A concurrent duplicate consume uses DB grant exactly once, pending replay cannot upload',async()=>{
  const f=fixture();let grant=true;f.deps.consume=async()=>{if(!grant)return {created:false,intentId:id,state:'pending',operationId:id};grant=false;return {created:true,operation:f.row};};
  const results=await Promise.all([f.service.consume(input),f.service.consume(input)]);assert.deepEqual(results.map(r=>r.status).sort(),['committed','pending']);assert.equal(f.names().filter(x=>x==='upload').length,1);
});
test('6F4C3A lost consume or upload reply stays uncertain without retry or abort; only pre-upload failure aborts',async()=>{
  const f=fixture();f.deps.consume=async()=>{throw Error('lost consume');};assert.equal((await f.service.consume(input)).status,'uncertain');assert.deepEqual(f.names(),['binding']);
  const g=fixture();g.deps.upload=async()=>{g.calls.push(['upload']);throw Error('lost upload');};assert.equal((await g.service.consume(input)).status,'uncertain');assert.deepEqual(g.names(),['binding','consume','optimize','upload']);
  const h=fixture();h.deps.optimize=async()=>{throw Error('bad decode');};assert.equal((await h.service.consume(input)).status,'aborted');assert.deepEqual(h.names(),['binding','consume','resolve']);assert.equal(h.calls[2][2],'abort');
});
test('6F4C3A lost resolve is reconciled once via actual bound v4 status; pending and missing stay uncertain',async()=>{
  const f=fixture();const resolve=f.deps.resolve;f.deps.resolve=async(...a)=>{await resolve(...a);throw Error('lost');};assert.equal((await f.service.consume(input)).status,'committed');assert.deepEqual(f.names(),['binding','consume','optimize','upload','resolve','binding','inspect']);
  const g=fixture();g.deps.resolve=async()=>{throw Error('timeout');};assert.equal((await g.service.consume(input)).status,'uncertain');assert.deepEqual(g.names(),['binding','consume','optimize','upload','binding','inspect']);
  const h=fixture();const abort=h.deps.resolve;h.deps.resolve=(x)=>abort(x,'abort');assert.equal((await h.service.consume(input)).status,'aborted');
});
test('6F4C3A actual adapter uses exact v4 RPC contracts, exact binding read and immutable upload; no old cleanup methods',async()=>{
  const calls=[];const client={rpc:async(name,args)=>{calls.push([name,args]);return {data:{},error:null};},from:table=>{calls.push(['from',table]);return {select:fields=>{calls.push(['select',fields]);return {eq:(key,value)=>{calls.push(['eq',key,value]);return {maybeSingle:async()=>({data:baseRow(bound),error:null})};}};}};},storage:{from:bucket=>({upload:async(path,bytes,opts)=>{calls.push(['upload',bucket,path,bytes,opts]);return {data:{path},error:null};}})}};
  const a=createPlayerImageIntentAdapters(client,async()=>webp);const args={p_kind:actor.kind,p_user:actor.userId,p_discord:actor.discordId};const byId={p_id:id,...args};
  await a.snapshot(target);await a.issue({...bound,version:'9007199254740993'});await a.readBinding(id);await a.inspect(bound,true);await a.consume(bound);await a.resolve(bound,'abort');await a.upload('player-emblems','andrew-sm/x.webp',webp);
  assert.deepEqual(calls,[['il_player_image_intent_snapshot_v4',{p_player:target.playerId,p_slot:target.slot,...args}],['il_player_image_intent_issue_v4',{...byId,p_player:target.playerId,p_slot:target.slot,p_action:'replace',p_expected:'9007199254740993'}],['from','il_player_image_intents'],['select','id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id'],['eq','id',id],['il_player_image_intent_inspect_v4',{...byId,p_cancel:true}],['il_player_image_intent_consume_v4',byId],['il_player_image_intent_resolve_v4',{...byId,p_resolution:'abort'}],['upload','player-emblems','andrew-sm/x.webp',webp,{contentType:'image/webp',upsert:false,cacheControl:'3600'}]]);
  assert.deepEqual(Object.keys(a).sort(),['snapshot','issue','readBinding','inspect','consume','resolve','optimize','upload'].sort());
  client.rpc=async()=>({data:null,error:{}});await assert.rejects(()=>a.consume(bound));client.storage.from=()=>({upload:async()=>({data:{path:'wrong'},error:null})});await assert.rejects(()=>a.upload('player-emblems','andrew-sm/x.webp',webp));
});
test('6F4C3A protocol has only the exact gated server caller, old RPC calls, direct DML or automatic cleanup',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const src=read('lib/player-image-intent-v4.mjs');
  assert.doesNotMatch(src,/supabaseAdmin|process\.env|fetch\(|_v[123]['"]|cleanRetiredPlayerImages|\.remove\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
  for(const dir of ['app','lib','components'])for(const p of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p)&&p!=='player-image-intent-v4.mjs'&&p!=='player-image-intent-v4.d.mts'&&!(dir==='lib'&&p==='player-image-server.ts')))assert.doesNotMatch(read(`${dir}/${p}`),/player-image-intent-v4/);
  const sql=read('sql/REVIEW-ONLY-player-images-phase6f4c2c-forward.sql');for(const [name,params] of [['snapshot','p_player text,p_slot text,p_kind text,p_user uuid,p_discord text'],['issue','p_id uuid,p_player text,p_slot text,p_action text,p_kind text,p_user uuid,p_discord text,p_expected text'],['inspect','p_id uuid,p_kind text,p_user uuid,p_discord text,p_cancel boolean'],['consume','p_id uuid,p_kind text,p_user uuid,p_discord text'],['resolve','p_id uuid,p_resolution text,p_kind text,p_user uuid,p_discord text']])assert.ok(sql.includes(`CREATE FUNCTION public.il_player_image_intent_${name}_v4(${params})`));
});
