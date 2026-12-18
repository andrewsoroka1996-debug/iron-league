// Executed with the repository's installed TypeScript (no network/DB).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import * as orgPolicy from '../lib/universal-organization.mjs';
import * as constructor from '../lib/universal-constructor.mjs';
import * as adminPolicy from '../lib/admin-access-policy.ts';
import * as allowlist from '../lib/player-account-admin-access-policy.ts';
import * as identity from '../lib/discord-identity-provider-id.ts';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true',IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:'123456789012345678'};
const id='123456789012345678',partner='223456789012345678',userId=randomUUID(),orgId=randomUUID(),tournamentId=randomUUID();
const players=Array.from({length:4},(_,i)=>({id:'player-'+i,nickname:'Player '+i}));
const configuration={requestId:randomUUID(),title:'Кубок',name:'Плей-оф',playerIds:players.map(p=>p.id),rules:{version:1,format:'single_elimination',participantCount:4,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true}};
const src=readFileSync(new URL('../app/api/universal-organizations/route.ts',import.meta.url),'utf8');
const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const origin='https://ironleague.com.ua';
function harness(opts={}){
 const calls=[];
 const modules={
 'next/server':{NextResponse:{json:(data,{status,headers})=>({data,status,headers:new Headers(headers)})}},
 'node:crypto':{randomUUID},
 'admin-access-policy':adminPolicy,
 'admin-password-server':{adminPasswordMatches:p=>{calls.push('password');return p==='test-password';}},
 'player-account-admin-access-policy':allowlist,
 'player-session-server':{createRequestSession:()=>{calls.push('session');return opts.noSession?null:{client:{auth:{getUser:async()=>{calls.push('getUser');return {data:{user:opts.user===null?null:{id:userId,identities:opts.identities??[{provider:'discord',id:opts.discord??partner}]}},error:null}}}},applyAuthCookies:()=>calls.push('cookie')};}},
 'discord-identity-provider-id':identity,
 'universal-organization.mjs':orgPolicy,
 'universal-constructor.mjs':constructor,
 'players':{players},
 'player-directory':{mergePlayerDirectory:p=>p},
 'dynamic-player-profiles-server':{listDynamicPlayers:async()=>{calls.push('catalog');return [];}},
 'supabase-admin':{supabaseAdmin:{rpc:async(fn,args)=>{calls.push({fn,args});return opts.rpc?opts.rpc(fn,args):{data:{ok:true},error:null};}}}
 };
 const cjs={exports:{}};
 runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{const key=n.split('/').at(-1);assert.ok(Object.hasOwn(modules,n)||Object.hasOwn(modules,key),n);return modules[n]??modules[key];},process:{env:{...env,...opts.env}},URL,TextDecoder,Headers,JSON});
 const run=(body,headers={})=>cjs.exports.POST(new Request(origin+'/api/universal-organizations',{method:'POST',headers:{host:'ironleague.com.ua',origin,'content-type':'application/json',...headers},body:JSON.stringify(body)}));
 return {run,calls};
}
test('actual route disabled and cross-origin paths never read auth or DB',async()=>{
 for(const [opts,headers,status] of [[{env:{IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'false'}},{},404],[{},{origin:'https://evil.test'},403]]){
  const h=harness(opts);assert.equal((await h.run({op:'list'},headers)).status,status);assert.deepEqual(h.calls,[]);
 }
});
test('actual route rejects unverified, duplicate Discord identity and client actor injection',async()=>{
 for(const opts of [{user:null},{noSession:true},{identities:[{provider:'discord',id},{provider:'discord',id:partner}]},{identities:[{provider:'discord',id,identity_data:{sub:'wrong'}}]}]){
  const h=harness(opts);assert.equal((await h.run({op:'list'})).status,403);assert.ok(!h.calls.some(c=>typeof c==='object'));
 }
 const h=harness();assert.equal((await h.run({op:'list',p_user:userId})).status,400);assert.ok(!h.calls.some(c=>typeof c==='object'));
});
test('actual platform mutation requires old factors AND sends no password to DB',async()=>{
 const cmd={op:'create',name:'Нова',slug:'nova',ownerDiscord:partner,password:'test-password'};
 const denied=harness();assert.equal((await denied.run(cmd)).status,403);assert.ok(!denied.calls.some(c=>typeof c==='object'));
 const allowed=harness({discord:id});assert.equal((await allowed.run(cmd)).status,200);
 const sent=allowed.calls.find(c=>typeof c==='object');assert.equal(sent.fn,'il_universal_manage_v1');assert.equal(sent.args.p_user,userId);assert.equal(sent.args.p_discord,id);assert.ok(!Object.hasOwn(sent.args.p_cmd,'password'));
});
test('actual partner command has no global password check and DB denial is respected',async()=>{
 const h=harness({rpc:()=>({data:null,error:{code:'42501'}})});
 const r=await h.run({op:'roster_remove',orgId,revision:0,playerId:players[0].id});
 assert.equal(r.status,403);assert.ok(!h.calls.includes('password'));assert.ok(!h.calls.includes('catalog'));
 assert.equal(h.calls.find(c=>typeof c==='object').args.p_discord,partner);
});
test('actual publication guards scope before catalog and regenerates scheduled topology',async()=>{
 const cmd={op:'publish',orgId,configuration};
 const off=harness();assert.equal((await off.run(cmd)).status,404);assert.ok(!off.calls.some(c=>typeof c==='object'));
 const live={IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED:'true'};
 const denied=harness({env:live,rpc:()=>({data:{role:null},error:null})});
 assert.equal((await denied.run(cmd)).status,403);assert.ok(!denied.calls.includes('catalog'));
 const ok=harness({env:live,rpc:(fn,args)=>({data:fn==='il_universal_manage_v1'?{role:'admin'}:args.p_config.requestId,error:null})});
 const r=await ok.run(cmd);assert.equal(r.status,201);
 const sent=ok.calls.find(c=>c.fn==='il_universal_publish_v1').args;assert.equal(sent.p_org,orgId);assert.equal(sent.p_user,userId);
 assert.ok(sent.p_stage.nodes.every(n=>n.games.every(g=>g.result.status==='scheduled')));
});
test('actual append rejects foreign/uncompleted sources and passes stable context and CAS to RPC',async()=>{
 const sourceId=randomUUID(),entries=Object.fromEntries(players.map(p=>[p.id,randomUUID()]));
 const context={id:tournamentId,title:configuration.title,status:'published',entries,stages:[{id:sourceId,status:'completed',playerIds:configuration.playerIds}]};
 const live={IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED:'true'};
 const cmd={op:'append',orgId,tournamentId,revision:4,sourceIds:[sourceId],configuration};
 const stub=(fn,args)=>({data:fn==='il_universal_manage_v1'?context:args.p_config.requestId,error:null});
 const bad=harness({env:live,rpc:stub});assert.equal((await bad.run({...cmd,sourceIds:[randomUUID()]})).status,400);assert.ok(!bad.calls.some(c=>c.fn==='il_universal_append_stage_v1'));
 const ok=harness({env:live,rpc:stub});assert.equal((await ok.run(cmd)).status,201);
 const args=ok.calls.find(c=>c.fn==='il_universal_append_stage_v1').args;assert.equal(args.p_expected,4);assert.equal(args.p_tournament,tournamentId);assert.equal(args.p_sources[0],sourceId);
 assert.equal(args.p_stage.plan.entries[0].id,entries[players[0].id]);
});
test('technical route requires independent gates and distinct RPC, no fallback on missing schema',async()=>{
 const technical={...configuration,technical:true};
 const cmd={op:'publish',orgId,configuration:technical};
 const live={IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED:'true'};
 const stub=(fn,args)=>({data:fn==='il_universal_manage_v1'?{role:'owner'}:args.p_config.requestId,error:null});
 const off=harness({env:live,rpc:stub});assert.equal((await off.run(cmd)).status,404);
 assert.ok(!off.calls.some(c=>c.fn==='il_universal_publish_v1'||c.fn==='il_universal_publish_technical_v1'));
 const enabled={...live,IRON_LEAGUE_UNIVERSAL_TECHNICAL_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_TECHNICAL_ENABLED:'true'};
 const ok=harness({env:enabled,rpc:stub});assert.equal((await ok.run(cmd)).status,201);
 const rpc=ok.calls.find(c=>c.fn==='il_universal_publish_technical_v1');assert.equal(rpc.args.p_config.technical,true);
 assert.ok(!ok.calls.some(c=>c.fn==='il_universal_publish_v1'));
 const missing=harness({env:enabled,rpc:(fn,args)=>fn==='il_universal_manage_v1'?stub(fn,args):{error:{code:'42883'},data:null}});
 assert.equal((await missing.run(cmd)).status,409);assert.ok(!missing.calls.some(c=>c.fn==='il_universal_publish_v1'));
});
