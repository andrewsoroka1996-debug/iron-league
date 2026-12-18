// U3: authoritative normalized DB read -> existing U2 engine -> bounded delta.
// Never accept snapshots or deltas from a browser. The stage/tournament CAS
// and exact before-state check are repeated by the locked SQL writer.
import {isUniversalId,parseGameResult} from './universal-tournament-contract.mjs';
import {exactKeys,requireCondition,stagePlan} from './universal-draw-calendar.mjs';
import {applyStageCommand,publishStage,createStageDraft} from './universal-stage-engine.mjs';
import {stageStandings} from './universal-standings.mjs';
import {orgEnabled} from './universal-organization.mjs';
export const officialStageEnabled=e=>orgEnabled(e)&&e?.IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED==='true'&&e?.IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED==='true';
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const key=v=>typeof v==='string'&&/^[a-z0-9-]{1,40}$/.test(v);
const side=v=>v==='A'||v==='B';
const decider=v=>['penalties','golden_goal','organizer_rule'].includes(v);
const reason=v=>typeof v==='string'&&/^[a-z0-9_]{1,80}$/.test(v);
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{' + Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const eq=(a,b)=>canonical(a)===canonical(b);
const fields={open:['nodeKey'],open_round:['round'],result:['nodeKey','number','result'],decide_tie:['nodeKey','winnerSide','decider'],technical_pass:['nodeKey','winnerSide','reason'],revert_result:['nodeKey','number','reason'],restore_result:['nodeKey','number','eventId'],finalize:['manualOrders'],complete_tournament:[]};
export function parseOfficialRequest(v){
 if(!v||!isUniversalId(v.orgId)||!isUniversalId(v.tournamentId)||!isUniversalId(v.stageId))return null;
 const common=['op','orgId','tournamentId','stageId'];
 if(v.op==='read'&&exactKeys(v,[...common,'page'])&&integer(v.page,0,403))return v;
 if(!['preview','apply'].includes(v.op)||!exactKeys(v,[...common,'command','tournamentRevision','page'])||!integer(v.tournamentRevision,1,2147483646)||!integer(v.page,0,403))return null;
 const c=v.command;
 if(!c||!Object.hasOwn(fields,c.kind)||!exactKeys(c,['id','expectedRevision','kind',...fields[c.kind]])||!isUniversalId(c.id)||!integer(c.expectedRevision,1,2147483646))return null;
 if('nodeKey'in c&&!key(c.nodeKey)||'number'in c&&!integer(c.number,1,5)||'round'in c&&!integer(c.round,1,256)||'reason'in c&&!reason(c.reason)||'winnerSide'in c&&!side(c.winnerSide)||'decider'in c&&!decider(c.decider)||'eventId'in c&&!isUniversalId(c.eventId))return null;
 if(c.kind==='result'&&(!parseGameResult(c.result)||!['played','technical_score','closed_unplayed'].includes(c.result.status)))return null;
 if(c.kind==='finalize'&&(!Array.isArray(c.manualOrders)||c.manualOrders.length>32||!c.manualOrders.every(o=>exactKeys(o,['groupNo','order'])&&(o.groupNo===null||integer(o.groupNo,1,32))&&Array.isArray(o.order)&&o.order.length>=2&&o.order.length<=64&&o.order.every(isUniversalId)&&new Set(o.order).size===o.order.length)))return null;
 return v;
}
export function hydrateOfficialStage(raw,scope){
 requireCondition(raw&&raw.organizationId===scope.orgId&&raw.tournamentId===scope.tournamentId&&raw.stageId===scope.stageId,'SCOPE');
 requireCondition(['published','completed'].includes(raw.status)&&['published','completed'].includes(raw.tournamentStatus)&&integer(raw.revision,1,2147483646)&&integer(raw.tournamentRevision,1,2147483646),'STATUS');
 const cfg=raw.configuration,entries=raw.entries;
 requireCondition(cfg&&Array.isArray(entries)&&Array.isArray(cfg.playerIds),'CONFIG');
 const byPlayer=new Map(entries.map(e=>[e.playerId,e.id]));
 requireCondition(byPlayer.size===entries.length&&cfg.playerIds.length===entries.length&&cfg.playerIds.every(p=>byPlayer.has(p)),'ROSTER');
 const cv=p=>{requireCondition(byPlayer.has(p),'CONFIG_PLAYER');return byPlayer.get(p);};
 const plan=stagePlan({organizationId:scope.orgId,tournamentId:scope.tournamentId,stageId:scope.stageId,name:cfg.name,rules:cfg.rules,
  entries:cfg.playerIds.map(playerId=>({playerId,id:cv(playerId)})),
  ...(cfg.draw?{draw:cfg.draw.map(p=>p===null?null:cv(p)),roundSeries:cfg.roundSeries,...(cfg.bronzeSeries?{bronzeSeries:cfg.bronzeSeries}:{})}:{}),
  ...(cfg.groups?{groups:cfg.groups.map(g=>g.map(cv))}:{})});
 const rows=new Map(raw.nodes.map(n=>[n.key,n]));
 requireCondition(rows.size===raw.nodes.length&&rows.size===plan.nodes.length,'TOPOLOGY');
 const nodes=plan.nodes.map(spec=>{
  const n=rows.get(spec.key);
  requireCondition(n&&Object.keys(spec).every(k=>eq(spec[k],n[k]))&&['waiting','bye','ready','open','complete'].includes(n.status)&&Array.isArray(n.games)&&n.games.length<=5,'TOPOLOGY');
  requireCondition(n.games.every((g,i)=>g.number===i+1&&side(g.homeSide)&&parseGameResult(g.result)),'GAME_ROWS');
  return n;
 });
 const state={plan,status:raw.status,revision:raw.revision,nodes,receipts:[],finalStandings:raw.finalSummary?.standings??null,placements:raw.finalSummary?.placements??null};
 if(raw.revision===1)requireCondition(eq(nodes,publishStage(createStageDraft({organizationId:plan.organizationId,tournamentId:plan.tournamentId,stageId:plan.stageId,name:plan.name,rules:plan.rules,entries:plan.entries,...(plan.draw?{draw:plan.draw,roundSeries:plan.roundSeries,...(plan.bronzeSeries?{bronzeSeries:plan.bronzeSeries}:{})}:{}),...(plan.groups?{groups:plan.groups}:{})}),0).nodes),'INITIAL_STATE');
 requireCondition(raw.status==='completed'?raw.finalSummary!==null:raw.finalSummary===null,'SUMMARY');
 return state;
}
export function planOfficialCommand(raw,req){
 const stage=hydrateOfficialStage(raw,req),c=req.command;
 requireCondition(raw.tournamentStatus==='published'&&raw.tournamentRevision===req.tournamentRevision&&stage.revision===c.expectedRevision,'STALE');
 if(c.kind==='complete_tournament'){
  requireCondition(stage.status==='completed'&&raw.allStagesCompleted===true,'TOURNAMENT_INCOMPLETE');
  return {changes:[],finalSummary:null,completeTournament:true};
 }
 let after;
 if(c.kind==='restore_result'){
  const ev=raw.restoreEvent,n=stage.nodes.find(n=>n.key===c.nodeKey);
  requireCondition(ev&&ev.id===c.eventId&&ev.command.kind==='revert_result'&&ev.command.nodeKey===c.nodeKey&&ev.command.number===c.number,'RESTORE_EVENT');
  const old=ev.changes.find(x=>x.before.key===c.nodeKey)?.before;
  requireCondition(old&&n&&old.entryA===n.entryA&&old.entryB===n.entryB,'RESTORE_PAIR');
  requireCondition(old.games.filter(g=>g.number!==c.number&&g.result.status!=='scheduled').every(g=>eq(g,n.games.find(x=>x.number===g.number)))&&n.games.filter(g=>g.number!==c.number&&g.result.status!=='scheduled').every(g=>eq(g,old.games.find(x=>x.number===g.number))),'RESTORE_SERIES_CHANGED');
  const result=old.games.find(g=>g.number===c.number)?.result;
  requireCondition(result&&result.status!=='scheduled'&&n.games.find(g=>g.number===c.number)?.result.status==='scheduled','RESTORE_RESULT');
  after=applyStageCommand(stage,{id:c.id,expectedRevision:c.expectedRevision,kind:'result',nodeKey:c.nodeKey,number:c.number,result});
  if(old.decider&&after.nodes.find(n=>n.key===c.nodeKey)?.needsDecider){
   // Reapply the original aggregate tiebreak as part of this same transaction.
   after=applyStageCommand({...after,receipts:[]},{id:c.id,expectedRevision:after.revision,kind:'decide_tie',nodeKey:c.nodeKey,decider:old.decider.kind,winnerSide:old.decider.winnerSide});
  }
 }else after=applyStageCommand(stage,c);
 if(c.kind==='finalize'&&after.finalStandings)requireCondition(after.finalStandings.every(g=>g.unresolved.length===0),'MANUAL_ORDER_REQUIRED');
 const changes=stage.nodes.flatMap((before,i)=>eq(before,after.nodes[i])?[]:[{before,after:after.nodes[i]}]);
 return {changes,finalSummary:c.kind==='finalize'?{standings:after.finalStandings,placements:after.placements}:null,completeTournament:false};
}
export function officialStageView(raw,scope,page){
 const s=hydrateOfficialStage(raw,scope),pages=Math.max(1,Math.ceil(s.nodes.length/20)),p=Math.min(page,pages-1);
 return {name:s.plan.name,status:s.status,revision:s.revision,tournamentStatus:raw.tournamentStatus,tournamentRevision:raw.tournamentRevision,
  allStagesCompleted:raw.allStagesCompleted,format:s.plan.rules.format,entries:s.plan.entries,nodes:s.nodes.slice(p*20,p*20+20),page:p,pages,
  standings:s.plan.rules.format==='single_elimination'?null:stageStandings(s),placements:s.placements,
  terminal:s.nodes.every(n=>['complete','bye'].includes(n.status)),reverts:raw.reverts??[]};
}
