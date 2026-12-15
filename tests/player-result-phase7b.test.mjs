import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as contract from '../lib/player-result-v2-contract.mjs';
import * as service from '../lib/player-result-request-v2.mjs';
import * as http from '../lib/player-account-request-policy.ts';
import * as session from '../lib/player-session-policy.ts';
import * as adminPolicy from '../lib/player-image-admin-policy.mjs';
import * as cabinet from '../lib/player-cabinet-interseason.mjs';
import * as resultGate from '../lib/interseason-result-contract.mjs';
import * as publicEvidence from '../lib/public-result-evidence.mjs';
import * as planner from '../lib/interseason-result-plan.mjs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {createImageAdmission} from '../lib/player-image-admission.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const clone=v=>JSON.parse(JSON.stringify(v));
const id='00000000-0000-4000-8000-000000000001',tid='00000000-0000-4000-8000-000000000002';
const actor={playerId:'p-1',userId:'10000000-0000-4000-8000-000000000001',discordId:'123456789012345678'};
const admin={userId:'20000000-0000-4000-8000-000000000001',discordId:'223456789012345678'};
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_PLAYER_CABINET_ENABLED:'true',IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true',IRON_LEAGUE_PLAYER_RESULT_WRITES_ENABLED:'true',IRON_LEAGUE_PLAYER_RESULT_V2_SCHEMA_READY:'true',IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true'};
const cloneModule=(path,modules,globals={})=>{
 const compiled=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,path);
 const cjs={exports:{}};runInNewContext(compiled.outputText,{module:cjs,exports:cjs.exports,require:n=>{const key=Object.hasOwn(modules,n)?n:n.split('/').at(-1);if(!Object.hasOwn(modules,key))throw Error('Unexpected import: '+n);return modules[key];},URL,FormData,File,...globals});return cjs.exports;
};
const gate=cloneModule('lib/player-result-v2-gate.ts',{'player-account-request-policy':http,'player-cabinet-interseason.mjs':cabinet,'player-result-request-v2.mjs':service,'interseason-result-contract.mjs':resultGate,'player-result-v2-contract.mjs':contract,'public-result-evidence.mjs':publicEvidence});
test('7B source fence enabled and exact independent rollout gates',()=>{
 assert.equal(gate.resultV2Enabled(env),true);assert.equal(gate.resultV2Enabled(env,true,true),true);
 assert.equal(gate.resultV2Enabled(env,false,true),false);assert.equal(gate.resultV2Enabled(env,true,false),false);assert.equal(gate.resultV2Enabled({}),false);
 for(const key of ['PLAYER_ACCOUNTS_ENABLED','IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED','IRON_LEAGUE_PLAYER_CABINET_ENABLED','IRON_LEAGUE_ADMIN_DISCORD_REQUIRED','IRON_LEAGUE_PLAYER_RESULT_WRITES_ENABLED','IRON_LEAGUE_PLAYER_RESULT_V2_SCHEMA_READY','IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY'])for(const value of [undefined,'false','TRUE'])assert.equal(gate.resultV2Enabled({...env,[key]:value}),false,key);
 for(const change of [{NODE_ENV:'development'},{VERCEL_ENV:'preview'},{IRON_LEAGUE_E2E_TEST_ONLY:'true'},{IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED:'true'},{NEXT_PUBLIC_SUPABASE_URL:'https://bad.example'}])assert.equal(gate.resultV2Enabled({...env,...change}),false);
 assert.equal(gate.resultTargetEnabled({...env,IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'false'},'season:m1'),true);assert.equal(gate.resultTargetEnabled({...env,IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'false'},`interseason:${tid}:U1-1:1`),false);
});
test('7B exact owner/admin command shape, no client actor, paths, score or plan on decision',()=>{
 for(const c of [{mode:'snapshot',key:'season:m1'},{mode:'history'},{mode:'inspect',id},{mode:'cancel',id},{mode:'evidence',id}])assert.deepEqual(contract.parseOwnerResultCommand(c),c);
 for(const c of [{mode:'list',filter:'pending'},{mode:'inspect',id},{mode:'evidence',id},{mode:'approve',id},{mode:'reject',id,reason:'Неправильний рахунок'},{mode:'cancel',id,reason:'Незавершене подання'}])assert.deepEqual(contract.parseAdminResultCommand(c),c);
 for(const patch of [{actor},{playerId:'p-2'},{path:'forged'},{goalsA:99},{plan:{}},{password:'x'},{generation:'0'}]){assert.equal(contract.parseAdminResultCommand({mode:'approve',id,...patch}),null);assert.equal(contract.parseOwnerResultCommand({mode:'inspect',id,...patch}),null);}
 assert.equal(contract.parseAdminResultCommand({mode:'reject',id,reason:'   '}),null);assert.equal(contract.parseOwnerResultCommand({mode:'approve',id}),null);assert.equal(contract.parseOwnerResultCommand({mode:'snapshot',key:'season:../../bad'}),null);
});
test('7B real cabinet card key excludes archived, closed, phantom and wrong orientation',()=>{
 const game={source:'season',season:4,status:'scheduled',matchId:'m1',home:true,opponentId:'p-2'};
 assert.equal(contract.resultCardKey(game),'season:m1');for(const change of [{season:3},{status:'closed_unplayed'},{status:'finished'},{source:'team'},{matchId:'../bad'}])assert.equal(contract.resultCardKey({...game,...change}),null);
 const t={key:'season:m1',generation:'9007199254740993',playerA:'p-1',playerB:'p-2',pending:false,busy:false,previousId:null,ownReservedId:null};assert.equal(contract.resultSnapshotMatches(t,game,'p-1'),true);assert.equal(contract.resultSnapshotMatches(t,{...game,home:false},'p-1'),false);assert.equal(contract.resultSnapshotMatches({...t,playerB:'p-3'},game,'p-1'),false);
 const g={source:'interseason',status:'scheduled',matchId:`${tid}:U1-1:2`,competitionKey:`interseason:${tid}`,seriesId:'U1-1',leg:2};assert.equal(contract.resultCardKey(g),`interseason:${tid}:U1-1:2`);assert.equal(contract.resultCardKey({...g,leg:1}),null);
});
function request(path,body,headers={}){const url='https://ironleague.com.ua'+path;const req=new Request(url,{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua',...(body instanceof FormData?{}:{'content-type':'application/json'}),...headers},body:body instanceof FormData?body:JSON.stringify(body)});Object.defineProperty(req,'nextUrl',{value:new URL(url)});return req;}
function routeHarness(kind,{enabled=false,access='owner',allowed=true,password=true,busy=false,dispatch}={}){
 const calls=[],acquire=createImageAdmission();const modules={'next/server':{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},'player-result-v2-gate':{resultV2Enabled:()=>enabled},'player-account-request-policy':{...http,readAccountJson:async(...a)=>{calls.push('json');return http.readAccountJson(...a);},readAccountForm:async(...a)=>{calls.push('form');return http.readAccountForm(...a);}},'player-result-request-v2.mjs':service,'player-result-v2-contract.mjs':contract,'player-session-policy':session,'player-image-admission.mjs':{createImageAdmission:()=>u=>{calls.push('admission');return busy?null:acquire(u);}},'player-account-ownership-server':{checkPlayerOwnershipForRequest:async()=>{calls.push('owner');return {decision:access,authUserId:actor.userId,verifiedDiscordId:actor.discordId,applyAuthCookies(){calls.push('cookies');}};}},'player-account-admin-access-server':{withPlayerAccountAdminDiscordGuard:async(req,fn)=>{calls.push('discord');return allowed?fn(admin):Response.json({error:'Denied'},{status:403});}},'admin-password-server':{adminPasswordMatches:()=>{calls.push('password');return password;}},'player-image-admin-policy.mjs':adminPolicy,'player-result-v2-server':{dispatchOwnerResultV2:async(a,c)=>{calls.push('dispatch');assert.deepEqual(clone(a),actor);return dispatch?dispatch(c):{status:'ready'};},dispatchAdminResultV2:async(a,c)=>{calls.push('dispatch');assert.deepEqual(clone(a),admin);return dispatch?dispatch(c):{status:'ready'};}}};
 return {route:cloneModule(`app/api/${kind}/result-submissions/route.ts`.replace('admin/result-submissions','admin/player-result-submissions'),modules,{process:{env}}),calls,acquire};
}
test('7B actual owner route source, origin, exact owner and admission before body; retired GET',async()=>{
 const path='/api/player-account/result-submissions?playerId=p-1';
 for(const [opts,h,url,status,calls] of [[{},{},path,404,[]],[{enabled:true},{origin:'https://evil.example'},path,403,[]],[{enabled:true},{},path+'&playerId=p-2',400,[]],[{enabled:true,access:'forbidden'},{},path,403,['owner','cookies']],[{enabled:true,busy:true},{},path,429,['owner','admission','cookies']]]){const f=routeHarness('player-account',opts),req=request(url,{mode:'history'},h),r=await f.route.POST(req);assert.equal(r.status,status);assert.equal(req.bodyUsed,false);assert.deepEqual(f.calls,calls);assert.equal(r.headers.get('cache-control'),'private, no-store');}
 const f=routeHarness('player-account',{enabled:true});assert.equal((await f.route.GET()).status,404);assert.equal((await f.route.POST(request(path,{mode:'history'}))).status,200);assert.deepEqual(f.calls,['owner','admission','json','dispatch','cookies']);const release=f.acquire(actor.userId);assert.equal(typeof release,'function');release();
});
test('7B actual owner multipart one game and bounded bytes; rejects extra fields before dispatch',async()=>{
 const path='/api/player-account/result-submissions?playerId=p-1';const draft={key:'season:m1',generation:'0',playerA:'p-1',playerB:'p-2',goalsA:3,goalsB:1,previousId:null,reason:'Скриншот не зберігся після матчу'};
 const form=new FormData();form.set('draft',JSON.stringify(draft));let f=routeHarness('player-account',{enabled:true,dispatch:c=>{assert.equal(c.mode,'submit');assert.deepEqual(clone(c.draft),draft);return {status:'pending',receiptId:id};}});assert.equal((await f.route.POST(request(path,form))).status,200);
 const bad=new FormData();bad.set('draft',JSON.stringify(draft));bad.set('actor','evil');f=routeHarness('player-account',{enabled:true});assert.equal((await f.route.POST(request(path,bad))).status,400);assert.ok(!f.calls.includes('dispatch'));
});
test('7B actual admin route gate, origin, Discord and password before body; no query password',async()=>{
 const path='/api/admin/player-result-submissions',head={'x-admin-password-encoded':'secret'};
 for(const [opts,h,url,status,calls] of [[{},head,path,404,[]],[{enabled:true},{...head,origin:'https://evil.example'},path,403,[]],[{enabled:true},head,path+'?password=x',400,[]],[{enabled:true,allowed:false},head,path,403,['discord']],[{enabled:true,password:false},head,path,401,['discord','password']],[{enabled:true,busy:true},head,path,429,['discord','password','admission']]]){const f=routeHarness('admin',opts),req=request(url,{mode:'list',filter:'pending'},h);assert.equal((await f.route.POST(req)).status,status);assert.equal(req.bodyUsed,false);assert.deepEqual(f.calls,calls);}
 const f=routeHarness('admin',{enabled:true,dispatch:c=>{assert.deepEqual(clone(c),{mode:'approve',id});return {status:'ready'};}});assert.equal((await f.route.POST(request(path,{mode:'approve',id},head))).status,200);assert.deepEqual(f.calls,['discord','password','admission','json','dispatch']);const release=f.acquire(admin.userId);assert.equal(typeof release,'function');release();
});
const baseRow={id,target_key:'season:m1',generation:'0',player_id:actor.playerId,auth_user_id:actor.userId,discord_id:actor.discordId,player_a:'p-1',player_b:'p-2',goals_a:3,goals_b:1,state:'pending',previous_id:null,evidence_path:null,no_evidence_reason:'Скриншот не зберігся після матчу',decision_reason:null,created_at:'2026-12-09T12:00:00Z',submitted_at:'2026-12-09T12:00:01Z'};
function serverHarness({row=baseRow,snapshot=null,decision='success',foreignDecision=false,signUrl,returnedRows=null}={}){
 let current={...row};const calls=[];const rpc=async(n,args)=>{calls.push([n,clone(args)]);if(n==='il_result_request_read_v2')return {data:returnedRows??[{...current}],error:null};if(n==='il_interseason_snapshot_v1')return {data:snapshot,error:null};if(n==='il_public_result_decide_v1'){
  if(decision==='failure')return {data:null,error:{code:'40001'}};
  current={...current,state:args.p_action==='approve'?'approved':args.p_action==='reject'?'rejected':'cancelled',decided_by:foreignDecision?actor.userId:admin.userId,decided_discord_id:admin.discordId,decision_reason:args.p_reason};return decision==='lost'?{data:null,error:{code:'network'}}:{data:current,error:null};}throw Error('Unexpected RPC');};
 const db={rpc,from:table=>{assert.equal(table,'il_interseason_tournaments');return {select:()=>({eq:(k,v)=>{assert.equal(k,'id');assert.equal(v,tid);return {maybeSingle:async()=>({data:{id:tid,slug:'winter-cup',revision:0,status:'active',kind:'double_elimination'},error:null})};}})};},storage:{from:bucket=>({createSignedUrl:async(path,seconds)=>{calls.push(['sign',bucket,path,seconds]);return {data:{signedUrl:signUrl??`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/sign/${bucket}/${path}?token=abc`},error:null};}})}};
 const mod=cloneModule('lib/player-result-v2-server.ts',{'server-only':{},sharp:()=>{},'supabase-admin':{supabaseAdmin:db},'player-result-request-v2.mjs':service,'player-result-v2-contract.mjs':contract,'player-result-v2-gate':gate,'interseason-result-plan.mjs':planner},{process:{env}});return {mod,calls};
}
test('7B actual owner history exact actor, bounded result and private proof only exact confirmed path',async()=>{
 const r={...baseRow,evidence_path:`v2/${id}.webp`,no_evidence_reason:null,evidence_ready:true};let f=serverHarness({row:r});const h=await f.mod.dispatchOwnerResultV2(actor,{mode:'history'});assert.equal(h.status,'history');assert.equal(h.items.length,1);assert.equal(h.items[0].evidenceConfirmed,true);assert.ok(!JSON.stringify(h).includes(actor.userId)&&!JSON.stringify(h).includes(actor.discordId)&&!JSON.stringify(h).includes('evidence_path'));
 assert.equal(f.calls[0][1].p_scope,'player');assert.equal(f.calls[0][1].p_player,actor.playerId);assert.equal(f.calls[0][1].p_user,actor.userId);
 const proof=await f.mod.dispatchOwnerResultV2(actor,{mode:'evidence',id});assert.equal(proof.status,'evidence');assert.deepEqual(f.calls.at(-1),['sign',service.RESULT_EVIDENCE_BUCKET,`v2/${id}.webp`,120]);
 f=serverHarness({row:{...r,auth_user_id:admin.userId}});await assert.rejects(f.mod.dispatchOwnerResultV2(actor,{mode:'evidence',id}));assert.ok(!f.calls.some(c=>c[0]==='sign'));
 f=serverHarness({row:{...r,evidence_ready:false}});assert.equal((await f.mod.dispatchOwnerResultV2(actor,{mode:'evidence',id})).status,'unavailable');assert.ok(!f.calls.some(c=>c[0]==='sign'));
 f=serverHarness({row:r,signUrl:'https://evil.example/forged'});assert.equal((await f.mod.dispatchOwnerResultV2(actor,{mode:'evidence',id})).status,'unavailable');
});
test('7B actual admin season approval uses exact immutable row and actor; lost decision inspects once, never repeats',async()=>{
 for(const [decision,foreign,expected] of [['success',false,'ready'],['lost',false,'ready'],['failure',false,'uncertain'],['lost',true,'uncertain']]){const f=serverHarness({decision,foreignDecision:foreign});const result=await f.mod.dispatchAdminResultV2(admin,{mode:'approve',id});assert.equal(result.status,expected);const writes=f.calls.filter(x=>x[0]==='il_public_result_decide_v1');assert.equal(writes.length,1);assert.deepEqual(writes[0][1],{p_id:id,p_action:'approve',p_reason:null,p_user:admin.userId,p_discord:admin.discordId,p_slug:null,p_expected_revision:null,p_expected_snapshot:null,p_plan:null});assert.equal(f.calls.filter(x=>x[0]==='il_result_request_read_v2').length,decision==='success'?1:2);}
 const stale=serverHarness({row:{...baseRow,state:'amended'}});assert.equal((await stale.mod.dispatchAdminResultV2(admin,{mode:'approve',id})).status,'conflict');assert.equal(stale.calls.length,1);
});
function eventFixture(){let i=0;const pairs=Array.from({length:32},()=>[`p-${++i}`,`p-${++i}`]);const b=buildInterseasonBracket({participantCount:64,firstRoundPairs:pairs});const source=(s,side)=>({[`source_${side}_kind`]:s.kind,[`source_${side}_player_id`]:s.playerId||null,[`source_${side}_tie_key`]:s.tieId||null});return {tournament:{id:tid,slug:'winter-cup',revision:0,participant_count:64,kind:'double_elimination',status:'active'},participants:b.participantIds.map(id=>({player_id:id,display_name_snapshot:id})),ties:b.nodes.map(n=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,...source(n.sourceA,'a'),...source(n.sourceB,'b')})),games:b.nodes.filter(n=>n.round===1&&n.bracket==='U').flatMap(n=>[1,2].map(leg=>({tie_key:n.id,leg_number:leg,player_a_id:leg===1?n.sourceA.playerId:n.sourceB.playerId,player_b_id:leg===1?n.sourceB.playerId:n.sourceA.playerId,goals_a:null,goals_b:null,status:'scheduled'})))};}
test('7B actual interseason approval derives trusted plan with exact game/score; drawn completed aggregate blocked',async()=>{
 let s=eventFixture();let r={...baseRow,target_key:`interseason:${tid}:U1-1:1`};let f=serverHarness({row:r,snapshot:s});assert.equal((await f.mod.dispatchAdminResultV2(admin,{mode:'approve',id})).status,'ready');const a=f.calls.find(c=>c[0]==='il_public_result_decide_v1')[1];assert.deepEqual(a.p_expected_snapshot,s);assert.deepEqual(a.p_plan,planner.planOfficialInterseasonResult(s,{kind:'approve-game',tieKey:'U1-1',legNumber:1,playerA:'p-1',playerB:'p-2',goalsA:3,goalsB:1}));
 s=eventFixture();Object.assign(s.games[1],{status:'approved',goals_a:3,goals_b:1});f=serverHarness({row:r,snapshot:s});assert.equal((await f.mod.dispatchAdminResultV2(admin,{mode:'approve',id})).status,'conflict');assert.ok(!f.calls.some(c=>c[0]==='il_public_result_decide_v1'));
});
test('7B review SQL blocked, exact source/author/plan before official mutation; no storage DML or grants',()=>{
 const f=read('sql/REVIEW-ONLY-player-results-phase7b-forward.sql'),r=read('sql/REVIEW-ONLY-player-results-phase7b-reverse.sql');for(const s of [f,r]){assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('LOCK TABLE'));assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/\bCOMMIT\s*;|GRANT EXECUTE|(?:INSERT INTO|UPDATE|DELETE FROM)\s+storage\./i);}
 const d=f.split('CREATE FUNCTION public.il_result_request_decide_v2')[1];assert.ok(d.indexOf('il_result_owner_v2')<d.indexOf('il_result_target_v2'));assert.ok(d.indexOf('il_result_target_v2')<d.indexOf('FOR UPDATE'));assert.ok(d.indexOf("SET state='approved'")<d.indexOf('UPDATE public.matches'));assert.match(d,/v_game->>'goals_a',v_game->>'goals_b'/);assert.match(d,/r.goals_a::text,r.goals_b::text/);assert.match(d,/state='reserved' AND previous_id=r.id/);assert.match(f,/md5\(p.prosrc\)='bddcef53c745e528f810fdbc6f107a72'/);assert.match(r,/Nonempty results\/evidence/);
});
test('7B new private forms are mounted only behind verified server gate and admin menu; manual writers remain separate',()=>{
 const account=read('app/account/page.tsx'),home=read('components/player-account/PlayerCabinetHome.tsx'),match=read('components/player-account/PlayerCabinetMatches.tsx'),ui=read('components/player-account/PlayerResultV2.tsx'),adminPage=read('app/admin/player-result-submissions/page.tsx'),adminMenu=read('components/admin/AdminWorkspace.tsx');assert.ok(account.indexOf('state.kind === "linked" && playerCabinetEnabled')<account.indexOf('resultsEnabled={resultV2Enabled'));assert.match(home,/resultsEnabled\?<><PlayerResultHistoryV2/);assert.match(match,/!resultsOnly&&resultPlayerId&&nickname/);assert.match(match,/g.source==='season'\|\|interseasonSubmissionEnabled/);assert.match(ui,/for\(const game of eligible\)\{if\(!await send\(game,editors\[resultCardKey\(game\)!\]\)\)break/);assert.doesNotMatch(ui,/localStorage|sessionStorage|\.rpc\(|supabaseAdmin/);assert.match(adminPage,/await requireAdminPage\(true, "\/admin\/player-result-submissions"\)/);assert.match(adminMenu,/results: resultV2Enabled\(process\.env\)/);assert.match(read('components/admin/admin-navigation.ts'),/id: 'results', href: '\/admin\/player-result-submissions'/);
 for(const file of ['app/api/admin/match/route.ts','app/api/admin/result/route.ts','app/api/admin/interseason-results/route.ts'])assert.doesNotMatch(read(file),/il_result_request_decide_v2/);
});

test('14C.1A admin historical read accepts explicitly removed author pair, not active or malformed identities',async()=>{
 const archived={...baseRow,state:'approved',auth_user_id:null,discord_id:null};
 for(const state of ['approved','rejected','amended','superseded','cancelled']){
  const row={...archived,state};const f=serverHarness({row});
  const h=await f.mod.dispatchAdminResultV2(admin,{mode:'list',filter:'history'});
  assert.equal(h.status,'history');assert.equal(h.items[0].state,state);assert.equal(h.items[0].authorPlayerId,actor.playerId);
  assert.ok(!JSON.stringify(h).includes('auth_user_id')&&!JSON.stringify(h).includes('discord_id'));
  const inspect=await f.mod.dispatchAdminResultV2(admin,{mode:'inspect',id});assert.equal(inspect.status,'ready');
  const write=await f.mod.dispatchAdminResultV2(admin,{mode:'approve',id});assert.equal(write.status,'conflict');
  assert.ok(!f.calls.some(c=>c[0]==='il_public_result_decide_v1'));
 }
 for(const change of [{state:'pending'},{state:'reserved'},{auth_user_id:actor.userId},{discord_id:actor.discordId},{auth_user_id:undefined},{discord_id:undefined},{player_id:'p-3'},{goals_a:100},{evidence_path:'wrong'},{state:'unknown'},{created_at:'invalid'}]){
  const f=serverHarness({row:{...archived,...change}});await assert.rejects(f.mod.dispatchAdminResultV2(admin,{mode:'inspect',id}));assert.ok(!f.calls.some(c=>c[0]==='il_public_result_decide_v1'));
 }
 const mixed=serverHarness({returnedRows:[{...baseRow,state:'approved'}, {...archived,id:'00000000-0000-4000-8000-000000000003'}]});
 assert.equal((await mixed.mod.dispatchAdminResultV2(admin,{mode:'list',filter:'history'})).items.length,2);
});
test('14C.1A removed author is never accepted by owner reads, even after re-registration; approved evidence stays exact',async()=>{
 const row={...baseRow,state:'approved',auth_user_id:null,discord_id:null,evidence_path:`v2/${id}.webp`,no_evidence_reason:null,evidence_ready:true};
 const f=serverHarness({row});
 await assert.rejects(f.mod.dispatchOwnerResultV2(actor,{mode:'history'}));
 await assert.rejects(f.mod.dispatchOwnerResultV2({...actor,userId:admin.userId},{mode:'evidence',id}));
 assert.ok(!f.calls.some(c=>c[0]==='sign'));
 assert.equal(service.projectOwnResultReceipt(row,{playerId:actor.playerId,userId:null,discordId:null}),null);
 assert.equal((await f.mod.dispatchAdminResultV2(admin,{mode:'evidence',id})).status,'evidence');
 assert.deepEqual(f.calls.at(-1),['sign',service.RESULT_EVIDENCE_BUCKET,`v2/${id}.webp`,120]);
 const unavailable=serverHarness({row:{...row,evidence_ready:false}});
 assert.equal((await unavailable.mod.dispatchAdminResultV2(admin,{mode:'evidence',id})).status,'unavailable');
 assert.ok(!unavailable.calls.some(c=>c[0]==='sign'));
});

// Review-only 14C extension: erasure is not exposed by this reader.
test('14C archived scrubbed result retains score, never signs removed evidence or exposes notes',async()=>{
 const row={...baseRow,state:'rejected',author_removed:true,auth_user_id:null,discord_id:null,evidence_path:null,evidence_sha256:null,evidence_bytes:null,evidence_ready:false,no_evidence_reason:null,match_comment:null,decision_reason:null};
 const f=serverHarness({row});const h=await f.mod.dispatchAdminResultV2(admin,{mode:'list',filter:'history'});
 assert.equal(h.items[0].goalsA,row.goals_a);assert.equal(h.items[0].goalsB,row.goals_b);assert.equal(h.items[0].evidenceConfirmed,false);assert.equal(h.items[0].reason,null);
 assert.equal((await f.mod.dispatchAdminResultV2(admin,{mode:'evidence',id})).status,'unavailable');assert.ok(!f.calls.some(c=>c[0]==='sign'));
 assert.equal(service.projectOwnResultReceipt(row,actor),null);
 for(const change of [{state:'pending'},{author_removed:false},{auth_user_id:actor.userId},{no_evidence_reason:'private text'},{match_comment:'private text'},{decision_reason:'private text'},{evidence_ready:true},{evidence_sha256:'a'.repeat(64)},{evidence_bytes:100},{evidence_path:`v2/${id}.webp`}])assert.equal(service.projectAdminResultReceipt({...row,...change}),null,JSON.stringify(change));
 const retained={...row,state:'approved',evidence_path:`v2/${id}.webp`,evidence_sha256:'a'.repeat(64),evidence_bytes:100,evidence_ready:true};
 const r=serverHarness({row:retained});assert.equal((await r.mod.dispatchAdminResultV2(admin,{mode:'evidence',id})).status,'evidence');
 assert.equal(service.projectAdminResultReceipt({...baseRow,author_removed:true}),null);
});
