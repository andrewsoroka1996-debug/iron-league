import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {parseUniversalRequest,proposalFromReceipt,submissionsEnabled,validEvidenceBytes,EVIDENCE_LIMIT} from '../lib/universal-requests.mjs';
import {planOfficialCommand} from '../lib/universal-official-stage.mjs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_SCHEMA_VERIFIED:'true'};
const orgId=randomUUID(),gameId=randomUUID(),id=randomUUID(),tournamentId=randomUUID(),playerId='player-one';
const submit={op:'submit',playerId,orgId,gameId,gameRevision:0,id,previousId:null,goalsA:2,goalsB:1,decider:null,winnerSide:'A',comment:null};
test('all gates required, fail closed independent of legacy writer switch',()=>{
 assert.equal(submissionsEnabled(env),true);
 for(const key of ['IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_ENABLED','IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_SCHEMA_VERIFIED','IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED','IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED','IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED','VERCEL_ENV'])assert.equal(submissionsEnabled({...env,[key]:undefined}),false,key);
 assert.equal(submissionsEnabled({...env,IRON_LEAGUE_E2E_TEST_ONLY:'true'}),false);
});
for(const command of [submit,{op:'matches',playerId,page:0},{op:'history',playerId,page:1},{op:'player_evidence',playerId,id},
 {op:'queue',orgId,page:0,tournamentId:null,filter:'pending'},{op:'inspect',orgId,id},{op:'admin_evidence',orgId,id},
 {op:'policy_read',orgId,tournamentId},{op:'policy_set',orgId,tournamentId,revision:1,required:false},{op:'preview',orgId,id},{op:'approve',orgId,id,revision:1,stageRevision:1},{op:'reject',orgId,id,reason:'wrong_score'}]){
 test('strict '+command.op,()=>{assert.deepEqual(parseUniversalRequest(command),command);assert.equal(parseUniversalRequest({...command,p_changes:[]}),null);assert.equal(parseUniversalRequest({...command,authorUser:randomUUID()}),null);});
}
test('score, UUID, state, evidence and pagination injection rejected',()=>{
 for(const bad of [{goalsA:-1},{goalsB:100},{goalsA:1.2},{goalsA:'2'},{winnerSide:'B'},{decider:'penalties'},{previousId:id},{gameRevision:-1},{comment:'\u0000'},{comment:'x'.repeat(1001)},{orgId:'other'},{filePath:'private.webp'}])
  assert.equal(parseUniversalRequest({...submit,...bad}),null);
 assert.ok(parseUniversalRequest({...submit,goalsA:1,goalsB:1,decider:'penalties',winnerSide:'B'}));
 assert.ok(parseUniversalRequest({...submit,goalsA:1,goalsB:1,decider:null,winnerSide:null}));
 assert.equal(parseUniversalRequest({op:'matches',playerId,page:10000}),null);
});
test('bounded WebP signature, no arbitrary paths',()=>{
 const bytes=new Uint8Array(12);bytes.set([82,73,70,70,0,0,0,0,87,69,66,80]);assert.equal(validEvidenceBytes(bytes),true);
 assert.equal(validEvidenceBytes(new Uint8Array(12)),false);assert.equal(validEvidenceBytes('base64'),false);
 const large=new Uint8Array(EVIDENCE_LIMIT+1);large.set(bytes);assert.equal(validEvidenceBytes(large),false);
});
test('approval uses exact stored score and existing engine; scope or superseded revision denied',()=>{
 const playerIds=['one','two','three','four'];
 const seeded=prepareUniversalConstructor({requestId:tournamentId,title:'Cup',name:'Stage',playerIds,rules:{version:1,format:'single_elimination',participantCount:4,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true}},orgId,playerIds);
 const stageId=seeded.stage.plan.stageId;
 const snapshot={organizationId:orgId,tournamentId,stageId,status:'published',revision:1,tournamentStatus:'published',tournamentRevision:1,configuration:seeded.configuration,entries:seeded.stage.plan.entries,nodes:seeded.stage.nodes,finalSummary:null,allStagesCompleted:false};
 const row={orgId,tournamentId,stageId,id,state:'pending',nodeKey:'r1-p1',number:1,goalsA:2,goalsB:1,decider:null,winnerSide:'A'};
 const req=proposalFromReceipt(row,{orgId,id},1,1);assert.equal(req.command.id,id);assert.equal(req.command.result.goalsA,2);
 assert.ok(planOfficialCommand(snapshot,req).changes.length>0);
 assert.equal(proposalFromReceipt({...row,state:'superseded'},{orgId,id},1,1),null);
 assert.equal(proposalFromReceipt(row,{orgId:randomUUID(),id},1,1),null);
 assert.throws(()=>planOfficialCommand(snapshot,proposalFromReceipt(row,{orgId,id},2,1)),/STALE/);
});
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('SQL is review-only, private erasure and no legacy/auth/storage writes',()=>{
 const sql=read('sql/REVIEW-ONLY-universal-u3-submissions.sql');
 assert.match(sql,/RAISE EXCEPTION 'U3 R2 REVIEW ONLY'/);assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/^COMMIT;/m);
 assert.doesNotMatch(sql,/(?:UPDATE|DELETE FROM|INSERT INTO)\s+(?:public\.|auth\.|storage\.)/i);
 for(const text of ['ON DELETE CASCADE','ON DELETE SET NULL','FORCE ROW LEVEL SECURITY','u3r2_one_pending','u3r2_game_changed','request_author_removed','state=\'stale\'','public.il_result_owner_v2','public.il_account_erasure_guard_v1','il_universal.official_actor','public.il_universal_stage_apply_v1','Approval command mismatch','Stale or foreign match','Submission quota reached','Evidence required','FROM PUBLIC,anon,authenticated,service_role'])assert.ok(sql.includes(text),text);
});
test('server owns delta, image bytes, session and private response',()=>{
 const s=read('app/api/universal-requests/route.ts');
 for(const text of ['identities.length===1','checkAccountPost','readAccountForm','optimizePlayerImage','validEvidenceBytes','planOfficialCommand(snap.data,req)','p_changes:plan.changes','Cache-Control','private, no-store','submissionsEnabled','session.applyAuthCookies'])assert.ok(s.includes(text),text);
 assert.doesNotMatch(s,/p_changes:\s*(?:cmd|json|row)\./);
});
test('legacy cabinet preview safe and new functionality isolated by feature flag',()=>{
 assert.match(read('components/player-account/PlayerCabinetHome.tsx'),/if\(preview\)\{resultsEnabled=false;interseasonSubmissionEnabled=false;universalSubmissionsEnabled=false;/);
 assert.match(read('app/account/page.tsx'),/universalSubmissionsEnabled=\{submissionsEnabled\(process.env\)\}/);
 assert.match(read('app/organization-admin/OrganizationConsole.tsx'),/submissionsEnabled&&allowed&&<OrganizationRequestsPanel/);
});

test('U4 cabinet read accepts only the precise scoped shape',()=>{
 const commands=[{op:'cabinet_organizations',playerId},{op:'cabinet_matches',playerId,orgId,page:0,tournamentId:null,status:'scheduled',opponent:''},{op:'cabinet_history',playerId,orgId,page:0}];
 for(const cmd of commands){assert.deepEqual(parseUniversalRequest(cmd),cmd);assert.equal(parseUniversalRequest({...cmd,authorUser:randomUUID()}),null);assert.equal(parseUniversalRequest({...cmd,playerId:null}),null);}
 const match=commands[1];
 for(const status of ['all','played','technical_score','closed_unplayed','cancelled'])assert.ok(parseUniversalRequest({...match,status,tournamentId}));
 for(const invalid of [{page:-1},{page:10000},{orgId:'invalid'},{tournamentId:'invalid'},{status:'finished'},{opponent:'x'.repeat(101)},{opponent:'x\u0000'},{opponent:0}])assert.equal(parseUniversalRequest({...match,...invalid}),null);
 assert.equal(parseUniversalRequest({...commands[0],orgId}),null);
 assert.equal(parseUniversalRequest({...commands[2],tournamentId}),null);
});
test('U4 verified read definition is archived but cannot be executed',()=>{
 const sql=read('sql/REVIEW-ONLY-universal-u4-cabinet-read.sql');
 assert.match(sql,/RAISE EXCEPTION 'U4 CABINET READ REVIEW ONLY/);assert.match(sql,/f8276feb4923a6f0fcba7c173a35c54d/);assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/^COMMIT;/m);
});
test('U4 local preview is explicitly gated and submitting is impossible in the preview',()=>{
 const local=read('app/organization-cabinet-preview/page.tsx');
 const ui=read('components/player-account/UniversalCabinetRequests.tsx');
 for(const x of ["NODE_ENV!=='development'","process.env.VERCEL","IRON_LEAGUE_ORGANIZATION_CABINET_PREVIEW","localhost","previewData={fixture}"])assert.ok(local.includes(x),x);
 assert.doesNotMatch(local,/supabaseAdmin|createRequestSession|universalRequest\(/);
 for(const x of ['if(lock.current||evidenceLock.current||preview)return','disabled={busy||preparing||preview}','if(previewData){','!previewData&&<EvidenceButton','readResultEvidencePaste','prepareResultEvidenceFile','<PreparedEvidence','aria-pressed={orgId===o.orgId}'])assert.ok(ui.includes(x),x);
});
