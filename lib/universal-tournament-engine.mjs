// Multi-stage orchestration, in-memory only. Trusted source snapshots must
// come from the owning organization's server transaction in the future.
import {isUniversalId} from './universal-tournament-contract.mjs';
import {freeze,clone,requireCondition,exactKeys} from './universal-draw-calendar.mjs';
import {createStageDraft,replaceStageDraft,publishStage,applyStageCommand} from './universal-stage-engine.mjs';
const titleOk=v=>typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=160&&!/[\u0000-\u001f\u007f]/.test(v);
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?
  '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
export function createTournamentDraft(input) {
  requireCondition(exactKeys(input,['organizationId','tournamentId','title'])&&isUniversalId(input.organizationId)&&isUniversalId(input.tournamentId)&&titleOk(input.title),'TOURNAMENT_INVALID');
  return freeze({...input,status:'draft',revision:0,stages:[],receipts:[]});
}
// Return all eligible players from explicitly selected completed stage(s),
// not automatic top N. Same-organization only, across tournaments too.
// The caller must load the genuine snapshots; no external/client authority.
export function eligibleSourcePlayers(organizationId,sources) {
  requireCondition(isUniversalId(organizationId)&&Array.isArray(sources)&&sources.length>0,'SOURCE_INVALID');
  const ids=new Set(),seen=new Set();
  for(const stage of sources) {
    requireCondition(stage?.status==='completed'&&stage.plan.organizationId===organizationId&&isUniversalId(stage.plan.stageId)&&isUniversalId(stage.plan.tournamentId),'SOURCE_NOT_COMPLETED_OR_SCOPE');
    const key=stage.plan.tournamentId+':'+stage.plan.stageId;
    requireCondition(!seen.has(key),'SOURCE_DUPLICATE');seen.add(key);
    for(const e of stage.plan.entries)ids.add(e.playerId);
  }
  return freeze([...ids]);
}
function validateScope(t,input,skipStageId=null) {
  requireCondition(input.organizationId===t.organizationId&&input.tournamentId===t.tournamentId,'STAGE_SCOPE');
  const byId=new Map(),byPlayer=new Map();
  for(const s of t.stages)if(s.stage.plan.stageId!==skipStageId)for(const e of s.stage.plan.entries){byId.set(e.id,e.playerId);byPlayer.set(e.playerId,e.id);}
  for(const e of input.entries)requireCondition((!byId.has(e.id)||byId.get(e.id)===e.playerId)&&(!byPlayer.has(e.playerId)||byPlayer.get(e.playerId)===e.id),'ENTRY_IDENTITY_CONFLICT');
}
function sourcesFor(t,sourceIds) {
  requireCondition(Array.isArray(sourceIds)&&[...sourceIds].every(isUniversalId)&&new Set(sourceIds).size===sourceIds.length,'SOURCE_INVALID');
  return sourceIds.map(id=>{const s=t.stages.find(x=>x.stage.plan.stageId===id);requireCondition(s,'SOURCE_UNKNOWN');return s.stage;});
}
function validateSources(t,stage,sourceIds) {
  const sources=sourcesFor(t,sourceIds);
  if(sources.length===0)return;
  requireCondition(!sourceIds.includes(stage.plan.stageId),'SOURCE_CYCLE');
  const set=new Set(eligibleSourcePlayers(t.organizationId,sources));
  requireCondition(stage.plan.entries.every(e=>set.has(e.playerId)),'SOURCE_INELIGIBLE');
}
const fields={
 add_stage:['input','sourceIds'],replace_draft:['input','sourceIds','expectedStageRevision'],
 publish_stage:['stageId','expectedStageRevision'],stage_command:['stageId','command'],finalize_tournament:[]
};
export function applyTournamentCommand(t,c) {
  requireCondition(c&&Object.hasOwn(fields,c.kind)&&exactKeys(c,['id','kind','expectedRevision',...fields[c.kind]])&&isUniversalId(c.id)&&Number.isSafeInteger(c.expectedRevision)&&c.expectedRevision>=0,'COMMAND_INVALID');
  const signature=canonical(c),receipt=t.receipts.find(x=>x.id===c.id);
  if(receipt){requireCondition(receipt.signature===signature,'COMMAND_ID_REUSED');return t;}
  requireCondition(t.status!=='completed'&&t.revision===c.expectedRevision,'STALE_OR_COMPLETED');
  let next={...t};
  if(c.kind==='add_stage') {
    const stage=createStageDraft(c.input);
    requireCondition(!t.stages.some(s=>s.stage.plan.stageId===stage.plan.stageId),'STAGE_DUPLICATE');
    validateScope(t,stage.plan);validateSources(t,stage,c.sourceIds);
    next.stages=[...t.stages,{sourceIds:[...c.sourceIds],stage}];
  } else if(c.kind==='finalize_tournament') {
    requireCondition(t.stages.length>0&&t.stages.every(s=>s.stage.status==='completed'),'TOURNAMENT_INCOMPLETE');
    next.status='completed';
  } else {
    const id=c.kind==='replace_draft'?c.input?.stageId:c.stageId;
    const current=t.stages.find(s=>s.stage.plan.stageId===id);
    requireCondition(current,'STAGE_UNKNOWN');
    let stage=current.stage,sourceIds=current.sourceIds;
    if(c.kind==='replace_draft') {
      stage=replaceStageDraft(stage,c.input,c.expectedStageRevision);
      validateScope(t,stage.plan,id);validateSources(t,stage,c.sourceIds);sourceIds=[...c.sourceIds];
    } else if(c.kind==='publish_stage') {
      validateSources(t,stage,sourceIds);
      requireCondition(stage.status==='draft','STAGE_ALREADY_PUBLISHED');
      stage=publishStage(stage,c.expectedStageRevision);next.status='published';
    } else if(c.kind==='stage_command') {
      if(c.command?.kind==='replace_entry') {
        requireCondition(sourceIds.length===0&&!t.stages.some(s=>s.sourceIds.includes(id)),'REPLACEMENT_SOURCE_DEPENDENCY');
        requireCondition(!t.stages.some(s=>s.stage.plan.stageId!==id&&s.stage.plan.entries.some(e=>e.id===c.command.oldEntryId)),'REPLACEMENT_OTHER_STAGE');
      }
      stage=applyStageCommand(stage,c.command);
      validateScope(t,stage.plan,id);
    }
    next.stages=t.stages.map(s=>s===current?{stage,sourceIds}:s);
  }
  return freeze({...next,revision:t.revision+1,receipts:[...t.receipts,{id:c.id,signature}]});
}
