import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as cmd from '../lib/player-image-intent-command.mjs';
import * as adapters from '../lib/player-image-adapters.mjs';
import * as adminPolicy from '../lib/player-image-admin-policy.mjs';
import * as cabinet from '../lib/player-cabinet-images.mjs';
import * as requestPolicy from '../lib/player-account-request-policy.ts';
import * as sessionPolicy from '../lib/player-session-policy.ts';
import * as maintenance from '../lib/player-image-maintenance.mjs';
import {loadImageOperationAudit} from '../lib/player-image-audit.mjs';
import {storedImageOperation,storedHistoricalImageOperation} from '../lib/player-image-operation.mjs';
import {imageRecoverySwitches,RECOVERY_ATTESTATION} from '../lib/player-image-recovery.mjs';
import {createImageAdmission} from '../lib/player-image-admission.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='00000000-0000-4000-8000-000000000001',attempt='00000000-0000-4000-8000-000000000002',playerId='andrew-sm';
const player={kind:'player',userId:'10000000-0000-4000-8000-000000000001',discordId:'123456789012345678'};
const admin={kind:'admin',userId:'20000000-0000-4000-8000-000000000001',discordId:'223456789012345678'};
const now='2026-12-09T12:00:00.123456+00:00';
const expiresAt='2026-12-09T12:15:00+00:00';
const binding={intentId:id,slot:'emblem',action:'delete'};
const inventory={status:'ready',playerId,slots:cabinet.CABINET_IMAGE_SLOTS.map((slot,i)=>({status:'ready',slot,version:'9007199254740993',pending:false,url:i===0?'https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/andrew-sm/old.webp':null}))};
const history={status:'history',playerId,receipts:[],total:0,truncated:false};
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_PLAYER_CABINET_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'};
const maintEnv={...env,IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'false',IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'};
const clone=v=>JSON.parse(JSON.stringify(v));
function moduleHarness(path,modules,globals={}){
 const compiled=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,path);
 const cjs={exports:{}};runInNewContext(compiled.outputText,{module:cjs,exports:cjs.exports,require:name=>{const key=Object.hasOwn(modules,name)?name:name.split('/').at(-1);if(!Object.hasOwn(modules,key))throw Error('Unexpected import: '+name);return modules[key];},...globals});return cjs.exports;
}
const http=moduleHarness('lib/player-image-intent-http.ts',{'player-account-request-policy':requestPolicy,'player-image-adapters.mjs':adapters,'player-image-intent-command.mjs':cmd});
function request(path,body,headers={}){
 const url='https://ironleague.com.ua'+path;
 const req=new Request(url,{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua',...(body instanceof FormData?{}:{'Content-Type':'application/json'}),...headers},body:body instanceof FormData?body:JSON.stringify(body)});
 Object.defineProperty(req,'nextUrl',{value:new URL(url)});return req;
}
test('6F4C3 final strict command validates exact slot, action, UUID, bigint string and rejects actor/path or old form',async()=>{
 const issue={mode:'issue',slot:'emblem',action:'delete',version:'9007199254740993'};
 assert.deepEqual(cmd.parseIntentCommand(issue),issue);assert.deepEqual(cmd.parseIntentCommand({mode:'inspect',...binding}),{mode:'inspect',...binding});
 for(const bad of [{...issue,version:9007199254740993},{...issue,version:'9223372036854775808'},{...issue,version:'9223372036854775807'},{...issue,version:'01'},{...issue,version:'1\n'},{...issue,actor:admin},{...issue,playerId},{...issue,path:'x'},{mode:'inventory',password:'x'},{mode:'consume',...binding},{mode:'cancel',...binding,intentId:'wrong'}])assert.equal(cmd.parseIntentCommand(bad),null);
 const form=cmd.intentUploadForm('emblem','delete',id);assert.ok(form);const p=await http.readImageIntentCommand(request('/api/player-account/images?playerId='+playerId,form));assert.equal(p.ok,true);assert.deepEqual(clone(p.value),{mode:'consume',...binding});
 for(const extra of ['intentId','actor','path','file','playerId']){const f=cmd.intentUploadForm('emblem','delete',id);f.append(extra,'forged');assert.equal((await http.readImageIntentCommand(request('/api/player-account/images?playerId='+playerId,f))).ok,false);}
 const old=cabinet.cabinetImageForm('emblem','delete');assert.equal((await http.readImageIntentCommand(request('/api/player-account/images?playerId='+playerId,old))).ok,false);
});
test('6F4C3 final inventory and history preserve canonical revisions, bound URLs, bounded counts, no extra private fields',()=>{
 assert.equal(cmd.parseIntentInventory(playerId,inventory)[0].version,'9007199254740993');
 for(const change of [{version:0},{pending:true},{version:null},{url:'https://evil.example/image'},{url:'https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/andrew-sm/../old.webp'},{actor:player}]){const bad=clone(inventory);Object.assign(bad.slots[0],change);assert.equal(cmd.parseIntentInventory(playerId,bad),null);}
 assert.equal(cmd.parseIntentInventory('other',inventory),null);assert.deepEqual(cmd.parseIntentHistory(playerId,history),history);
 const r={...binding,issuedAt:now};assert.equal(cmd.parseIntentHistory(playerId,{...history,receipts:[r],total:1}).receipts.length,1);
 for(const h of [{...history,total:1},{...history,total:2,receipts:[r,r]},{...history,total:1,receipts:[{...r,actor:player}]},{...history,truncated:true}])assert.equal(cmd.parseIntentHistory(playerId,h),null);
 assert.equal(cmd.parseIntentOutcome({status:'committed',intentId:id},attempt),null);assert.equal(cmd.parseIntentOutcome({status:'committed',intentId:id,path:'secret'},id),null);
});
function ownerRoute({enabled=false,access='owner',busy=false,environment=env}={}){
 const calls=[],acquire=createImageAdmission();const mods={
  'next/server':{NextResponse:{json:(b,o)=>Response.json(b,o)}},'player-image-intent-http':{...http,readImageIntentCommand:(...a)=>{calls.push('body');return http.readImageIntentCommand(...a);}},
  'player-account-ownership-server':{checkPlayerOwnershipForRequest:async()=>{calls.push('owner');return {decision:access,authUserId:player.userId,verifiedDiscordId:player.discordId,applyAuthCookies(){calls.push('cookies');}};}},
  'player-cabinet-interseason.mjs':{playerCabinetEnabled:()=>true},'player-image-adapters.mjs':{...adapters,ADMIN_CUTOVER_IMPLEMENTED:enabled},'player-image-admission.mjs':{acquirePlayerImageRequest:u=>{calls.push('admission');return busy?null:acquire(u);}},'player-session-policy':sessionPolicy,
  'player-image-server':{dispatchVerifiedImageIntent:async(p,a,c)=>{calls.push('dispatch');assert.equal(p,playerId);assert.deepEqual(clone(a),player);assert.equal(c.mode,'inventory');return inventory;}}
 };
 return {route:moduleHarness('app/api/player-account/images/route.ts',mods,{process:{env:environment}}).POST,calls,acquire};
}
test('6F4C3 final actual owner route denies source gate, cross-origin, foreign owner and busy before body; verifies actor and releases',async()=>{
 const path='/api/player-account/images?playerId='+playerId;
 for(const [options,headers,route,status,calls] of [[{},{},path,404,[]],[{enabled:true},{origin:'https://evil.example'},path,403,[]],[{enabled:true},{},path+'&playerId=other',400,[]],[{enabled:true,access:'forbidden'},{},path,403,['owner','cookies']],[{enabled:true,busy:true},{},path,429,['owner','admission','cookies']]]){
  const h=ownerRoute(options),req=request(route,{mode:'inventory'},headers);const r=await h.route(req);assert.equal(r.status,status);assert.equal(req.bodyUsed,false);assert.deepEqual(h.calls,calls);assert.equal(r.headers.get('cache-control'),'private, no-store');
 }
 const h=ownerRoute({enabled:true}),r=await h.route(request(path,{mode:'inventory'}));assert.equal(r.status,200);assert.deepEqual(await r.json(),inventory);assert.deepEqual(h.calls,['owner','admission','body','dispatch','cookies']);const release=h.acquire(player.userId);assert.equal(typeof release,'function');release();
});
function maintenanceRoute({fence=false,audit=false,environment=maintEnv,allowed=true,password=true,busy=false,target='legacy'}={}){
 const calls=[],acquire=createImageAdmission();const mods={
 'next/server':{NextResponse:{json:(b,o)=>Response.json(b,o)}},'player-account-request-policy':{...requestPolicy,readAccountJson:(...a)=>{calls.push('body');return requestPolicy.readAccountJson(...a);}},'player-account-admin-access-server':{withPlayerAccountAdminDiscordGuard:async(r,cb)=>{calls.push('discord');return allowed?cb(admin):Response.json({error:'Denied'},{status:403});}},'admin-password-server':{adminPasswordMatches:()=>{calls.push('password');return password;}},'player-image-admin-policy.mjs':{...adminPolicy,ADMIN_IMAGE_API_IMPLEMENTED:true},'player-image-adapters.mjs':{...adapters,ADMIN_CUTOVER_IMPLEMENTED:true},'player-image-admission.mjs':{acquirePlayerImageRequest:u=>{calls.push('admission');return busy?null:acquire(u);}},'player-session-policy':sessionPolicy,'player-image-recovery-server':{recoveryEnabled:e=>imageRecoverySwitches(e,fence),handleVerifiedImageRecovery:async(c,a)=>{calls.push('recovery');assert.equal(c.playerId,playerId);assert.deepEqual(clone(a),admin);return {status:'detail'};}},'player-image-audit-server':{IMAGE_AUDIT_IMPLEMENTED:audit,loadVerifiedImageOperationAudit:async()=>{calls.push('audit');return {kind:'ready',operations:[],total:0,truncated:false};}},'player-image-maintenance.mjs':maintenance,'player-image-admin-target-server':{resolveAdminImageTarget:async()=>{calls.push('target');return target;}}
 };
 return {route:moduleHarness('app/api/admin/player-images-recovery/route.ts',mods,{process:{env:environment}}).POST,calls,acquire};
}
test('6F4C3 final actual maintenance route requires canonical origin, Discord, password, admission and exact target; audit cannot mutate',async()=>{
 const path='/api/admin/player-images-recovery',body={mode:'detail',playerId,operationId:id};
 for(const [options,headers,status,calls] of [[{},{},404,[]],[{fence:true},{origin:'https://evil.example'},403,[]],[{fence:true,allowed:false},{},403,['discord']],[{fence:true,password:false},{},401,['discord','password']],[{fence:true,busy:true},{},429,['discord','password','admission']],[{fence:true,target:'unknown'},{},404,['discord','password','admission','body','target']],[{audit:true,environment:env},{},404,['discord','password','admission','body']]]){
  const h=maintenanceRoute(options),r=await h.route(request(path,body,headers));assert.equal(r.status,status);assert.deepEqual(h.calls,calls);assert.equal(r.headers.get('cache-control'),'private, no-store');
 }
 const h=maintenanceRoute({fence:true,audit:true});assert.equal((await h.route(request(path,body))).status,200);assert.deepEqual(h.calls,['discord','password','admission','body','target','recovery']);const release=h.acquire(admin.userId);assert.equal(typeof release,'function');release();
 const a=maintenanceRoute({audit:true,environment:env});assert.equal((await a.route(request(path,{mode:'audit',playerId}))).status,200);assert.deepEqual(a.calls,['discord','password','admission','body','target','audit']);
});
function fixture({state='pending',attemptState=null,cleaned=false,fail=null}={}){
 const calls=[];const old=`${playerId}/old.webp`,next=`${playerId}/${id}.webp`;
 const op={id,player_id:playerId,slot:'emblem',action:'replace',actor_kind:player.kind,actor_user_id:player.userId,actor_discord_id:player.discordId,bucket:'player-emblems',state,old_path:old,new_path:next,resolved_at:state==='pending'?null:now};
 const binding={id,operation_id:id,player_id:playerId,slot:'emblem',action:'replace',actor_kind:player.kind,actor_user_id:player.userId,actor_discord_id:player.discordId};
 const resolution=()=>op.state==='pending'?null:{operation_id:id,resolver_kind:admin.kind,resolver_user_id:admin.userId,resolver_discord_id:admin.discordId,resolution:op.state,source:'resolve',resolved_at:now};
 const queue=()=>op.state==='pending'?null:{operation_id:id,bucket:op.bucket,image_path:op.state==='committed'?old:next,cleaned_at:cleaned?now:null};
 const rows=attemptState?[{id:attempt,operation_id:id,bucket:op.bucket,image_path:queue()?.image_path,started_user_id:admin.userId,started_discord_id:admin.discordId,started_at:now,state:attemptState,outcome:attemptState==='acknowledged'?'api_removed':attemptState==='present_after_drain'?'reconciled_present':null,resolved_at:['acknowledged','present_after_drain'].includes(attemptState)?now:null,resolved_user_id:['acknowledged','present_after_drain'].includes(attemptState)?admin.userId:null,resolved_discord_id:['acknowledged','present_after_drain'].includes(attemptState)?admin.discordId:null}]:[];
 const deps={readOperation:async()=>({...op}),readBinding:async()=>binding,readResolution:async()=>resolution(),readQueue:async()=>queue(),readAttempts:async()=>({rows,count:rows.length}),abort:async()=>{calls.push('abort');op.state='aborted';op.resolved_at=now;if(fail==='abort')throw Error('lost');return {...op};},claim:async(a,p)=>{calls.push(['claim',a,p]);if(fail==='claim')throw Error('lost');return {created:true,attemptId:a,state:'started',bucket:op.bucket,path:queue().image_path};},remove:async(b,p)=>{calls.push(['remove',b,p]);if(fail==='remove')throw Error('lost');return true;},finish:async(a,outcome)=>{calls.push(['finish',a,outcome]);if(fail==='finish')throw Error('lost');return {changed:true,attemptId:a,state:outcome==='reconciled_present'?'present_after_drain':outcome==='uncertain'?'uncertain':'acknowledged',outcome};}};
 return {deps,op,calls,rows};
}
const detailInput={mode:'detail',playerId,operationId:id};
const run=(input,f,actor=admin)=>maintenance.runImageMaintenance(input,actor,f.deps);
const confirmed=(mode,preview)=>({...detailInput,mode,previewHash:preview.previewHash,attestation:RECOVERY_ATTESTATION});
test('6F4C3 final recovery rejects unlinked, wrong player, missing audit, forged preview or unconfirmed drain; abort only via v4 and reconcile once',async()=>{
 const f=fixture({fail:'abort'}),preview=await run(detailInput,f);assert.equal(preview.status,'detail');assert.deepEqual(f.calls,[]);
 for(const input of [{...confirmed('abort',preview),attestation:'yes'},{...confirmed('abort',preview),previewHash:'a'.repeat(64)},{...confirmed('abort',preview),playerId:'other'},{...confirmed('abort',preview),path:'x'}])assert.notEqual((await run(input,f)).status,'aborted');
 assert.notEqual((await run(confirmed('abort',preview),f,player)).status,'aborted');assert.deepEqual(f.calls,[]);
 assert.equal((await run(confirmed('abort',preview),f)).status,'aborted');assert.deepEqual(f.calls,['abort']);assert.equal((await run(confirmed('abort',preview),f)).status,'stale');
 const bad=fixture();bad.deps.readBinding=async()=>null;assert.equal((await run(detailInput,bad)).status,'unavailable');const missing=fixture({state:'committed'});missing.deps.readResolution=async()=>null;assert.equal((await run(detailInput,missing)).status,'unavailable');
});
test('6F4C3 final cleanup claims exactly one retired path; no remove on lost or replayed claim, no automatic retry on lost remove or finish',async()=>{
 for(const fail of [null,'claim','remove','finish']){
  const f=fixture({state:'committed',fail}),d=await run(detailInput,f);assert.equal(d.status,'detail');const result=await run(confirmed('cleanup',d),f);assert.equal(result.status,fail?'uncertain':'acknowledged');assert.ok(cmd.intentUuid(result.attemptId));
  assert.equal(f.calls.filter(c=>c[0]==='claim').length,1);assert.equal(f.calls.filter(c=>c[0]==='remove').length,fail==='claim'?0:1);assert.equal(f.calls.filter(c=>c[0]==='finish').length,fail==='claim'?0:1);
  if(fail==='remove')assert.equal(f.calls.at(-1)[2],'uncertain');if(!fail)assert.deepEqual(f.calls[1],['remove','player-emblems',playerId+'/old.webp']);
 }
 const f=fixture({state:'committed'}),d=await run(detailInput,f);f.deps.claim=async()=>({created:false,attemptId:attempt,state:'started'});assert.equal((await run(confirmed('cleanup',d),f)).status,'uncertain');assert.deepEqual(f.calls,[]);
 const wrong=fixture({state:'committed'}),p=await run(detailInput,wrong);wrong.deps.claim=async(a)=>({created:true,attemptId:a,state:'started',bucket:'player-emblems',path:'other/live.webp'});assert.equal((await run(confirmed('cleanup',p),wrong)).status,'uncertain');assert.deepEqual(wrong.calls,[]);
});
test('6F4C3 final started or uncertain cleanup requires independently attested reconciliation; never repeats remove',async()=>{
 const f=fixture({state:'aborted',attemptState:'uncertain'}),d=await run(detailInput,f);assert.equal(d.status,'detail');assert.equal((await run(confirmed('cleanup',d),f)).status,'stale');
 assert.equal((await run({...confirmed('reconcile',d),attemptId:id,observation:'absent'},f)).status,'stale');assert.deepEqual(f.calls,[]);
 assert.equal((await run({...confirmed('reconcile',d),attemptId:attempt,observation:'present'},f)).status,'present_after_drain');assert.deepEqual(f.calls,[['finish',attempt,'reconciled_present']]);
 const done=fixture({state:'committed',attemptState:'acknowledged',cleaned:true}),view=await run(detailInput,done);assert.equal(view.status,'detail');assert.equal((await run(confirmed('cleanup',view),done)).status,'stale');assert.deepEqual(done.calls,[]);
});
test('6F4C3 final audit projects actual terminal resolver, never confuses original actor or missing evidence',async()=>{
 const op={id,playerId,slot:'emblem',action:'replace',state:'aborted',createdAt:now,resolvedAt:now,initiatedBy:player,resolvedBy:null};const audit={kind:'ready',operations:[op],total:1,truncated:false};
 const row={operation_id:id,resolver_kind:admin.kind,resolver_user_id:admin.userId,resolver_discord_id:admin.discordId,resolution:'aborted',source:'resolve',resolved_at:now};
 const r=await maintenance.enrichImageAudit(audit,async ids=>{assert.deepEqual(ids,[id]);return [row];});assert.deepEqual(r.operations[0].initiatedBy,player);assert.deepEqual(r.operations[0].resolvedBy,{...admin,source:'resolve'});
 for(const rows of [[],[row,row],[{...row,resolution:'committed'}],[{...row,operation_id:attempt}]])assert.equal((await maintenance.enrichImageAudit(audit,async()=>rows)).kind,'unavailable');
});
test('14C.1B only terminal audit rows accept explicit removed actor pairs, preserving exact paths and active identity checks',async()=>{
 const f=fixture({state:'committed'}),row={...f.op,created_at:now,actor_user_id:null,actor_discord_id:null};
 assert.equal(storedImageOperation(row),null);
 for(const state of ['committed','aborted']){
  const terminal={...row,state};
  assert.deepEqual(storedHistoricalImageOperation(terminal).actor,{kind:'player',userId:null,discordId:null});
  const r=await loadImageOperationAudit({playerId},async()=>({rows:[terminal],count:1}));assert.equal(r.kind,'ready');assert.deepEqual(r.operations[0].initiatedBy,{kind:'player',userId:null,discordId:null});
 }
 for(const invalid of [{...row,state:'pending',resolved_at:null},{...row,actor_discord_id:player.discordId},{...row,actor_user_id:player.userId},{...row,actor_user_id:undefined},{...row,actor_kind:'unknown'},{...row,new_path:'other/x.webp'},{...row,resolved_at:null}]){
  assert.equal(storedHistoricalImageOperation(invalid),null);
  assert.equal((await loadImageOperationAudit({},async()=>({rows:[invalid],count:1}))).kind,'unavailable');
 }
 const ordinary={...f.op,created_at:now};assert.deepEqual(storedHistoricalImageOperation(ordinary),storedImageOperation(ordinary));
});
test('14C.1B removed audit initiator and resolver remain distinct; maintenance cannot mutate archived identities',async()=>{
 const f=fixture({state:'committed'}),row={...f.op,created_at:now},resolver=await f.deps.readResolution(id);
 const removed={kind:'player',userId:null,discordId:null};
 const removedResolver={...resolver,resolver_user_id:null,resolver_discord_id:null};
 for(const [op,decision,initiator,decider] of [[{...row,actor_user_id:null,actor_discord_id:null},resolver,removed,{...admin,source:'resolve'}],[row,removedResolver,player,{kind:'admin',userId:null,discordId:null,source:'resolve'}],[{...row,actor_user_id:null,actor_discord_id:null},removedResolver,removed,{kind:'admin',userId:null,discordId:null,source:'resolve'}]]){
  const audit=await loadImageOperationAudit({},async()=>({rows:[op],count:1}));const r=await maintenance.enrichImageAudit(audit,async()=>[decision]);assert.equal(r.kind,'ready');assert.deepEqual(r.operations[0].initiatedBy,initiator);assert.deepEqual(r.operations[0].resolvedBy,decider);
 }
 const audit=await loadImageOperationAudit({},async()=>({rows:[row],count:1}));
 for(const bad of [{...removedResolver,resolver_discord_id:admin.discordId},{...removedResolver,resolver_user_id:admin.userId},{...removedResolver,resolver_kind:'unknown'},{...removedResolver,resolved_at:'bad'},{...removedResolver,resolution:'aborted'}])assert.equal((await maintenance.enrichImageAudit(audit,async()=>[bad])).kind,'unavailable');
 const pending=fixture(),pendingAudit=await loadImageOperationAudit({},async()=>({rows:[{...pending.op,created_at:now}],count:1}));assert.equal((await maintenance.enrichImageAudit(pendingAudit,async()=>[removedResolver])).kind,'unavailable');
 const preview=await run(detailInput,f);assert.equal(preview.status,'detail');
 f.deps.readResolution=async()=>removedResolver;
 assert.equal((await run(detailInput,f)).status,'unavailable');assert.equal((await run(confirmed('cleanup',preview),f)).status,'unavailable');assert.deepEqual(f.calls,[]);
 f.deps.readOperation=async()=>({...row,actor_user_id:null,actor_discord_id:null});f.deps.readResolution=async()=>resolver;
 assert.equal((await run(detailInput,f)).status,'unavailable');assert.equal((await run(confirmed('cleanup',preview),f)).status,'unavailable');assert.deepEqual(f.calls,[]);
});
test('14C.1B actual admin audit displays removed identities, rejects malformed or pending records and hides recovery shortcut',async()=>{
 const states=[],refs=[],requests=[];let si=0,ri=0;const replies=[];
 const hooks={useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];}};
 const jsx=(type,props)=>({type,props});
 const component=moduleHarness('app/admin/player-emblems/AdminImageRecovery.tsx',{'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'player-image-intent-command.mjs':cmd},{fetch:async(url,opts)=>{requests.push(JSON.parse(opts.body));return Response.json(replies.shift());}}).default;
 function render(){si=ri=0;return component({playerId,password:'encoded',maintenance:true,onBusy:()=>{}});}
 function nodes(v){if(Array.isArray(v))return v.flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
 function text(v){if(Array.isArray(v))return v.map(text).join('');if(v&&typeof v==='object'&&v.props)return text(v.props.children);return typeof v==='string'?v:'';}
 const removed={kind:'player',userId:null,discordId:null},entry={id,playerId,slot:'emblem',action:'replace',state:'committed',createdAt:now,resolvedAt:now,initiatedBy:removed,resolvedBy:{...admin,source:'resolve'}};
 async function load(operation){replies.push({kind:'ready',operations:[operation],total:1,truncated:false});await nodes(render()).find(n=>n.type==='button'&&n.props.children==='Отримати історію').props.onClick();return render();}
 let view=await load(entry);assert.match(text(view),/Гравець · Акаунт видалено/);assert.match(text(view),/Архівний запис/);assert.doesNotMatch(text(view),/Discord null/);assert.ok(!nodes(view).some(n=>n.type==='button'&&n.props.children==='Перевірити операцію'));
 view=await load({...entry,initiatedBy:player});assert.ok(nodes(view).some(n=>n.type==='button'&&n.props.children==='Перевірити операцію'));
 for(const bad of [{...entry,state:'pending',resolvedAt:null,resolvedBy:null},{...entry,initiatedBy:{...removed,discordId:player.discordId}},{...entry,resolvedBy:{...removed,userId:admin.userId}}]){view=await load(bad);assert.match(text(view),/Не вдалося перевірити історію/);assert.doesNotMatch(text(view),/Акаунт видалено/);}
 assert.ok(requests.every(r=>r.mode==='audit'));
});
test('6F4C3 final actual recovery adapter calls exact v4 resolve and v3 claim/finish and validates positive exact Storage remove response',async()=>{
 const calls=[];let removed=[{name:'andrew-sm/old.webp'}];const client={rpc:async(n,a)=>{calls.push([n,a]);return {data:{},error:null};},storage:{from:b=>({remove:async paths=>{calls.push(['remove',b,paths]);return {data:removed,error:null};}})}};
 const a=maintenance.createImageMaintenanceAdapters(client);await a.abort(id,admin);await a.claim(attempt,id,admin);await a.finish(attempt,'reconciled_absent',admin);assert.equal(await a.remove('player-emblems','andrew-sm/old.webp'),true);removed=[];assert.equal(await a.remove('player-emblems','andrew-sm/old.webp'),false);
 assert.deepEqual(calls.slice(0,3),[['il_player_image_intent_resolve_v4',{p_id:id,p_resolution:'abort',p_kind:'admin',p_user:admin.userId,p_discord:admin.discordId}],['il_player_image_cleanup_claim_v3',{p_attempt:attempt,p_operation:id,p_user:admin.userId,p_discord:admin.discordId,p_attestation:RECOVERY_ATTESTATION}],['il_player_image_cleanup_finish_v3',{p_attempt:attempt,p_outcome:'reconciled_absent',p_user:admin.userId,p_discord:admin.discordId,p_attestation:RECOVERY_ATTESTATION}]]);
});
// Execute shared UI's event handlers with local React/JSX fakes (not a real browser).
function editorHarness({storage=new Map(),adminPassword,failStorage=false}={}){
 const states=[],refs=[],calls=[],replies=[];let si=0,ri=0,ei=0;const effectDeps=[];
 const hooks={useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},useEffect(fn,deps){const i=ei++;if(!effectDeps[i]||deps.some((d,j)=>d!==effectDeps[i][j])){effectDeps[i]=deps;fn();}}};
 const jsx=(type,props)=>({type,props});const component=moduleHarness('components/player-account/PlayerImageIntentEditor.tsx',{'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'player-cabinet-images.mjs':cabinet,'player-image-intent-command.mjs':cmd},{FormData,URL,sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(failStorage)throw Error('storage');storage.set(k,v);},removeItem:k=>storage.delete(k)},fetch:async(url,options)=>{calls.push({url,options,stored:[...storage.values()]});assert.ok(replies.length,'Unexpected fetch');const r=replies.shift();if(r instanceof Error)throw r;return Response.json(r.body,{status:r.code});}}).default;
 function render(){si=0;ri=0;ei=0;return component({playerId,adminPassword});}
 function nodes(v){if(Array.isArray(v))return v.flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
 function find(type,pred=()=>true){return nodes(render()).find(n=>n.type===type&&pred(n.props));}
 function button(text){const b=find('button',p=>p.children===text);assert.ok(b,text);return b.props;}
 function queue(body,code=200){replies.push({body,code});}
 async function refresh(inv=inventory,recent=history){queue(inv);queue(recent);await button('Отримати актуальні зображення та історію').onClick();}
 function selectDelete(){button('Видалити').onClick();}
 return {render,find,nodes,button,queue,refresh,selectDelete,calls,replies,storage};
}
test('6F4C3 final actual shared editor confirms captured revision, issues receipt before single consume and never persists password or image',async()=>{
 for(const adminPassword of [undefined,'encoded-password']){
  const h=editorHarness({adminPassword});await h.refresh();h.selectDelete();assert.equal(h.calls.length,2);h.queue({status:'issued',intentId:id,expiresAt});h.queue({status:'committed',intentId:id});await h.button('Підтвердити видалення').onClick();assert.equal(h.calls.length,4);assert.deepEqual(JSON.parse(h.calls[2].options.body),{mode:'issue',slot:'emblem',action:'delete',version:'9007199254740993'});assert.deepEqual([...h.calls[3].options.body.entries()],[['slot','emblem'],['action','delete'],['intentId',id]]);assert.deepEqual(h.calls[3].stored,[JSON.stringify(binding)]);assert.equal(h.storage.size,0);assert.equal(h.find('input',p=>p.type==='file'),undefined);if(adminPassword)assert.equal(h.calls[3].options.headers['x-admin-password-encoded'],adminPassword);
 }
});
test('6F4C3 final actual shared editor lost consume response retains receipt across reload; inspect/cancel never resumes upload',async()=>{
 const h=editorHarness();await h.refresh();h.selectDelete();h.queue({status:'issued',intentId:id,expiresAt});h.replies.push(Error('lost response'));await h.button('Підтвердити видалення').onClick();assert.equal(h.calls.length,4);assert.equal(h.storage.size,1);
 const reloaded=editorHarness({storage:h.storage});reloaded.render();await reloaded.refresh();assert.equal(reloaded.find('input',p=>p.type==='file').props.disabled,true);reloaded.queue({status:'pending',intentId:id});await reloaded.button('Перевірити стан').onClick();assert.equal(reloaded.calls.length,3);assert.deepEqual(JSON.parse(reloaded.calls.at(-1).options.body),{mode:'inspect',...binding});assert.equal(reloaded.find('button',p=>p.children==='Скасувати невикористаний намір'),undefined);assert.equal(reloaded.storage.size,1);
 reloaded.queue({status:'aborted',intentId:id});await reloaded.button('Перевірити стан').onClick();assert.equal(reloaded.storage.size,0);assert.equal(reloaded.find('input',p=>p.type==='file'),undefined);
});
test('6F4C3 final actual shared editor lost issue or unavailable receipt persistence never sends consume; explicit cancellation only after status',async()=>{
 const h=editorHarness();await h.refresh();h.selectDelete();h.replies.push(Error('lost issue'));await h.button('Підтвердити видалення').onClick();assert.equal(h.calls.length,3);assert.equal(h.storage.size,0);
 const uncertainIssue=editorHarness();await uncertainIssue.refresh();uncertainIssue.selectDelete();uncertainIssue.queue({status:'uncertain',intentId:id},503);await uncertainIssue.button('Підтвердити видалення').onClick();assert.equal(uncertainIssue.calls.length,3);assert.equal(uncertainIssue.storage.size,0);assert.equal(uncertainIssue.find('button',p=>p.children==='Перевірити стан'),undefined);
 const b=editorHarness({failStorage:true});await b.refresh();b.selectDelete();b.queue({status:'issued',intentId:id,expiresAt});await b.button('Підтвердити видалення').onClick();assert.equal(b.calls.length,3);b.queue({status:'cancelled',intentId:id,expiresAt});await b.button('Скасувати невикористаний намір').onClick();assert.deepEqual(JSON.parse(b.calls.at(-1).options.body),{mode:'cancel',...binding});assert.equal(b.calls.some(c=>c.options.body instanceof FormData),false);
});
test('10I shared image cards use accessible native upload controls and container-responsive layout',async()=>{
 for(const adminPassword of [undefined,'encoded-password']){
  const h=editorHarness({adminPassword});await h.refresh(inventory,{...history,total:1,receipts:[{...binding,issuedAt:now}]});
  const all=h.nodes(h.render());const inputs=all.filter(n=>n.type==='input'&&n.props.type==='file');assert.equal(inputs.length,3);
  assert.equal(all.filter(n=>n.type==='label').length,3);
  for(const input of inputs){assert.match(input.props.className,/opacity-0/);assert.equal(input.props.accept,'image/png,image/jpeg,image/webp');assert.equal(input.props.disabled,false);assert.match(input.props['aria-label'],/(Замінити|Вибрати) зображення:/);}
  assert.ok(all.some(n=>n.type==='div'&&n.props.className?.includes('grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))]')));
  assert.ok(all.some(n=>n.type==='summary'&&n.props.className.includes('min-h-11')&&n.props.children.includes('Історія операцій (')));
  for(const n of all.filter(n=>n.type==='button'||n.type==='label'))assert.match(n.props.className,/min-h-(11|12)/);
  const file=new File(['png'],'my-long-emblem.png',{type:'image/png'});const target={files:[file],value:'selected'};inputs[0].props.onChange({currentTarget:target});assert.equal(target.value,'');assert.equal(h.calls.length,2);assert.ok(h.find('img',p=>p.alt==='Попередній перегляд'));assert.ok(h.find('p',p=>p.children==='my-long-emblem.png'));
  h.button('Скасувати').onClick();assert.equal(h.find('img',p=>p.alt==='Попередній перегляд'),undefined);assert.equal(h.calls.length,2);
 }
});
test('6F4C3 final Phase 9D source fences enabled; no old engine or v1 cleanup reachable from routes or new server modules',()=>{
 for(const [file,fence] of [['lib/player-image-adapters.mjs','ADMIN_CUTOVER'],['lib/player-image-admin-policy.mjs','ADMIN_IMAGE_API'],['lib/player-image-recovery-server.ts','RECOVERY_CUTOVER'],['lib/player-image-audit-server.ts','IMAGE_AUDIT']])assert.match(read(file),new RegExp(fence+'_IMPLEMENTED=true'));
 for(const dir of ['app','components'])for(const file of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p)))assert.doesNotMatch(read(`${dir}/${file}`),/runPlayerImageOperation|createPlayerImageAdapters|cleanRetiredPlayerImages|recoverPlayerImage\(|il_player_image_(?:begin|resolve|cleanup_candidates|cleanup_ack)_v1/);
 for(const file of ['lib/player-image-server.ts','lib/player-image-recovery-server.ts','lib/player-image-maintenance.mjs','lib/player-image-audit-server.ts'])assert.doesNotMatch(read(file),/runPlayerImageOperation|createPlayerImageAdapters|cleanRetiredPlayerImages|recoverPlayerImage\(|il_player_image_(?:begin|resolve|cleanup_candidates|cleanup_ack)_v1|\.insert\(|\.upsert\(|\.delete\(/);
 assert.match(read('app/api/admin/player-emblems/route.ts'),/imageWriterMode\(process.env, ADMIN_CUTOVER_IMPLEMENTED\)/);
});

test('6F4C3 final actual shared server dispatch uses v4 snapshot, exact actor-scoped receipt history and issued delete receipt without legacy calls',async()=>{
 const v4=await import('../lib/player-image-intent-v4.mjs');const calls=[];let row;
 const q={select:(fields,opts)=>{calls.push(['select',fields,opts]);return q;},eq:(...args)=>{calls.push(['eq',...args]);return q;},order:(...args)=>{calls.push(['order',...args]);return q;},limit:async n=>{calls.push(['limit',n]);return {data:row?[row]:[],count:row?1:0,error:null};},maybeSingle:async()=>({data:row?Object.fromEntries(['id','player_id','slot','action','actor_kind','actor_user_id','actor_discord_id'].map(k=>[k,row[k]])):null,error:null})};
 const client={from:t=>{calls.push(['from',t]);assert.equal(t,'il_player_image_intents');return q;},rpc:async(name,args)=>{
  calls.push([name,args]);
  if(name==='il_player_image_intent_snapshot_v4')return {data:{version:'0',pending:false,currentPath:null},error:null};
  if(name==='il_player_image_intent_issue_v4'){row={id:args.p_id,player_id:args.p_player,slot:args.p_slot,action:args.p_action,actor_kind:args.p_kind,actor_user_id:args.p_user,actor_discord_id:args.p_discord,issued_at:now};return {data:{intentId:args.p_id,state:'issued',expiresAt},error:null};}
  if(name==='il_player_image_intent_consume_v4')return {data:{created:true,noop:true,operation:{id:row.id,player_id:row.player_id,slot:row.slot,action:row.action,actor_kind:row.actor_kind,actor_user_id:row.actor_user_id,actor_discord_id:row.actor_discord_id,bucket:'player-emblems',state:'committed',old_path:null,new_path:null,resolved_at:now}},error:null};
  throw Error('Unexpected RPC');
 }};
 const server=moduleHarness('lib/player-image-server.ts',{'server-only':{},sharp:{},'supabase-admin':{supabaseAdmin:client},'player-image-adapters.mjs':adapters,'player-image-intent-v4.mjs':v4,'player-cabinet-images.mjs':cabinet,'player-image-intent-command.mjs':cmd});
 const d=server.dispatchVerifiedImageIntent;const inv=await d(playerId,player,{mode:'inventory'});assert.equal(cmd.parseIntentInventory(playerId,clone(inv)).length,3);assert.equal(calls.length,3);
 const issued=await d(playerId,player,{mode:'issue',slot:'emblem',action:'delete',version:'0'});assert.equal(issued.status,'issued');assert.ok(cmd.intentUuid(issued.intentId));
 calls.length=0;const h=await d(playerId,player,{mode:'history'});assert.equal(h.status,'history');assert.deepEqual(clone(h.receipts),[{intentId:issued.intentId,slot:'emblem',action:'delete',issuedAt:now}]);for(const [col,value] of [['player_id',playerId],['actor_kind',player.kind],['actor_user_id',player.userId],['actor_discord_id',player.discordId]])assert.ok(calls.some(c=>c[0]==='eq'&&c[1]===col&&c[2]===value));
 const consumed=await d(playerId,player,{mode:'consume',slot:'emblem',action:'delete',intentId:issued.intentId});assert.equal(consumed.status,'committed');
 const bad=await d('other',player,{mode:'consume',slot:'emblem',action:'delete',intentId:issued.intentId});assert.equal(bad.status,'uncertain');
 row.actor_user_id=admin.userId;assert.equal((await d(playerId,player,{mode:'history'})).status,'unavailable');
});
