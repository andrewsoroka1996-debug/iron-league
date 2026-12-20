import {officialStageEnabled,parseOfficialRequest} from './universal-official-stage.mjs';
import {isUniversalId,isUniversalPlayerId,parseGameResult} from './universal-tournament-contract.mjs';
import {exactKeys} from './universal-draw-calendar.mjs';
export const EVIDENCE_LIMIT=524288;
export const REQUEST_MAX_BODY=3*1024*1024+32768;
export const REJECTION_REASONS=Object.freeze(['wrong_score','wrong_match','proof_invalid','other']);
export const submissionsEnabled=e=>officialStageEnabled(e)&&e?.IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_ENABLED==='true'&&e?.IRON_LEAGUE_UNIVERSAL_SUBMISSIONS_SCHEMA_VERIFIED==='true';
const fields={
 cabinet_organizations:['playerId'],cabinet_matches:['playerId','orgId','page','tournamentId','status','opponent'],cabinet_history:['playerId','orgId','page'],
 matches:['playerId','page'],history:['playerId','page'],player_evidence:['playerId','id'],
 submit:['playerId','orgId','gameId','gameRevision','id','previousId','goalsA','goalsB','decider','winnerSide','comment'],
 queue:['orgId','page','tournamentId','filter'],inspect:['orgId','id'],admin_evidence:['orgId','id'],
 policy_read:['orgId','tournamentId'],policy_set:['orgId','tournamentId','revision','required'],
 reject:['orgId','id','reason'],preview:['orgId','id'],approve:['orgId','id','revision','stageRevision']
};
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const comment=v=>v===null||(typeof v==='string'&&v===v.trim()&&[...v].length>=1&&[...v].length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(v));
export function parseUniversalRequest(v){
 if(!v||typeof v!=='object'||!Object.hasOwn(fields,v.op)||!exactKeys(v,['op',...fields[v.op]]))return null;
 for(const k of ['orgId','id','gameId'])if(Object.hasOwn(v,k)&&!isUniversalId(v[k]))return null;
 if(Object.hasOwn(v,'playerId')&&!isUniversalPlayerId(v.playerId)||
 Object.hasOwn(v,'tournamentId')&&!(['queue','cabinet_matches'].includes(v.op)&&v.tournamentId===null)&&!isUniversalId(v.tournamentId)||
 Object.hasOwn(v,'page')&&!int(v.page,0,9999)||
 Object.hasOwn(v,'revision')&&!int(v.revision,1,2147483646)||
 Object.hasOwn(v,'stageRevision')&&!int(v.stageRevision,1,2147483646)||
 Object.hasOwn(v,'required')&&typeof v.required!=='boolean'||
 Object.hasOwn(v,'filter')&&!['pending','history'].includes(v.filter)||
 Object.hasOwn(v,'reason')&&!REJECTION_REASONS.includes(v.reason))return null;
 if(v.op==='cabinet_matches'&&(!['all','scheduled','played','technical_score','closed_unplayed','cancelled'].includes(v.status)||
 typeof v.opponent!=='string'||[...v.opponent].length>100||/[\u0000-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(v.opponent)))return null;
 if(v.op==='submit'&&(!int(v.gameRevision,0,2147483646)||
 !(v.previousId===null||isUniversalId(v.previousId))||v.previousId===v.id||!comment(v.comment)||
 !parseGameResult({status:'played',goalsA:v.goalsA,goalsB:v.goalsB,decider:v.decider,winnerSide:v.winnerSide})))return null;
 return v;
}
export function proposalFromReceipt(row,scope,revision,stageRevision){
 if(!row||row.orgId!==scope.orgId||row.id!==scope.id||row.state!=='pending'||!isUniversalId(row.tournamentId)||!isUniversalId(row.stageId))return null;
 return parseOfficialRequest({op:'apply',orgId:scope.orgId,tournamentId:row.tournamentId,stageId:row.stageId,page:0,tournamentRevision:revision,command:{
  id:row.id,expectedRevision:stageRevision,kind:'result',nodeKey:row.nodeKey,number:row.number,
  result:{status:'played',goalsA:row.goalsA,goalsB:row.goalsB,decider:row.decider,winnerSide:row.winnerSide}
 }});
}
export function validEvidenceBytes(bytes){return bytes instanceof Uint8Array&&bytes.length>=12&&bytes.length<=EVIDENCE_LIMIT&&bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80;}
