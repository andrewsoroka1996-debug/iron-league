// Standings are derived exclusively from official scored outcomes, never BYE,
// closed_unplayed, scheduled, cancelled, or an unscored technical advance.
import {parseGameResult} from './universal-tournament-contract.mjs';
import {requireCondition,freeze,clone} from './universal-draw-calendar.mjs';
const scored=r=>r.status==='played'||r.status==='technical_score';
const blank=id=>({entryId:id,played:0,realPlayed:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDifference:0,points:0});
function add(a,b,r,points) {
  a.played++;b.played++;
  if(r.status==='played'){a.realPlayed++;b.realPlayed++;}
  a.goalsFor+=r.goalsA;a.goalsAgainst+=r.goalsB;b.goalsFor+=r.goalsB;b.goalsAgainst+=r.goalsA;
  if(r.goalsA>r.goalsB){a.wins++;b.losses++;a.points+=points.win;b.points+=points.loss;}
  else if(r.goalsB>r.goalsA){b.wins++;a.losses++;b.points+=points.win;a.points+=points.loss;}
  else{a.draws++;b.draws++;a.points+=points.draw;b.points+=points.draw;}
  a.goalDifference=a.goalsFor-a.goalsAgainst;b.goalDifference=b.goalsFor-b.goalsAgainst;
}
function partition(block,metric) {
  const buckets=new Map();
  for(const row of block){const value=metric(row);if(!buckets.has(value))buckets.set(value,[]);buckets.get(value).push(row);}
  return [...buckets.keys()].sort((a,b)=>b-a).map(k=>buckets.get(k));
}
function headToHead(block,matches,points) {
  const ids=new Set(block.map(r=>r.entryId));
  const mutual=matches.filter(m=>ids.has(m.entryA)&&ids.has(m.entryB));
  // Skip the criterion if mutual fixtures are not all scored (including a
  // closed-without-score fixture). Never favor an incomplete mini-table.
  if(!mutual.length||mutual.some(m=>!scored(m.result)))return [block];
  const mini=new Map(block.map(r=>[r.entryId,blank(r.entryId)]));
  for(const m of mutual)add(mini.get(m.entryA),mini.get(m.entryB),m.result,points);
  return partition(block,r=>mini.get(r.entryId).points);
}
function ranked(ids,matches,rules,manualOrders) {
  const rows=new Map(ids.map(id=>[id,blank(id)]));
  const seen=new Set();
  for(const m of matches) {
    requireCondition(!seen.has(m.key)&&rows.has(m.entryA)&&rows.has(m.entryB)&&m.entryA!==m.entryB,'TABLE_FIXTURE');
    seen.add(m.key);
    requireCondition(parseGameResult(m.result)&&m.result.decider===null,'TABLE_RESULT');
    if(scored(m.result))add(rows.get(m.entryA),rows.get(m.entryB),m.result,rules.points);
  }
  let blocks=partition([...rows.values()],r=>r.points);
  for(const criterion of rules.tieBreaks)blocks=blocks.flatMap(block=>{
    if(block.length===1)return [block];
    if(criterion==='head_to_head')return headToHead(block,matches,rules.points);
    return partition(block,r=>r[{goal_difference:'goalDifference',goals_for:'goalsFor',wins:'wins'}[criterion]]);
  });
  requireCondition(Array.isArray(manualOrders),'MANUAL_ORDER');
  const consumed=new Set();
  blocks=blocks.flatMap(block=>{
    if(block.length===1)return [block];
    const ids=new Set(block.map(r=>r.entryId));
    const i=manualOrders.findIndex(order=>Array.isArray(order)&&order.length===ids.size&&new Set(order).size===ids.size&&order.every(id=>ids.has(id)));
    if(i<0)return [block];
    consumed.add(i);return manualOrders[i].map(id=>[rows.get(id)]);
  });
  requireCondition(consumed.size===manualOrders.length,'MANUAL_ORDER');
  let rank=1;
  const unresolved=[];
  const result=blocks.flatMap(block=>{
    if(block.length>1)unresolved.push(block.map(x=>x.entryId));
    const out=block.map(row=>({...row,rank,tied:block.length>1}));rank+=block.length;return out;
  });
  return {rows:result,unresolved};
}
export function stageStandings(stage,manualOrders=[]) {
  if(stage.status==='completed'&&stage.finalStandings!==null) {
    requireCondition(Array.isArray(manualOrders)&&manualOrders.length===0,'TABLE_FINALIZED');
    return stage.finalStandings;
  }
  const {plan,nodes}=stage;
  requireCondition(stage.status!=='draft'&&plan.rules.format!=='single_elimination'&&Array.isArray(nodes)&&Array.isArray(manualOrders),'NOT_TABLE');
  requireCondition(!manualOrders.length||nodes.every(n=>n.status==='complete'),'TABLE_INCOMPLETE');
  const sets=plan.groups??[plan.entries.map(e=>e.id)];
  const used=new Set();
  const out=sets.map((ids,i)=>{
    const groupNo=plan.groups?i+1:null;
    const matches=nodes.filter(n=>n.groupNo===groupNo).map(n=>{
      requireCondition(n.games.length===1,'TABLE_FIXTURE');return {key:n.key,entryA:n.entryA,entryB:n.entryB,result:n.games[0].result};
    });
    const orders=manualOrders.filter((item,j)=>{
      if(item?.groupNo!==groupNo)return false;used.add(j);return true;
    }).map(item=>item.order);
    return {groupNo,...ranked(ids,matches,plan.rules,orders),complete:matches.every(m=>m.result.status!=='scheduled')};
  });
  requireCondition(used.size===manualOrders.length,'MANUAL_GROUP');
  return freeze(clone(out));
}
