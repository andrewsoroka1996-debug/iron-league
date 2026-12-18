// Requires installed repo TypeScript. Actual route source, mock auth/RPC only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import ts from 'typescript';
import * as adminPolicy from '../lib/admin-access-policy.ts';
import * as identity from '../lib/discord-identity-provider-id.ts';
import * as official from '../lib/universal-official-stage.mjs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED:'true'};
const orgId=randomUUID(),tournamentId=randomUUID(),userId=randomUUID(),discord='123456789012345678';
const playerIds=['one','two','three','four'];
const seed=prepareUniversalConstructor({requestId:tournamentId,title:'Cup',name:'Stage',playerIds,rules:{version:1,format:'single_elimination',participantCount:4,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true}},orgId,playerIds);
const stageId=seed.stage.plan.stageId,scope={orgId,tournamentId,stageId};
const raw={organizationId:orgId,tournamentId,stageId,status:'published',revision:1,tournamentStatus:'published',tournamentRevision:1,configuration:seed.configuration,entries:seed.stage.plan.entries,nodes:seed.stage.nodes,finalSummary:null,allStagesCompleted:false,reverts:[]};
const command={id:randomUUID(),expectedRevision:1,kind:'result',nodeKey:'r1-p1',number:1,result:{status:'played',goalsA:2,goalsB:1,decider:null,winnerSide:'A'}};
const req={...scope,op:'apply',page:0,command,tournamentRevision:1};
const source=readFileSync(new URL('../app/api/universal-stage/route.ts',import.meta.url),'utf8');
const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
function harness(opts={}){
 const calls=[];
 const modules={
  'next/server':{NextResponse:{json:(data,{status,headers})=>({data,status,headers:new Headers(headers)})}},
  'admin-access-policy':adminPolicy,'discord-identity-provider-id':identity,'universal-official-stage.mjs':official,
  'player-session-server':{createRequestSession:()=>{calls.push('session');return opts.noSession?null:{client:{auth:{getUser:async()=>{calls.push('getUser');return {data:{user:opts.noUser?null:{id:userId,identities:opts.identities??[{provider:'discord',id:discord}]}},error:null};}}},applyAuthCookies:()=>calls.push('cookie')};}},
  'supabase-admin':{supabaseAdmin:{rpc:async(fn,args)=>{calls.push({fn,args});if(opts.rpc)return opts.rpc(fn,args);return fn==='il_universal_stage_read_v1'?{data:raw,error:null}:{data:{receipt:true,stageRevision:2,tournamentRevision:2},error:null};}}}
 };
 const cjs={exports:{}};
 runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{const key=n.split('/').at(-1);assert.ok(Object.hasOwn(modules,n)||Object.hasOwn(modules,key),n);return modules[n]??modules[key];},process:{env:{...env,...opts.env}},URL,TextDecoder,Headers,JSON});
 const run=(body,headers={})=>cjs.exports.POST(new Request('https://ironleague.com.ua/api/universal-stage',{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua','content-type':'application/json',...headers},body:JSON.stringify(body)}));
 return {run,calls};
}
test('official route gated before session; rejects foreign origin',async()=>{
 for(const [opts,headers,expected] of [[{env:{IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED:'false'}},{},404],[{},{origin:'https://evil.test'},403]]){
  const h=harness(opts);assert.equal((await h.run(req,headers)).status,expected);assert.deepEqual(h.calls,[]);
 }
});
test('unauthenticated, duplicate identity and injected delta denied without RPC',async()=>{
 for(const [opts,body,expected] of [[{noUser:true},req,403],[{identities:[{provider:'discord',id:discord},{provider:'discord',id:'223456789012345678'}]},req,403],[{}, {...req,changes:[]},400]]){
  const h=harness(opts);assert.equal((await h.run(body)).status,expected);assert.ok(!h.calls.some(c=>typeof c==='object'));
 }
});
test('preview is read only, apply sends computed delta and verified actor',async()=>{
 const a=harness();const preview=await a.run({...req,op:'preview'});assert.equal(preview.status,200);assert.ok(preview.data.preview);assert.equal(a.calls.filter(c=>typeof c==='object').length,1);
 const b=harness();const saved=await b.run(req);assert.equal(saved.status,200);assert.equal(saved.data.receipt.receipt,true);
 const [read,write]=b.calls.filter(c=>typeof c==='object');assert.equal(read.fn,'il_universal_stage_read_v1');assert.equal(write.fn,'il_universal_stage_apply_v1');
 assert.equal(write.args.p_user,userId);assert.equal(write.args.p_discord,discord);assert.deepEqual(write.args.p_changes,official.planOfficialCommand(raw,req).changes);
 assert.match(saved.headers.get('cache-control'),/no-store/);
});
test('stale and cross-organization denial do not write, receipt retry skips mutation',async()=>{
 const stale=harness();assert.equal((await stale.run({...req,tournamentRevision:2})).status,409);assert.equal(stale.calls.filter(c=>typeof c==='object').length,1);
 const denied=harness({rpc:()=>({data:null,error:{code:'42501'}})});assert.equal((await denied.run(req)).status,403);assert.equal(denied.calls.filter(c=>typeof c==='object').length,1);
 const retry=harness({rpc:()=>({data:{receipt:true,stageRevision:2,tournamentRevision:2},error:null})});assert.equal((await retry.run(req)).status,200);assert.equal(retry.calls.filter(c=>typeof c==='object').length,1);
});
