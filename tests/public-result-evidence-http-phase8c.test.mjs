import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as core from '../lib/public-result-evidence.mjs';
import * as http from '../lib/public-result-evidence-http.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='11111111-1111-4111-8111-111111111111';
const db='https://mrihbcbmpzenhepaglcm.supabase.co',origin='https://ironleague.com.ua',endpoint=origin+'/api/public/result-evidence';
const card={key:'season:m1',participantType:'player',a:'andrew-sm',b:'holy',goalsA:2,goalsB:1};
const env={NODE_ENV:'production',VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:db,IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY:'true',IRON_LEAGUE_PUBLIC_RESULT_EVIDENCE_ENABLED:'true'};
const raw={card,generation:'8',binding:{id,source:'submission',generation:'8',state:'ready',path:`v2/${id}.webp`,metadataReady:true}};
const url=`${db}/storage/v1/object/sign/iron-result-evidence-v2/v2/${id}.webp?token=example`;
const request=(body=JSON.stringify(card),headers={},target=endpoint)=>new Request(target,{method:'POST',headers:{origin,host:'ironleague.com.ua','content-type':'application/json',...headers},body,...(typeof body!=='string'?{duplex:'half'}:{})});
const compile=(path,modules)=>{
 const c=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});assert.equal(c.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,path);
 const m={exports:{}};runInNewContext(c.outputText,{module:m,exports:m.exports,require:n=>{const k=Object.hasOwn(modules,n)?n:n.split('/').at(-1);if(!Object.hasOwn(modules,k))throw Error('Unexpected import '+n);return modules[k];},process:{env},URL,Request,Response});return m.exports;
};
test('8C anonymous HTTP boundary canonical origin, exact route and no query, strict bounded media',()=>{
 assert.equal(http.checkPublicProofRequest(request()),200);
 for(const h of [{origin:'https://foreign.example'},{host:'foreign.example'},{'x-forwarded-proto':'http'},{'sec-fetch-site':'cross-site'}])assert.equal(http.checkPublicProofRequest(request(undefined,h)),403);
 for(const target of [endpoint+'?key=m1',origin+'/other','https://evil.example/api/public/result-evidence'])assert.equal(http.checkPublicProofRequest(request(undefined,{},target)),403);
 for(const h of [{'content-type':'text/plain'},{'content-encoding':'gzip'}])assert.equal(http.checkPublicProofRequest(request(undefined,h)),415);
 for(const length of ['0','-1','2049','NaN','9999999999999999999'])assert.equal(http.checkPublicProofRequest(request(undefined,{'content-length':length})),413);
});
test('8C public body exact card and real-byte limit; overflow cancels without reading further',async()=>{
 assert.deepEqual(await http.readPublicProofRequest(request()),{status:200,card});
 for(const body of ['', '{','null',JSON.stringify({...card,path:'x'}),JSON.stringify({...card,goalsA:'2'})])assert.equal((await http.readPublicProofRequest(request(body))).status,400);
 assert.equal((await http.readPublicProofRequest(request(undefined,{'content-length':'1'}))).status,400);
 let cancelled=0;const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(2049));},cancel(){cancelled++;}});
 assert.equal((await http.readPublicProofRequest(request(stream))).status,413);assert.equal(cancelled,1);
});
test('8C independent bounded local admission, idempotent release and no-store response',()=>{
 const acquire=http.createPublicProofAdmission(1);const release=acquire();assert.equal(typeof release,'function');assert.equal(acquire(),null);release();release();const second=acquire();assert.equal(typeof second,'function');assert.equal(acquire(),null);second();
 const h=new Headers();http.markPublicProofResponse(h);assert.match(h.get('cache-control'),/no-store/);assert.equal(h.get('referrer-policy'),'no-referrer');assert.equal(h.get('x-content-type-options'),'nosniff');
});
test('8C actual public route disabled or malformed requests never import privileged adapter; admitted exact card only',async()=>{
 let reads=0,loads=0;const make=on=>compile('app/api/public/result-evidence/route.ts',{'next/server':{NextResponse:Response},'public-result-evidence.mjs':{...core,publicResultEvidenceEnabled:()=>on},'public-result-evidence-http.mjs':http,get 'public-result-evidence-server'(){loads++;return {getPublicResultEvidence:async c=>{reads++;assert.deepEqual(c,card);return {status:'ready',url,expiresIn:120};}};}});
 assert.equal((await make(false).POST(request())).status,404);assert.equal(loads,0);
 const route=make(true);for(const r of [request(undefined,{origin:'https://evil.example'}),request('{}'),request('x'.repeat(2049))]){assert.notEqual((await route.POST(r)).status,200);assert.equal(loads,0);}
 const result=await route.POST(request());assert.equal(result.status,200);assert.match(result.headers.get('cache-control'),/no-store/);assert.deepEqual(await result.json(),{status:'ready',url,expiresIn:120});assert.equal(loads,1);assert.equal(reads,1);
});
test('8C actual server adapter reads exact RPC twice and signs exact private path once; rejects changed source',async()=>{
 for(const changed of [false,true]){
  const calls=[];let count=0;
  const admin={rpc:async(name,args)=>{calls.push(['rpc',name,args.p_key]);return {data:count++&&changed?null:raw,error:null};},storage:{from:bucket=>({createSignedUrl:async(path,ttl)=>{calls.push(['sign',bucket,path,ttl]);return {data:{signedUrl:url},error:null};}})}};
  const server=compile('lib/public-result-evidence-server.ts',{'server-only':{},'supabase-admin':{supabaseAdmin:admin},'public-result-evidence.mjs':{...core,publicResultEvidenceEnabled:()=>true}});
  assert.equal((await server.getPublicResultEvidence(card)).status,changed?'unavailable':'ready');
  assert.deepEqual(calls,[['rpc','il_public_result_read_v1',card.key],['sign','iron-result-evidence-v2',`v2/${id}.webp`,120],['rpc','il_public_result_read_v1',card.key]]);
 }
});
test('8C browser only accepts exact short-lived proof URL with canonical origin/path',()=>{
 assert.deepEqual(core.parsePublicProofResponse({status:'ready',url,expiresIn:120}),{url,expiresIn:120});
 for(const u of [url.replace(db,'https://evil.example'),url.replace('/sign/','/public/'),url.replace('v2/','untrusted/'),url+'&extra=1',url+'#fragment',url.replace(id,'not-a-uuid')])assert.equal(core.parsePublicProofResponse({status:'ready',url:u,expiresIn:120}),null);
 assert.equal(core.parsePublicProofResponse({status:'ready',url,expiresIn:999}),null);assert.equal(core.parsePublicProofResponse({status:'ready',url,expiresIn:120,path:'private'}),null);
});
test('8C public calendar/divisions gate preserves original scores and lazy dialog uses no persistent URL',()=>{
 for(const p of ['app/matches/page.tsx','components/DivisionSchedule.tsx']){const s=read(p);assert.match(s,/publicResultEvidenceEnabled\(process\.env\)/);assert.match(s,/seasonalEvidenceCard\(season,/);assert.match(s,/proofCard \? \(/);assert.match(s,/<PublicMatchEvidence card=\{proofCard\}/);}
 const ui=read('components/PublicMatchEvidence.tsx');assert.equal((ui.match(/\bfetch\(/g)||[]).length,1);assert.match(ui,/async function load\(/);assert.match(ui,/onClick=\{\(\)=>open\(\)\}/);assert.match(ui,/if\(entries.length===1\)void load\(entries\[0\]\)/);assert.match(ui,/body:JSON.stringify\(entry.card\)/);assert.match(ui,/credentials:'omit'/);assert.match(ui,/referrerPolicy="no-referrer"/);assert.match(ui,/controller\.abort|current\?\.abort/);assert.match(ui,/storedView\?\.identity===identity/);assert.doesNotMatch(ui,/localStorage|sessionStorage|next\/image/);
 const player=read('components/player-account/PlayerResultV2.tsx');assert.match(player,/Після підтвердження скриншот може бути доступний усім відвідувачам/);assert.doesNotMatch(player,/\{item\.key\} ·/);
});
test('8C individual public competition cards and bracket details bind real rows, not aggregate scores',()=>{
 const files=['components/EuropeanCupCalendar.tsx','components/DivisionCupPlayoffBracket.tsx','components/AssociationCupMatches.tsx','app/tournaments/european-super-cup/page.tsx','app/tournaments/qualification/page.tsx','components/EuropeanPlayoffBracket.tsx','components/CoopCupPlayoffBracket.tsx'];
 for(const p of files){const s=read(p);assert.match(s,/publicResultEvidenceEnabled\(process\.env\)/,p);assert.match(s,/seasonalEvidenceCard\(season,\{\.\.\.match,participant_type:/,p);assert.match(s,/Public(?:Match|Series)Evidence/,p);}
 const i=read('app/interseason/[slug]/page.tsx');assert.match(i,/interseasonEvidenceCard\(tournament,\{\.\.\.game,tournament_id:tournament.id\}\)/);assert.match(i,/for\(const game of \[\.\.\.data.games\]/);assert.match(i,/evidenceByTie.get\(node.id\)/);assert.ok(i.indexOf('preparePublishedInterseasonView(tournament')<i.indexOf('interseasonEvidenceCard(tournament'));
 const a=read('components/AssociationCupPlayoffBracket.tsx'),m=read('components/AssociationCupMatches.tsx');assert.match(a,/#association-series-/);assert.match(m,/id=\{`association-series-\$\{item.seriesId\}`\}/);
});
test('8C cabinet clear result colours and division round label, without changing results or progress',()=>{
 const c=read('components/player-account/PlayerCabinetMatches.tsx');assert.match(c,/first\.competitionKey\.split\(':'\)\[2\]==='division'/);assert.match(c,/outcome==='win'\?'text-emerald-300':outcome==='loss'\?'text-red-300'/);assert.match(c,/Перемога.*Поразка.*Нічия/);
 const v=read('components/player-account/PlayerResultV2.tsx');assert.match(v,/item.state==='approved'\?'text-emerald-300':item.state==='rejected'\?'text-red-300'/);
});
