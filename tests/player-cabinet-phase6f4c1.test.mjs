import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {parseImageAuditFilters,loadImageOperationAudit,readImageOperationAudit,IMAGE_AUDIT_LIMIT} from '../lib/player-image-audit.mjs';
const id='00000000-0000-4000-8000-000000000001';
const uid='00000000-0000-4000-8000-000000000002';
const row={id,player_id:'andrew-sm',slot:'emblem',action:'replace',actor_kind:'player',actor_user_id:uid,actor_discord_id:'123456789012345678',bucket:'player-emblems',state:'pending',old_path:'andrew-sm/old.webp',new_path:`andrew-sm/${id}.webp`,created_at:'2026-12-09T08:00:00.123456+00:00',resolved_at:null};
const terminal={...row,state:'aborted',resolved_at:'2026-12-09T08:01:00+00:00'};
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const result=async(rows,count=rows.length,filters={})=>loadImageOperationAudit(filters,async()=>({rows,count}));
test('6F4C1 strict optional audit filters, never actor, paths, arbitrary sort, offsets or commands',()=>{
  assert.deepEqual(parseImageAuditFilters({}),{});
  assert.deepEqual(parseImageAuditFilters({playerId:'andrew-sm',operationId:id,slot:'emblem',state:'pending'}),{playerId:'andrew-sm',operationId:id,slot:'emblem',state:'pending'});
  for(const bad of [null,[],{playerId:'../x'},{operationId:id+'\n'},{slot:'news'},{state:'unknown'},{offset:0},{actor:uid},{path:'x'},{mode:'abort'},{state:null},{playerId:undefined}])assert.equal(parseImageAuditFilters(bad),null);
});
test('6F4C1 private projection distinguishes initiator from unknown resolver; never leaks paths or extra fields',async()=>{
  const r=await result([{...terminal,password:'secret'}]);assert.equal(r.kind,'ready');
  assert.deepEqual(r.operations,[{id,playerId:'andrew-sm',slot:'emblem',action:'replace',state:'aborted',createdAt:row.created_at,resolvedAt:terminal.resolved_at,initiatedBy:{kind:'player',userId:uid,discordId:row.actor_discord_id},resolvedBy:null}]);
  assert.equal(r.total,1);assert.equal(r.truncated,false);
  const pending=await result([row]);assert.equal(pending.operations[0].resolvedAt,null);assert.equal(pending.operations[0].resolvedBy,null);
});
test('6F4C1 unavailable differs from empty and unknown ID is never proof of a settled request',async()=>{
  assert.deepEqual(await result([],0,{operationId:id}),{kind:'ready',operations:[],total:0,truncated:false});
  assert.deepEqual(await result([],1),{kind:'unavailable'});
  assert.deepEqual(await loadImageOperationAudit({},async()=>{throw Error('network');}),{kind:'unavailable'});
  assert.deepEqual(await loadImageOperationAudit({path:'x'},async()=>assert.fail('read')), {kind:'invalid'});
});
test('6F4C1 mismatched filters, malformed stored rows, time and duplicates fail closed',async()=>{
  for(const [rows,count,filters] of [ [[row],1,{state:'aborted'}],[[row],1,{playerId:'other'}],[[row],1,{operationId:uid}],[[row],1,{slot:'main_squad'}],[[row,row],2,{}],[[row],2,{operationId:id}],[[{...row,new_path:'other/x.webp'}],1,{}],[[{...row,created_at:'bad'}],1,{}],[[{...terminal,resolved_at:'2026-12-08T08:00:00Z'}],1,{}],[[{...row,actor_discord_id:'bad'}],1,{}],[[row],null,{}]])assert.deepEqual(await result(rows,count,filters),{kind:'unavailable'});
  const otherId='00000000-0000-4000-8000-000000000003';
  assert.equal((await result([row,{...row,id:otherId,new_path:`andrew-sm/${otherId}.webp`}])).kind,'unavailable');
  assert.equal((await result([terminal,{...terminal,id:otherId,new_path:`andrew-sm/${otherId}.webp`,created_at:'2026-12-09T08:00:30Z'}])).kind,'unavailable');
});
test('6F4C1 latest bounded audit shows truncation rather than claiming complete history',async()=>{
  const rows=Array.from({length:IMAGE_AUDIT_LIMIT},(_,i)=>{const id=`00000000-0000-4000-8000-${(i+1).toString().padStart(12,'0')}`;return {...terminal,id,new_path:`andrew-sm/${id}.webp`};});
  const r=await result(rows,500);assert.equal(r.kind,'ready');assert.equal(r.operations.length,50);assert.equal(r.total,500);assert.equal(r.truncated,true);
  assert.equal((await result(rows.slice(1),500)).kind,'unavailable');
  assert.equal((await result([...rows,rows[0]],51)).kind,'unavailable');
});
test('6F4C1 actual query adapter only selects exact bounded history with server-selected filter columns',async()=>{
  const calls=[];const q={select:(...a)=>{calls.push(['select',...a]);return q;},eq:(...a)=>{calls.push(['eq',...a]);return q;},order:(...a)=>{calls.push(['order',...a]);return q;},limit:async n=>{calls.push(['limit',n]);return {data:[row],count:1,error:null};}};
  const client={from:t=>{calls.push(['from',t]);return q;}};
  const r=await readImageOperationAudit(client,{playerId:'andrew-sm',operationId:id,slot:'emblem',state:'pending'});assert.equal(r.kind,'ready');
  assert.deepEqual(calls[0],['from','il_player_image_operations']);assert.deepEqual(calls[1],['select','id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id,bucket,state,old_path,new_path,created_at,resolved_at',{count:'exact'}]);
  assert.deepEqual(calls.slice(2),[['eq','player_id','andrew-sm'],['eq','id',id],['eq','slot','emblem'],['eq','state','pending'],['order','created_at',{ascending:false}],['order','id',{ascending:false}],['limit',50]]);
  calls.length=0;assert.equal((await readImageOperationAudit(client,{path:'x'})).kind,'invalid');assert.deepEqual(calls,[]);
  q.limit=async()=>({data:[row],count:1,error:{message:'secret'}});assert.equal((await readImageOperationAudit(client,{})).kind,'unavailable');
});
test('6F4C1 source audit remains gated before any privileged import',()=>{
  const s=read('lib/player-image-audit-server.ts');assert.match(s,/import 'server-only'/);assert.match(s,/IMAGE_AUDIT_IMPLEMENTED=false/);assert.ok(s.indexOf('if(!IMAGE_AUDIT_IMPLEMENTED)')<s.indexOf("await import('./supabase-admin')"));
  const normalizePath=p=>p.replaceAll('\\','/');
  const allowed=['api/admin/player-images-recovery/route.ts','admin/player-emblems/page.tsx'];
  const isAllowed=p=>allowed.includes(normalizePath(p));
  for(const p of allowed){assert.equal(isAllowed(p),true);assert.equal(isAllowed(p.replaceAll('/','\\')),true);assert.equal(isAllowed('other/'+p),false);}
  const app=new URL('../app/',import.meta.url);
  const sources=readdirSync(app,{recursive:true}).map(normalizePath).filter(f=>/\.(ts|tsx|mjs)$/.test(f));
  for(const p of allowed)assert.ok(sources.includes(p),`Missing expected audit caller: ${p}`);
  for(const f of sources.filter(f=>!isAllowed(f)))assert.doesNotMatch(read('app/'+f),/player-image-audit|loadVerifiedImageOperationAudit/);
  const page=read('app/admin/player-emblems/page.tsx');
  assert.match(page,/import \{IMAGE_AUDIT_IMPLEMENTED\} from ['"]\.\.\/\.\.\/\.\.\/lib\/player-image-audit-server['"]/);
  assert.doesNotMatch(page,/loadVerifiedImageOperationAudit|supabase-admin/);
  const route=read('app/api/admin/player-images-recovery/route.ts');
  const loader=route.indexOf('const {loadVerifiedImageOperationAudit}=await import(');
  assert.ok(loader>0);
  for(const gate of ['if(!maintenance&&!audit)','await withPlayerAccountAdminDiscordGuard','if(!adminPasswordMatches','if(command.mode===\'audit\'?!audit:!maintenance)','const target=await resolveAdminImageTarget'])assert.ok(route.indexOf(gate)>=0&&route.indexOf(gate)<loader,`Missing audit gate: ${gate}`);
  assert.match(read('lib/player-image-recovery-server.ts'),/RECOVERY_CUTOVER_IMPLEMENTED=false/);
  assert.match(read('lib/player-image-adapters.mjs'),/ADMIN_CUTOVER_IMPLEMENTED=false/);
  assert.match(read('lib/player-image-admin-policy.mjs'),/ADMIN_IMAGE_API_IMPLEMENTED=false/);
});
