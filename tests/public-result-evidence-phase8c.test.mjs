import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicResultEvidenceEnabled,parsePublicResultCard,seasonalEvidenceCard,interseasonEvidenceCard,projectCurrentProof,readPublicResultProof,proofGeneration,PUBLIC_RESULT_EVIDENCE_IMPLEMENTED} from '../lib/public-result-evidence.mjs';
const id='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const base='https://mrihbcbmpzenhepaglcm.supabase.co';
const card={key:'season:match-1',participantType:'player',a:'andrew-sm',b:'holy',goalsA:2,goalsB:1};
const proof=(generation='8',source='submission',pid=id)=>({card:{...card},generation,binding:{id:pid,source,generation,state:'ready',path:`${source==='submission'?'v2':'manual'}/${pid}.webp`,metadataReady:true}});
const url=path=>`${base}/storage/v1/object/sign/iron-result-evidence-v2/${path}?token=test-token`;
test('8C independent production read fence, no viewer account required',()=>{
 const env={NODE_ENV:'production',VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:base,IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY:'true',IRON_LEAGUE_PUBLIC_RESULT_EVIDENCE_ENABLED:'true'};
 assert.equal(PUBLIC_RESULT_EVIDENCE_IMPLEMENTED,true); assert.equal(publicResultEvidenceEnabled(env),true); assert.equal(publicResultEvidenceEnabled(env,false),false); assert.equal(publicResultEvidenceEnabled({}),false);
 for(const [k,v] of Object.entries(env))assert.equal(publicResultEvidenceEnabled({...env,[k]:v==='true'?'false':'bad'}),false,k);
 for(const k of ['IRON_LEAGUE_E2E_TEST_ONLY','IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED'])assert.equal(publicResultEvidenceEnabled({...env,[k]:'true'}),false);
});
test('8C exact card rejects forged path, aggregate, malformed key, orientation and non-integer scores',()=>{
 assert.deepEqual(parsePublicResultCard(card),card);
 for(const v of [{...card,path:'v2/x'},{...card,key:'season:x:y'},{...card,key:'historical:1'},{...card,a:card.b},{...card,goalsA:1.5},{...card,goalsB:-1},{...card,goalsA:'2'},{...card,a:'a\n'},{...card,key:`interseason:${id}:U1-1:3`}])assert.equal(parsePublicResultCard(v),null);
});
test('8C season-four official real personal and Co-op matches; archived/unfinished excluded',()=>{
 const r={id:'match-1',participant_type:'player',competition:'division',home_id:card.a,away_id:card.b,home_goals:2,away_goals:1,status:'finished'};
 assert.deepEqual(seasonalEvidenceCard(4,r),card);
 for(const s of [1,2,3,5])assert.equal(seasonalEvidenceCard(s,r),null);
 for(const status of ['scheduled','closed_unplayed','other'])assert.equal(seasonalEvidenceCard(4,{...r,status}),null);
 assert.equal(seasonalEvidenceCard(4,{...r,home_goals:null}),null);
 assert.equal(seasonalEvidenceCard(4,{...r,participant_type:'team'}),null);
 assert.equal(seasonalEvidenceCard(4,{...r,participant_type:'team',competition:'iron-coop-cup',home_id:'Coop_1',away_id:'Coop_2'}).participantType,'team');
});
test('8C separate interseason legs with official reversed orientation and no phantom BYE/historical',()=>{
 const t={id,kind:'double_elimination',status:'completed'},r={tournament_id:id,tie_key:'U1-1',leg_number:1,player_a_id:card.a,player_b_id:card.b,goals_a:2,goals_b:1,status:'approved'};
 const a=interseasonEvidenceCard(t,r),b=interseasonEvidenceCard(t,{...r,leg_number:2,player_a_id:card.b,player_b_id:card.a});
 assert.notEqual(a.key,b.key); assert.equal(b.a,card.b);
 for(const bad of [{...r,tournament_id:other},{...r,status:'scheduled'},{...r,status:'bye'},{...r,leg_number:3}])assert.equal(interseasonEvidenceCard(t,bad),null);
 assert.equal(interseasonEvidenceCard({...t,kind:'historical'},r),null);
});
test('8C canonical bigint generation and exact binding, no stale/uncertain/unconfirmed evidence',()=>{
 for(const v of ['0','1','9223372036854775807'])assert.equal(proofGeneration(v),true);
 for(const v of ['01','-1','9223372036854775808',1,'1\n'])assert.equal(proofGeneration(v),false);
 assert.equal(projectCurrentProof(proof(),card).id,id);
 for(const b of [{generation:'7'},{state:'reserved'},{state:'rejected'},{metadataReady:false},{path:'v2/../../x.webp'},{source:'other'},{id:other}]){const p=proof();Object.assign(p.binding,b);assert.equal(projectCurrentProof(p,card),null);}
 assert.equal(projectCurrentProof(proof(),{...card,goalsA:3}),null);
});
test('8C lazy read signs exact path, rereads and projects only URL and TTL',async()=>{
 let calls=[];const deps={read:async k=>(calls.push(['read',k]),proof()),sign:async (b,p,t)=>(calls.push(['sign',b,p,t]),url(p))};
 assert.deepEqual(await readPublicResultProof(false,card,deps),{status:'disabled'});assert.equal(calls.length,0);
 assert.deepEqual(await readPublicResultProof(true,{...card,extra:1},deps),{status:'invalid'});assert.equal(calls.length,0);
 assert.deepEqual(await readPublicResultProof(true,card,deps),{status:'ready',url:url(`v2/${id}.webp`),expiresIn:120});
 assert.deepEqual(calls,[['read',card.key],['sign','iron-result-evidence-v2',`v2/${id}.webp`,120],['read',card.key]]);
});
test('8C cancellation, changed score, identical-score ABA and changed binding between reads suppress URL',async()=>{
 for(const p of [null,proof('9'),proof('8','manual',other),{...proof(),card:{...card,goalsA:3}}]){let n=0;assert.deepEqual(await readPublicResultProof(true,card,{read:async()=>n++===0?proof():p,sign:async(b,path)=>url(path)}),{status:'unavailable'});}
});
test('8C bad sign response, failed reads, missing proof and untrusted fields fail closed',async()=>{
 for(const u of ['https://evil.example/a?token=x',`${base}/storage/v1/object/public/iron-result-evidence-v2/v2/${id}.webp?token=x`,url(`v2/${other}.webp`),url(`v2/${id}.webp`)+'&x=1',url(`v2/${id}.webp`)+ '&token=2'])assert.deepEqual(await readPublicResultProof(true,card,{read:async()=>proof(),sign:async()=>u}),{status:'unavailable'});
 let signs=0;assert.deepEqual(await readPublicResultProof(true,card,{read:async()=>null,sign:async()=>{signs++;}}),{status:'unavailable'});assert.equal(signs,0);
 assert.deepEqual(await readPublicResultProof(true,card,{read:async()=>{throw Error('DB');},sign:async()=>{signs++;}}),{status:'unavailable'});assert.equal(signs,0);
});
test('8C manual screenshot uses exact independent immutable path',async()=>{
 assert.deepEqual(await readPublicResultProof(true,card,{read:async()=>proof('8','manual',other),sign:async(b,p)=>url(p)}),{status:'ready',url:url(`manual/${other}.webp`),expiresIn:120});
});
import {attachManualResultEvidence,parseManualEvidenceDraft} from '../lib/manual-result-evidence.mjs';
const actor={userId:id,discordId:'123456789012345678'};
const draft={card,generation:'8'};
// Signature-only bytes; actual decoder is a separate trusted adapter (Sharp tests remain in 7A).
const png=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3,4]);
const webp=Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80,86,80,56,32]);
function manualDeps(overrides={}){
 const calls=[];
 const row=(op,extra={})=>({id:op.id,userId:op.actor.userId,discordId:op.actor.discordId,generation:op.generation,card:op.card,path:op.path,sha256:op.sha256,bytes:op.bytes,state:'ready',current:true,metadataReady:true,...extra});
 const deps={optimize:async()=>{calls.push('optimize');return webp;},reserve:async op=>{calls.push('reserve');return row(op,{state:'reserved',created:true});},upload:async(b,path)=>{calls.push('upload');assert.equal(b,'iron-result-evidence-v2');assert.match(path,/^manual\/[0-9a-f-]{36}\.webp$/);return {path};},finalize:async op=>{calls.push('finalize');return row(op);},inspect:async op=>{calls.push('inspect');return row(op);}};
 return {calls,deps:{...deps,...overrides},row};
}
test('8C manual evidence reserve before immutable upload, exact admin actor and official generation',async()=>{
 const {calls,deps}=manualDeps();const r=await attachManualResultEvidence(true,actor,draft,png,'image/png',deps);assert.equal(r.status,'ready');assert.match(r.receiptId,/^[0-9a-f-]{36}$/);assert.deepEqual(calls,['optimize','reserve','upload','finalize']);
});
test('8C manual rejects forged draft or actor and invalid bytes before any dependency',async()=>{
 const {calls,deps}=manualDeps();assert.equal(parseManualEvidenceDraft({...draft,path:'x'}),null);
 for(const [on,a,d,b] of [[false,actor,draft,png],[true,{...actor,discordId:'x'},draft,png],[true,actor,{...draft,generation:'01'},png],[true,actor,{...draft,id:other},png],[true,actor,draft,Uint8Array.of(1)]])assert.notEqual((await attachManualResultEvidence(on,a,d,b,'image/png',deps)).status,'ready');
 assert.equal(calls.length,0);
});
test('8C manual lost or replayed reservation, stale official generation never upload',async()=>{
 for(const type of ['lost','replay','stale','foreign']){const {calls,deps,row}=manualDeps();deps.reserve=async op=>{calls.push('reserve');if(type==='lost')throw Error('lost');return row(op,{state:'reserved',created:type!=='replay',current:type!=='stale',userId:type==='foreign'?other:op.actor.userId});};assert.equal((await attachManualResultEvidence(true,actor,draft,png,'image/png',deps)).status,'uncertain');assert.deepEqual(calls,['optimize','reserve']);}
});
test('8C manual lost upload or wrong acknowledgement cannot finalize or retry',async()=>{
 for(const lost of [true,false]){const {calls,deps}=manualDeps();deps.upload=async()=>{calls.push('upload');if(lost)throw Error('lost');return {path:'wrong'};};assert.equal((await attachManualResultEvidence(true,actor,draft,png,'image/png',deps)).status,'uncertain');assert.deepEqual(calls,['optimize','reserve','upload']);}
});
test('8C manual lost finalization performs one exact inspection and never retries',async()=>{
 for(const current of [true,false]){const {calls,deps,row}=manualDeps();deps.finalize=async()=>{calls.push('finalize');throw Error('lost');};deps.inspect=async op=>{calls.push('inspect');return row(op,{current});};assert.equal((await attachManualResultEvidence(true,actor,draft,png,'image/png',deps)).status,current?'ready':'uncertain');assert.deepEqual(calls,['optimize','reserve','upload','finalize','inspect']);}
});
