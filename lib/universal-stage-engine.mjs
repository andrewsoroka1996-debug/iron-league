// Pure official-score state machine. No account authentication, DB writers,
// player submissions, or browser authority. Caller must be an authorized
// transactional server in a later integration. Local node keys are not DB ids.
import {isUniversalId,parseGameResult} from './universal-tournament-contract.mjs';
import {stagePlan,freeze,clone,requireCondition,exactKeys} from './universal-draw-calendar.mjs';
import {stageStandings} from './universal-standings.mjs';
const emptyResult=status=>({status,goalsA:null,goalsB:null,decider:null,winnerSide:null});
const game=(number,homeSide)=>({number,homeSide,result:emptyResult('scheduled')});
const other=side=>side==='A'?'B':'A';
const scored=r=>r.status==='played'||r.status==='technical_score';
const terminal=n=>n.status==='complete'||n.status==='bye';
const actual=n=>n.outcome==='technical'||n.decider!==null||n.games.some(g=>g.result.status!=='scheduled');
const source=(s,byKey)=>{
  if(s.kind==='entry')return {resolved:true,id:s.id};
  const n=byKey.get(s.key);requireCondition(n,'SOURCE_MISSING');
  return terminal(n)?{resolved:true,id:s.kind==='winner'?n.winner:n.loser}:{resolved:false,id:null};
};
function initialGames(n) {
  return n.series==='aggregate_two'?[game(1,n.homeSide),game(2,other(n.homeSide))]:[game(1,n.homeSide)];
}
function baseNode(spec,a,b,autoOpen) {
  const n={...spec,entryA:a.id,entryB:b.id,status:'waiting',outcome:'pending',winner:null,loser:null,decider:null,needsDecider:false,needsDecision:false,games:[]};
  if(!a.resolved||!b.resolved)return n;
  requireCondition(a.id!==b.id,'INVALID_PAIR');
  if(a.id===null||b.id===null) {
    requireCondition(spec.kind==='knockout'&&spec.round===1,'INVALID_BYE');
    return {...n,status:'bye',outcome:'bye',winner:a.id??b.id};
  }
  return {...n,status:autoOpen||spec.kind==='table'?'open':'ready',games:initialGames(n)};
}
// Preserve results only if exact pair unchanged; changed downstream pairs are
// rebuilt from source truth. Any official downstream event blocks the mutation.
function reflow(stage,previous) {
  const old=new Map(previous.map(n=>[n.key,n])),byKey=new Map();
  const nodes=stage.plan.nodes.map(spec=>{
    const a=source(spec.sourceA,byKey),b=source(spec.sourceB,byKey);
    const fresh=baseNode(spec,a,b,stage.plan.rules.autoOpen===true);
    const p=old.get(spec.key);
    const same=p&&p.entryA===fresh.entryA&&p.entryB===fresh.entryB&&
      (p.status==='waiting')===(fresh.status==='waiting')&&(p.status==='bye')===(fresh.status==='bye');
    if(p&&!same)requireCondition(!actual(p),'DOWNSTREAM_OFFICIAL');
    const n=same?{...p,...spec}:fresh;byKey.set(n.key,n);return n;
  });
  return nodes;
}
function complete(n,side,outcome='played') {
  const winner=side===null?null:side==='A'?n.entryA:n.entryB;
  return {...n,status:'complete',outcome,winner,loser:side===null?null:side==='A'?n.entryB:n.entryA,needsDecider:false,needsDecision:false};
}
function evaluate(n) {
  const fresh={...n,status:'open',outcome:'pending',winner:null,loser:null,needsDecider:false,needsDecision:false};
  if(n.kind==='table') {
    const r=n.games[0].result;
    if(r.status==='scheduled')return fresh;
    return complete(fresh,r.winnerSide,scored(r)?'played':'closed');
  }
  if(n.games.some(g=>!scored(g.result)&&g.result.status!=='scheduled'))return {...fresh,needsDecision:true};
  if(n.series==='single') {
    const r=n.games[0].result;
    return scored(r)?complete(fresh,r.winnerSide):fresh;
  }
  if(n.series==='aggregate_two') {
    if(n.games.some(g=>!scored(g.result)))return fresh;
    const a=n.games.reduce((sum,g)=>sum+g.result.goalsA,0),b=n.games.reduce((sum,g)=>sum+g.result.goalsB,0);
    if(a!==b)return complete(fresh,a>b?'A':'B');
    return n.decider?complete(fresh,n.decider.winnerSide):{...fresh,needsDecider:true};
  }
  const target=n.series==='best_of_three'?2:3;
  const wins={A:0,B:0};
  for(const g of n.games)if(scored(g.result))wins[g.result.winnerSide]++;
  if(wins.A===target||wins.B===target)return complete(fresh,wins.A===target?'A':'B');
  const games=[...n.games];
  if(games.every(g=>scored(g.result)))games.push(game(games.length+1,games.length%2?other(n.homeSide):n.homeSide));
  return {...fresh,games};
}
export function createStageDraft(input) {
  return freeze({plan:stagePlan(input),status:'draft',revision:0,nodes:[],receipts:[],finalStandings:null,placements:null});
}
export function replaceStageDraft(stage,input,expectedRevision) {
  requireCondition(stage.status==='draft'&&stage.revision===expectedRevision,'STALE_OR_PUBLISHED');
  const plan=stagePlan(input);
  for(const k of ['organizationId','tournamentId','stageId'])requireCondition(plan[k]===stage.plan[k],'SCOPE_ID');
  return freeze({...stage,plan,revision:stage.revision+1});
}
// A preview version is the immutable draft revision. A caller may not publish
// a changed/stale draft. Repeated publication of the same revision is a no-op.
export function publishStage(stage,expectedRevision) {
  if(stage.status==='published'&&stage.revision===expectedRevision+1&&stage.receipts.length===0)return stage;
  requireCondition(stage.status==='draft'&&stage.revision===expectedRevision,'STALE_OR_PUBLISHED');
  return freeze({...stage,status:'published',revision:stage.revision+1,nodes:reflow(stage,[])});
}
const header=['id','expectedRevision','kind'];
const options={
 open:['nodeKey'],open_round:['round'],result:['nodeKey','number','result'],
 decide_tie:['nodeKey','winnerSide','decider'],technical_pass:['nodeKey','winnerSide','reason'],
 revert_result:['nodeKey','number','reason'],replace_entry:['oldEntryId','entry','pendingResult'],finalize:['manualOrders']
};
const reason=v=>typeof v==='string'&&/^[a-z0-9_]{1,80}$/.test(v);
function canonical(x) {
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
function commandShape(c) {
  requireCondition(c&&Object.hasOwn(options,c.kind)&&exactKeys(c,[...header,...options[c.kind]])&&isUniversalId(c.id)&&Number.isSafeInteger(c.expectedRevision)&&c.expectedRevision>=0,'COMMAND_INVALID');
  return canonical(c);
}
function pair(stage,key) {
  const n=stage.nodes.find(x=>x.key===key);requireCondition(n,'NODE_UNKNOWN');return n;
}
function setNode(stage,n) {return reflow(stage,stage.nodes.map(x=>x.key===n.key?n:x));}
function verifyDownstream(stage,key) {
  const affected=new Set([key]);
  for(const n of stage.nodes)if([n.sourceA,n.sourceB].some(s=>s.kind!=='entry'&&affected.has(s.key))) {
    requireCondition(!actual(n),'DOWNSTREAM_OFFICIAL');affected.add(n.key);
  }
}
function replaceEntry(stage,c) {
  requireCondition(c.pendingResult===false,'PENDING_RESULT');
  const old=stage.plan.entries.find(e=>e.id===c.oldEntryId);
  requireCondition(old&&exactKeys(c.entry,['id','playerId'])&&isUniversalId(c.entry.id)&&!stage.plan.entries.some(e=>e.id===c.entry.id||e.playerId===c.entry.playerId),'REPLACEMENT_INVALID');
  requireCondition(!stage.nodes.some(n=>(n.entryA===old.id||n.entryB===old.id)&&(actual(n)||n.status==='bye'||n.round>1&&n.kind!=='table')),'REPLACEMENT_STARTED');
  const p=stage.plan;
  const swap=id=>id===old.id?c.entry.id:id;
  const input={organizationId:p.organizationId,tournamentId:p.tournamentId,stageId:p.stageId,name:p.name,rules:p.rules,entries:p.entries.map(e=>e.id===old.id?c.entry:e),
    ...(p.draw?{draw:p.draw.map(swap),roundSeries:p.roundSeries,...(p.rules.thirdPlace?{bronzeSeries:p.bronzeSeries}:{})}:p.groups?{groups:p.groups.map(g=>g.map(swap))}:{})};
  const plan=stagePlan(input);
  // Preserve official fixtures of other players; the roster position stays stable.
  return {...stage,plan,nodes:reflow({...stage,plan},stage.nodes)};
}
export function applyStageCommand(stage,c) {
  const signature=commandShape(c), previous=stage.receipts.find(r=>r.id===c.id);
  if(previous){requireCondition(previous.signature===signature,'COMMAND_ID_REUSED');return stage;}
  requireCondition(stage.status==='published'&&c.expectedRevision===stage.revision,'STALE_OR_NOT_PUBLISHED');
  let next={...stage};
  if(c.kind==='open_round') {
    requireCondition(Number.isInteger(c.round)&&c.round>=1,'ROUND_INVALID');
    requireCondition(stage.nodes.some(n=>n.round===c.round&&n.status==='ready'),'NO_READY_MATCH');
    next.nodes=stage.nodes.map(n=>n.round===c.round&&n.status==='ready'?{...n,status:'open'}:n);
  } else if(c.kind==='replace_entry')next=replaceEntry(stage,c);
  else if(c.kind==='finalize') {
    requireCondition(stage.nodes.every(terminal),'STAGE_INCOMPLETE');
    requireCondition(Array.isArray(c.manualOrders),'MANUAL_ORDER');
    if(stage.plan.rules.format==='single_elimination') {
      requireCondition(c.manualOrders.length===0,'MANUAL_ORDER');
      const final=stage.nodes.find(n=>n.kind==='final'),bronze=stage.nodes.find(n=>n.kind==='bronze');
      requireCondition(final?.winner&&final.loser&&(!bronze||bronze.winner),'FINAL_UNRESOLVED');
      next.placements={champion:final.winner,runnerUp:final.loser,third:bronze?.winner??null,fourth:bronze?.loser??null};
    } else next.finalStandings=stageStandings(stage,c.manualOrders);
    next.status='completed';
  } else {
    const n=pair(stage,c.nodeKey);
    if(c.kind==='open') {
      requireCondition(n.status==='ready','NOT_READY');next.nodes=setNode(stage,{...n,status:'open'});
    } else if(c.kind==='result') {
      requireCondition(n.status==='open'&&!n.needsDecision&&!n.needsDecider,'NOT_OPEN');
      const r=parseGameResult(c.result),g=n.games.find(x=>x.number===c.number);
      requireCondition(g&&g.result.status==='scheduled'&&r&&r.status!=='scheduled','RESULT_INVALID');
      if(n.kind==='table'||n.series==='aggregate_two')requireCondition(r.decider===null,'DECIDER_NOT_ALLOWED');
      else if(scored(r))requireCondition(r.winnerSide!==null,'DECIDER_REQUIRED');
      next.nodes=setNode(stage,evaluate({...n,games:n.games.map(x=>x.number===c.number?{...x,result:r}:x)}));
    } else if(c.kind==='decide_tie') {
      requireCondition(n.status==='open'&&n.needsDecider&&['A','B'].includes(c.winnerSide)&&['penalties','golden_goal','organizer_rule'].includes(c.decider),'TIE_DECIDER_INVALID');
      next.nodes=setNode(stage,evaluate({...n,decider:{kind:c.decider,winnerSide:c.winnerSide}}));
    } else if(c.kind==='technical_pass') {
      requireCondition(n.kind!=='table'&&['ready','open'].includes(n.status)&&['A','B'].includes(c.winnerSide)&&reason(c.reason),'TECHNICAL_INVALID');
      next.nodes=setNode(stage,complete({...n,decider:null,games:n.games.map(g=>g.result.status==='scheduled'?{...g,result:emptyResult('cancelled')}:g)},c.winnerSide,'technical'));
    } else if(c.kind==='revert_result') {
      requireCondition(n.status!=='bye'&&n.outcome!=='technical'&&reason(c.reason),'REVERT_INVALID');
      const g=n.games.find(x=>x.number===c.number);
      requireCondition(g&&g.result.status!=='scheduled','REVERT_INVALID');
      verifyDownstream(stage,n.key);
      const series=n.series==='best_of_three'||n.series==='best_of_five';
      requireCondition(!series||!n.games.some(x=>x.number>c.number&&x.result.status!=='scheduled'),'LATER_GAME_OFFICIAL');
      const games=n.games.filter(x=>!series||x.number<=c.number).map(x=>x.number===c.number?{...x,result:emptyResult('scheduled')}:x);
      next.nodes=setNode(stage,evaluate({...n,decider:null,games}));
    }
  }
  return freeze({...next,revision:stage.revision+1,receipts:[...stage.receipts,{id:c.id,signature}]});
}
