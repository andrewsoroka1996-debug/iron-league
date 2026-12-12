import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseResultDraft,validResultComment,RESULT_COMMENT_MAX_LENGTH} from '../lib/player-result-v2-contract.mjs';
import {parseResultV2Form,submitResultV2,createResultV2Adapters,projectOwnResultReceipt,parseResultTargetSnapshot} from '../lib/player-result-request-v2.mjs';
const id='00000000-0000-4000-8000-000000000001',tid='00000000-0000-4000-8000-000000000002';
const actor={playerId:'p1',userId:id,discordId:'123456789012345678'};
const opponent={playerId:'p2',userId:tid,discordId:'223456789012345678'};
const draft={key:`interseason:${tid}:U1-1:2`,generation:'0',playerA:'p1',playerB:'p2',goalsA:3,goalsB:1,previousId:null,reason:null};
const comment='На 70-й хвилині перервався зв’язок.\nПотрібна перевірка.';
const reason='Скриншот не зберігся після матчу';
const png=Uint8Array.of(137,80,78,71,13,10,26,10,1,2,3),webp=Uint8Array.of(82,73,70,70,1,2,3,4,87,69,66,80,1,2,3);
const row=(o,state='reserved')=>({id:o.id,target_key:o.draft.key,generation:o.draft.generation,player_id:o.actor.playerId,auth_user_id:o.actor.userId,discord_id:o.actor.discordId,player_a:o.draft.playerA,player_b:o.draft.playerB,goals_a:o.draft.goalsA,goals_b:o.draft.goalsB,previous_id:o.draft.previousId,no_evidence_reason:o.draft.reason,match_comment:o.draft.comment,evidence_path:o.evidencePath,evidence_sha256:o.evidenceHash,evidence_bytes:o.evidenceBytes,state,submitted_at:state==='pending'?'2026-12-12T00:00:00Z':null});
function fixture(overrides={}){const calls=[];let op;const deps={optimize:async()=>{calls.push('optimize');return webp;},reserve:async o=>{calls.push('reserve');op=o;return {created:true,row:row(o)};},upload:async(_b,path)=>{calls.push('upload');return {path};},finalize:async o=>{calls.push('finalize');return row(o,'pending');},inspect:async o=>{calls.push('inspect');return row(o,'pending');},...overrides};return {calls,op:()=>op,run:d=>submitResultV2(actor,d.reason===null?{draft:d,bytes:png,mime:'image/png'}:{draft:d},deps)};}
test('10K exact optional field, Unicode limit, plain text, legacy draft',()=>{
 assert.equal(RESULT_COMMENT_MAX_LENGTH,1000);assert.deepEqual(parseResultDraft(draft),draft);
 for(const value of [comment,'😀'.repeat(1000),'A\tB','<script>alert(1)</script>'])assert.equal(parseResultDraft({...draft,comment:value}).comment,value);
 assert.equal(parseResultDraft({...draft,comment:null}).comment,null);
 for(const value of ['', '  ', ' leading','trailing\n','a\rB','a\0b','a\u0085b','a\ud800b','😀'.repeat(1001),false,123,{},undefined])assert.equal(parseResultDraft({...draft,comment:value}),null);
 assert.equal(validResultComment(comment),true);assert.equal(parseResultDraft({...draft,comment,actor}),null);
});
test('10K multipart accepts separate comment with evidence or reason, not evidence substitute',async()=>{
 const form=new FormData();form.set('draft',JSON.stringify({...draft,comment:'😀'.repeat(1000)}));form.set('file',new File([png],'a.png',{type:'image/png'}));assert.equal((await parseResultV2Form(form)).draft.comment.length,2000);
 form.delete('file');assert.equal(await parseResultV2Form(form),null);form.set('draft',JSON.stringify({...draft,reason,comment}));assert.equal((await parseResultV2Form(form)).draft.comment,comment);
 form.set('file',new File([png],'a.png',{type:'image/png'}));assert.equal(await parseResultV2Form(form),null);
 form.delete('file');form.set('draft',JSON.stringify({...draft,reason:'Абв '.repeat(248)+'так ін',comment:'😀'.repeat(1000)}));assert.ok(await parseResultV2Form(form));
});
test('10K immutable comment on either evidence branch and separate leg',async()=>{
 for(const d of [{...draft,comment},{...draft,key:`interseason:${tid}:U1-1:1`,reason,comment},{...draft,comment:null}]){const f=fixture();assert.equal((await f.run(d)).status,'pending');assert.equal(f.op().draft.comment,d.comment);assert.equal(f.op().draft.key,d.key);assert.deepEqual(f.calls,d.reason===null?['optimize','reserve','upload','finalize']:['reserve','finalize']);}
});
test('10K altered or omitted comment acknowledgement never permits upload or reports success',async()=>{
 for(const value of [null,'wrong',undefined]){const f=fixture({reserve:async o=>({created:true,row:{...row(o),match_comment:value}})});assert.equal((await f.run({...draft,comment})).status,'uncertain');assert.deepEqual(f.calls,['optimize']);}
 const f=fixture({finalize:async o=>({...row(o,'pending'),match_comment:'wrong'}),inspect:async o=>({...row(o,'pending'),match_comment:null})});assert.equal((await f.run({...draft,comment})).status,'uncertain');
});
test('10K v3 exact RPC arguments, legacy v2 only for missing field, no fallback',async()=>{
 const calls=[];const client={rpc:async(n,args)=>{calls.push([n,args]);return {error:{message:'offline'}};}};const adapter=createResultV2Adapters(client,async()=>webp);
 for(const d of [draft,{...draft,comment:null},{...draft,comment}]){const f=fixture();await f.run(Object.hasOwn(d,'comment')?d:{...d,comment:null});const op={...f.op(),draft:d};await assert.rejects(adapter.reserve(op));}
 assert.deepEqual(calls.map(c=>c[0]),['il_result_request_reserve_v2','il_result_request_reserve_v3','il_result_request_reserve_v3']);assert.equal('p_comment' in calls[0][1],false);assert.equal(calls[1][1].p_comment,null);assert.equal(calls[2][1].p_comment,comment);
});
test('10K only exact author receives comment; old receipts and opponent snapshot remain compatible',async()=>{
 const f=fixture();await f.run({...draft,comment});const r=row(f.op(),'pending');assert.equal(projectOwnResultReceipt(r,actor).comment,comment);assert.equal(projectOwnResultReceipt(r,opponent),null);assert.equal(projectOwnResultReceipt({...r,match_comment:'x'.repeat(1001)},actor),null);
 const {match_comment,...old}=r;assert.equal(projectOwnResultReceipt(old,actor).comment,null);
 const snapshot=parseResultTargetSnapshot({key:draft.key,generation:'0',playerA:'p1',playerB:'p2',pending:true,busy:false,previousId:null,ownReservedId:null,comment},opponent,draft.key);assert.ok(snapshot);assert.equal('comment' in snapshot,false);
});
test('10K UI sends explicit comment, restores previous version, shows private history and admin text',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const ui=read('components/player-account/PlayerResultV2.tsx'),admin=read('components/admin/PlayerResultReviewPanel.tsx');
 assert.match(ui,/comment:e\.comment\.trim\(\)\|\|null/);assert.match(ui,/comment:receipt\?\.comment\?\?''/);assert.match(ui,/Коментар до матчу \(необов’язково\)/);assert.match(ui,/item\.comment/);assert.match(admin,/Коментар гравця до матчу/);assert.match(admin,/\{item\.comment\}/);assert.doesNotMatch(ui+admin,/dangerouslySetInnerHTML/);
 for(const path of ['lib/public-result-evidence-server.ts','app/api/public/result-evidence/route.ts','lib/public-result-evidence.mjs'])assert.doesNotMatch(read(path),/match_comment|matchComment|\.comment\b/);
});
