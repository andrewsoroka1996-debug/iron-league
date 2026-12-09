import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {parseResultTargetKey,parseResultDraft,parseResultV2Form,submitResultV2,createResultV2Adapters,readResultV2Receipt,readResultV2Snapshot,RESULT_V2_IMPLEMENTED,RESULT_V2_MAX_BODY,RESULT_EVIDENCE_BUCKET,RESULT_EVIDENCE_SETTINGS,optimizeResultEvidence} from '../lib/player-result-request-v2.mjs';
const id='00000000-0000-4000-8000-000000000001', tid='00000000-0000-4000-8000-000000000002';
const actor={playerId:'p1',userId:id,discordId:'123456789012345678'};
const opponent={playerId:'p2',userId:tid,discordId:'223456789012345678'};
const base={key:'season:match_1',generation:'0',playerA:'p1',playerB:'p2',goalsA:3,goalsB:1,previousId:null,reason:null};
const reason='Скриншот не зберігся після матчу';
const png=Uint8Array.of(137,80,78,71,13,10,26,10,1,2,3);
const webp=Uint8Array.of(82,73,70,70,1,2,3,4,87,69,66,80,1,2,3);
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function fixture(overrides={}){
 const calls=[];let op;let stored;
 function row(o,state='reserved'){return {id:o.id,target_key:o.draft.key,generation:o.draft.generation,player_id:o.actor.playerId,auth_user_id:o.actor.userId,discord_id:o.actor.discordId,player_a:o.draft.playerA,player_b:o.draft.playerB,goals_a:o.draft.goalsA,goals_b:o.draft.goalsB,previous_id:o.draft.previousId,no_evidence_reason:o.draft.reason,evidence_path:o.evidencePath,evidence_sha256:o.evidenceHash,evidence_bytes:o.evidenceBytes,state,submitted_at:state==='pending'?'2026-12-09T00:00:00Z':null};}
 const deps={optimize:async(bytes,mime)=>{calls.push('optimize');assert.deepEqual([...bytes],[...png]);assert.equal(mime,'image/png');return webp;},reserve:async o=>{calls.push('reserve');op=o;stored=row(o);return {created:true,row:stored};},upload:async(bucket,path,bytes)=>{calls.push('upload');assert.equal(bucket,RESULT_EVIDENCE_BUCKET);assert.equal(path,`v2/${op.id}.webp`);assert.deepEqual([...bytes],[...webp]);return {path};},finalize:async o=>{calls.push('finalize');stored=row(o,'pending');return stored;},inspect:async()=>{calls.push('inspect');return stored;},...overrides};
 return {deps,calls,row,op:()=>op,stored:()=>stored,run:(draft=base,a=actor,bytes=png,mime='image/png')=>submitResultV2(a,draft.reason===null?{draft,bytes,mime}:{draft},deps)};
}
test('7A exact season vs interseason identity; no delimiter collision or non-real tie syntax',()=>{
 assert.deepEqual(parseResultTargetKey(base.key),{kind:'season',matchId:'match_1'});
 assert.deepEqual(parseResultTargetKey(`interseason:${tid}:U2-4:2`),{kind:'interseason',tournamentId:tid,tieKey:'U2-4',legNumber:2});
 for(const key of ['season:','season:a:b','season:../x',`interseason:${tid}:H1-1:1`,`interseason:${tid}:U1-1:0`,`interseason:${tid}:U01-1:1`,`interseason:${tid}:U1-1:2\n`,null,`interseason:${tid}:U1-1:02`])assert.equal(parseResultTargetKey(key),null,key);
});
test('7A strict canonical generation, orientation and score; no caller actor, state, path or plan',()=>{
 assert.deepEqual(parseResultDraft(base),base);assert.ok(parseResultDraft({...base,generation:'9223372036854775807',goalsA:0,goalsB:99}));
 for(const patch of [{generation:0},{generation:'01'},{generation:'9223372036854775808'},{goalsA:-1},{goalsB:100},{goalsA:1.1},{goalsA:'3'},{playerB:'p1'},{previousId:'x'},{actor},{path:'secret'},{state:'approved'},{reason:'немає'},{reason:'слово слово слово слово'}])assert.equal(parseResultDraft({...base,...patch}),null,JSON.stringify(patch));
 assert.ok(parseResultDraft({...base,reason,previousId:id}));
});
test('7A one strict multipart game, exact 3 MiB evidence and either file or reason',async()=>{
 const form=new FormData();form.set('draft',JSON.stringify(base));form.set('file',new File([png],'a.png',{type:'image/png'}));assert.deepEqual((await parseResultV2Form(form)).bytes,png);
 form.append('file',new File([png],'b.png',{type:'image/png'}));assert.equal(await parseResultV2Form(form),null);
 form.delete('file');assert.equal(await parseResultV2Form(form),null);form.set('draft',JSON.stringify({...base,reason}));assert.ok(await parseResultV2Form(form));form.set('other','x');assert.equal(await parseResultV2Form(form),null);form.delete('other');form.set('file',new File([png],'a.png',{type:'image/png'}));assert.equal(await parseResultV2Form(form),null);
 form.set('draft',JSON.stringify(base));form.set('file',new File([new Uint8Array(3*1024*1024+1)],'a.png',{type:'image/png'}));assert.equal(await parseResultV2Form(form),null);
 form.set('file',new File([png],'a.jpg',{type:'image/jpeg'}));assert.equal(await parseResultV2Form(form),null);
 assert.ok(RESULT_V2_MAX_BODY<4*1024*1024);assert.equal(RESULT_EVIDENCE_SETTINGS.width,2560);
});
test('7A foreign author or bad evidence stops before any persistence or upload',async()=>{
 const f=fixture();assert.deepEqual(await f.run(base,{...actor,playerId:'p3'}),{status:'invalid'});assert.deepEqual(await f.run(base,actor,png,'image/jpeg'),{status:'invalid'});assert.deepEqual(f.calls,[]);
 const bad=fixture({optimize:async()=>new Uint8Array(10)});assert.equal((await bad.run()).status,'invalid');assert.equal(bad.op(),undefined);
});
test('7A reserve durable version before one immutable upload; never touches official scores',async()=>{
 const f=fixture();const r=await f.run();assert.equal(r.status,'pending');assert.equal(r.receiptId,f.op().id);assert.deepEqual(f.calls,['optimize','reserve','upload','finalize']);assert.equal(f.op().evidenceHash.length,64);assert.equal(f.op().evidenceBytes,webp.length);
 const g=fixture();assert.equal((await g.run({...base,key:`interseason:${tid}:U1-1:2`,playerA:'p2',playerB:'p1'},actor)).status,'pending');assert.equal(g.op().draft.playerA,'p2');assert.equal(g.op().draft.goalsA,3);
});
test('7A reason-only submission needs no file, optimizer or upload; revision uses explicit previous ID',async()=>{
 const f=fixture();assert.equal((await f.run({...base,reason,previousId:tid})).status,'pending');assert.deepEqual(f.calls,['reserve','finalize']);assert.equal(f.op().evidencePath,null);assert.equal(f.op().draft.previousId,tid);
});
test('7A lost reserve or non-created replay never uploads or finalizes',async()=>{
 for(const reserve of [async()=>{throw Error('lost');},async()=>({created:false,row:{state:'reserved'}}),async()=>({created:true,row:{state:'reserved',player_id:'p3'}})]){
  const f=fixture({reserve});assert.equal((await f.run()).status,'uncertain');assert.deepEqual(f.calls,['optimize']);
 }
});
test('7A lost upload or forged acknowledgement retains receipt; never retries, deletes or finalizes',async()=>{
 for(const upload of [async()=>{throw Error('lost');},async()=>({path:'wrong'}),async()=>undefined]){
  const f=fixture({upload});const r=await f.run();assert.equal(r.status,'uncertain');assert.equal(r.receiptId,f.op().id);assert.deepEqual(f.calls,['optimize','reserve']);
 }
});
test('7A lost finalize reconciles one exact read; reserved, missing or foreign remain uncertain',async()=>{
 let f;f=fixture({finalize:async()=>{throw Error('lost');},inspect:async()=>{f.calls.push('inspect');return f.row(f.op(),'pending');}});assert.equal((await f.run()).status,'pending');assert.deepEqual(f.calls,['optimize','reserve','upload','inspect']);
 for(const inspect of [async()=>null,async()=>({...f.stored(),player_id:'p3'}),async()=>f.stored(),async()=>{throw Error('lost');}]){f=fixture({finalize:async()=>{throw Error('lost');},inspect});assert.equal((await f.run()).status,'uncertain');}
});
test('7A changed or cancelled source is never reported as pending or success',async()=>{
 for(const state of ['superseded','cancelled','rejected','amended']){let f;f=fixture({finalize:async o=>f.row(o,state)});assert.equal((await f.run()).status,state);}
});
test('7A receipt read and cancel scoped to exact author/id; no raw evidence paths, hash or identity',async()=>{
 const f=fixture();await f.run();let count=0;const deps={readReceipt:async(a,i,c)=>{count++;assert.equal(i,f.op().id);assert.equal(c,false);return f.stored();}};
 const r=await readResultV2Receipt(actor,f.op().id,false,deps);assert.equal(r.status,'ready');assert.equal(r.receipt.evidenceConfirmed,true);for(const k of ['auth_user_id','discord_id','evidence_path','evidence_sha256'])assert.equal(k in r.receipt,false);
 assert.equal((await readResultV2Receipt(opponent,f.op().id,false,deps)).status,'unavailable');assert.equal((await readResultV2Receipt(actor,'bad',false,deps)).status,'invalid');assert.equal(count,2);
});
test('7A opponent snapshot can show pending or busy without disclosing evidence or actor',async()=>{
 const snapshot={key:base.key,generation:'0',playerA:'p1',playerB:'p2',pending:true,busy:false,previousId:null,ownReservedId:null,secret:'not projected'};
 const result=await readResultV2Snapshot(opponent,base.key,{snapshot:async()=>snapshot});assert.equal(result.status,'ready');assert.equal(result.target.pending,true);assert.equal('secret' in result.target,false);assert.equal(result.target.previousId,null);
 assert.equal((await readResultV2Snapshot({...actor,playerId:'p3'},base.key,{snapshot:async()=>snapshot})).status,'unavailable');assert.equal((await readResultV2Snapshot(actor,base.key,{snapshot:async()=>null})).status,'unavailable');
});
test('7A exact RPC bridge and immutable private upload; no automatic remove, signed URL, or retries',async()=>{
 const calls=[];const db={rpc:async(n,args)=>{calls.push([n,args]);return {data:null,error:null};},storage:{from:b=>({upload:async(p,bytes,opts)=>{calls.push([b,p,opts]);return {data:{path:p},error:null};}})}};
 const adapter=createResultV2Adapters(db,async()=>webp);const f=fixture();await f.run();const o=f.op();await adapter.reserve(o);await adapter.finalize(o);await adapter.inspect(o);await adapter.snapshot(actor,base.key);await adapter.readReceipt(actor,o.id,true);await adapter.upload(RESULT_EVIDENCE_BUCKET,o.evidencePath,webp);
 assert.deepEqual(calls.map(c=>c[0]),['il_result_request_reserve_v2','il_result_request_finalize_v2','il_result_request_inspect_v2','il_result_request_snapshot_v2','il_result_request_inspect_v2',RESULT_EVIDENCE_BUCKET]);assert.equal(calls[0][1].p_key,base.key);assert.equal(calls[0][1].p_discord,actor.discordId);assert.equal(calls[0][1].p_hash,o.evidenceHash);assert.equal(calls[4][1].p_cancel,true);assert.equal(calls[5][2].upsert,false);await assert.rejects(adapter.upload('player-emblems',o.evidencePath,webp));await assert.rejects(adapter.upload(RESULT_EVIDENCE_BUCKET,'v2/../evil.webp',webp));
});
const forward=read('sql/REVIEW-ONLY-player-results-phase7a-forward.sql'),reverse=read('sql/REVIEW-ONLY-player-results-phase7a-reverse.sql');
test('7A SQL is blocked before all locks/DDL, review-only rollback; never mutates official or Storage rows',()=>{
 for(const sql of [forward,reverse]){assert.ok(sql.indexOf('RAISE EXCEPTION')<sql.indexOf('LOCK TABLE'));assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/\bCOMMIT\s*;/i);assert.doesNotMatch(sql,/(?:INSERT INTO|UPDATE|DELETE FROM|TRUNCATE)\s+(?:public\.(?:matches|il_interseason_games|il_interseason_tournaments)|storage\.)\b/i);}
 assert.match(reverse,/Nonempty result ledger/);assert.doesNotMatch(reverse,/\bCASCADE\b/i);assert.match(forward,/NOT public\s+AND file_size_limit=3145728/);
});
test('7A two journals, separate pending/reserved uniqueness, restricted ACLs and owner recheck',()=>{
 assert.equal((forward.match(/CREATE TABLE public\./g)||[]).length,2);assert.equal((forward.match(/FORCE ROW LEVEL SECURITY/g)||[]).length,2);assert.match(forward,/il_result_one_pending[^\n]+state='pending'/);assert.match(forward,/il_result_one_reserved[^\n]+state='reserved'/);assert.match(forward,/il_verified_request_discord_v53\(p_user,p_discord\)/);assert.match(forward,/player_discord_links[^\n]+FOR SHARE/);assert.doesNotMatch(forward,/GRANT\s+EXECUTE/i);assert.match(forward,/FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin/);
});
test('7A actual scheduled rows lock before reservation and interseason event lock precedes game',()=>{
 const target=forward.split('CREATE FUNCTION public.il_result_target_v2')[1].split('END $$;')[0];assert.match(target,/m.season=4 AND m.participant_type='player'/);assert.match(target,/m.status='scheduled'[^\n]+FOR UPDATE/);assert.match(target,/t.kind='double_elimination' AND t.status='active' FOR UPDATE/);assert.ok(target.indexOf('FROM public.il_interseason_tournaments')<target.indexOf('FROM public.il_interseason_games'));assert.match(target,/x.status='scheduled'[^\n]+FOR UPDATE/);
 const reserve=forward.split('CREATE FUNCTION public.il_result_request_reserve_v2')[1].split('END $$;')[0];assert.ok(reserve.indexOf('pg_advisory_xact_lock')<reserve.indexOf('>=100'));assert.ok(reserve.indexOf('il_result_target_v2')<reserve.indexOf("state='pending' FOR UPDATE"));assert.match(reserve,/p.id IS DISTINCT FROM p_previous/);assert.match(reserve,/Other author or stale request/);
});
test('7A same-transaction invalidation covers delete/recreate and old/new keys; generation increments without reset',()=>{
 assert.match(forward,/generation=g.generation\+1/);assert.match(forward,/WHERE target_key=p_key AND state IN \('reserved','pending'\)/);assert.equal((forward.match(/AFTER INSERT OR UPDATE OR DELETE/g)||[]).length,2);assert.match(forward,/OLD.season=4 AND OLD.participant_type='player'/);assert.match(forward,/new_key IS DISTINCT FROM old_key/);assert.match(forward,/il_result_interseason_changed_v2/);
});
test('7A prior pending survives upload; finalize locks current source, checks metadata and old revision, then swaps atomically',()=>{
 const reserve=forward.split('CREATE FUNCTION public.il_result_request_reserve_v2')[1].split('END $$;')[0];assert.doesNotMatch(reserve,/UPDATE public.il_result_request_revisions/);const finish=forward.split('CREATE FUNCTION public.il_result_request_finalize_v2')[1].split('END $$;')[0];assert.ok(finish.indexOf('il_result_target_v2')<finish.indexOf('FOR UPDATE'));assert.match(finish,/Previous request changed/);assert.match(finish,/Unconfirmed evidence metadata/);assert.ok(finish.indexOf("SET state='amended'")<finish.indexOf("SET state='pending'"));assert.match(forward,/IF p_cancel AND r.state='reserved'/);
});
test('7A source fence remains false after 7B integration; no legacy writer fallback',()=>{
 assert.equal(RESULT_V2_IMPLEMENTED,false);
 for(const p of ['app/api/player-account/result-submissions/route.ts','app/api/admin/player-result-submissions/route.ts']){const source=read(p);assert.match(source,/if\(!resultV2Enabled\(process.env\)\)return reply/);assert.doesNotMatch(source,/submit_player_result_requests|admin_decide_player_result_submission|player_result_submissions/);}
 assert.match(read('components/player-account/PlayerCabinetMatches.tsx'),/\['quarterfinal','Чвертьфінал'\]/);
});
