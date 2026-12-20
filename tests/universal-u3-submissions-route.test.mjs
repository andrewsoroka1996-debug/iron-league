import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import * as policy from '../lib/player-account-request-policy.ts';
import * as identity from '../lib/discord-identity-provider-id.ts';
import * as official from '../lib/universal-official-stage.mjs';
import * as requests from '../lib/universal-requests.mjs';
import * as admission from '../lib/player-image-admission.mjs';
import * as image from '../lib/player-image-operation.mjs';
import * as adapters from '../lib/player-image-adapters.mjs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_SCHEMA_VERIFIED:'true'};
const orgId=randomUUID(),tournamentId=randomUUID(),id=randomUUID(),userId=randomUUID(),discord='123456789012345678';
const playerIds=['one','two','three','four'];
const seed=prepareUniversalConstructor({requestId:tournamentId,title:'Cup',name:'Stage',playerIds,rules:{version:1,format:'single_elimination',participantCount:4,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true}},orgId,playerIds);
const stageId=seed.stage.plan.stageId;
const raw={organizationId:orgId,tournamentId,stageId,status:'published',revision:1,tournamentStatus:'published',tournamentRevision:1,configuration:seed.configuration,entries:seed.stage.plan.entries,nodes:seed.stage.nodes,finalSummary:null,allStagesCompleted:false};
const item={orgId,tournamentId,stageId,id,state:'pending',nodeKey:'r1-p1',number:1,goalsA:3,goalsB:1,decider:null,winnerSide:'A'};
const src=readFileSync(new URL('../app/api/universal-requests/route.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
function harness(opts={}){
 const calls=[];
 const modules={'next/server':{NextResponse:{json:(data,{status,headers})=>({data,status,headers:new Headers(headers)})}},
 'player-account-request-policy':policy,'discord-identity-provider-id':identity,'universal-official-stage.mjs':official,'universal-requests.mjs':requests,'player-image-admission.mjs':admission,'player-image-operation.mjs':image,'player-image-adapters.mjs':adapters,
 'player-session-server':{createRequestSession:()=>{calls.push('session');return {client:{auth:{getUser:async()=>({data:{user:{id:userId,identities:opts.identities??[{provider:'discord',id:discord}]}},error:null})}},applyAuthCookies:()=>calls.push('cookie')};}},
 'supabase-admin':{supabaseAdmin:{from:table=>({select:cols=>({in:async(key,ids)=>{calls.push({table,cols,key,ids});return {data:opts.emblems??[],error:null};}})}),storage:{from:()=>({getPublicUrl:path=>({data:{publicUrl:'https://example.test/'+path}})})},rpc:async(fn,args)=>{calls.push({fn,args});if(opts.rpc)return opts.rpc(fn,args);return {data:fn==='il_universal_stage_read_v1'?raw:fn==='il_universal_request_approve_v1'?{id,state:'approved'}:item,error:null};}}}};
 const cjs={exports:{}};
 runInNewContext(compiled.outputText,{module:cjs,exports:cjs.exports,require:n=>{const k=n.split('/').at(-1);assert.ok(Object.hasOwn(modules,n)||Object.hasOwn(modules,k),n);return modules[n]??modules[k];},process:{env:{...env,...opts.env}},URL,TextDecoder,Headers,JSON,Buffer,Uint8Array,File});
 const run=(body,headers={})=>cjs.exports.POST(new Request('https://ironleague.com.ua/api/universal-requests',{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua','content-type':'application/json',...headers},body:JSON.stringify(body)}));
 return {run,calls};
}
test('gated before session and rejects foreign origin',async()=>{
 for(const [opts,headers,status] of [[{env:{IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_ENABLED:'false'}},{},404],[{},{origin:'https://evil.test'},403]]){
  const h=harness(opts);assert.equal((await h.run({op:'preview',orgId,id},headers)).status,status);assert.deepEqual(h.calls,[]);
 }
});
test('preview computes real engine impact but no write',async()=>{
 const h=harness();assert.equal((await h.run({op:'preview',orgId,id})).status,200);
 assert.deepEqual(h.calls.filter(x=>typeof x==='object').map(x=>x.fn),['il_universal_requests_v1','il_universal_stage_read_v1']);
});
test('approval ignores client score/delta; stored score and verified actor',async()=>{
 const h=harness();assert.equal((await h.run({op:'approve',orgId,id,revision:1,stageRevision:1})).status,200);
 const call=h.calls.find(x=>x.fn==='il_universal_request_approve_v1');assert.equal(call.args.p_user,userId);assert.equal(call.args.p_discord,discord);assert.equal(call.args.p_command.result.goalsA,3);assert.ok(call.args.p_changes.length);
 for(const extra of [{goalsA:99},{p_changes:[]}]){const a=harness();assert.equal((await a.run({op:'approve',orgId,id,revision:1,stageRevision:1,...extra})).status,400);assert.ok(!a.calls.some(x=>typeof x==='object'));}
});
test('stale preview revision and duplicate Discord identities fail before official write',async()=>{
 const h=harness();assert.equal((await h.run({op:'approve',orgId,id,revision:2,stageRevision:1})).status,409);assert.ok(!h.calls.some(x=>x.fn==='il_universal_request_approve_v1'));
 const d=harness({identities:[{provider:'discord',id:discord},{provider:'discord',id:'223456789012345678'}]});assert.equal((await d.run({op:'preview',orgId,id})).status,403);assert.ok(!d.calls.some(x=>typeof x==='object'));
});
test('U4 cabinet scoped reads use verified actor and preserve group pagination',async()=>{
 const playerId='one',gameId=randomUUID(),tieId=randomUUID(),game={orgId,tournamentId,stageId,gameId,playerA:playerId,playerB:'two'};
 const cmd={op:'cabinet_matches',orgId,playerId,tournamentId:null,status:'all',opponent:'',page:0};
 const group={orgId,tournamentId,stageId,tieId,games:[game,{...game,gameId:randomUUID()}]};
 const h=harness({rpc:()=>({data:{items:[group],more:true},error:null}),emblems:[{player_id:'one',image_path:'one.webp'},{player_id:'foreign',image_path:'foreign.webp'}]});
 const res=await h.run(cmd);assert.equal(res.status,200);
 assert.equal(res.data.result.items[0].games.length,2);assert.equal(res.data.result.more,true);
 assert.equal(res.data.result.emblems.one,'https://example.test/one.webp');assert.equal(Object.hasOwn(res.data.result.emblems,'foreign'),false);
 const call=h.calls.find(c=>c.fn);assert.equal(call.fn,'il_universal_requests_v1');assert.equal(call.args.p_user,userId);assert.equal(call.args.p_discord,discord);assert.equal(call.args.p_cmd.op,'cabinet_matches');assert.equal(call.args.p_evidence,null);
 assert.deepEqual([...h.calls.find(c=>c.table==='player_emblems').ids],['one','two']);
 for(const bad of [{...group,orgId:randomUUID()},{...group,games:[{...game,playerA:'other'}]},{...group,games:[game,game]},{...group,games:[]}]){
  const b=harness({rpc:()=>({data:{items:[bad],more:false},error:null})});assert.equal((await b.run(cmd)).status,409);assert.ok(!b.calls.some(c=>c.table));
 }
});
test('U4 cabinet history cannot return another player or organization',async()=>{
 const cmd={op:'cabinet_history',orgId,playerId:'one',page:0};
 for(const row of [{orgId,authorPlayer:'two'},{orgId:randomUUID(),authorPlayer:'one'}])assert.equal((await harness({rpc:()=>({data:{items:[row],more:false},error:null})}).run(cmd)).status,409);
 const h=harness({rpc:()=>({data:{items:[{orgId,authorPlayer:'one'}],more:true},error:null})});
 assert.equal((await h.run(cmd)).status,200);
 const denied=harness({rpc:()=>({data:null,error:{code:'42501'}})});
 assert.equal((await denied.run(cmd)).status,403);
});
test('U4 organization discovery cannot take a client-supplied organization or actor',async()=>{
 const cmd={op:'cabinet_organizations',playerId:'one'};
 const h=harness({rpc:()=>({data:{items:[{orgId,organization:'Partner',hasMatches:true,hasHistory:false,tournaments:[{tournamentId,tournament:'Cup',hasMatches:true,hasHistory:false}]}]},error:null})});
 assert.equal((await h.run(cmd)).status,200);
 for(const extra of [{orgId},{authorUser:userId}]){const b=harness();assert.equal((await b.run({...cmd,...extra})).status,400);assert.ok(!b.calls.some(c=>c.fn));}
});
