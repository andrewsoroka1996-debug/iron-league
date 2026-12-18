import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
import {officialStageEnabled,parseOfficialRequest,hydrateOfficialStage,planOfficialCommand,officialStageView} from '../lib/universal-official-stage.mjs';
const oid=randomUUID(),tid=randomUUID();
const names=n=>Array.from({length:n},(_,i)=>'player-'+i);
const ko=(n,more={})=>({version:1,format:'single_elimination',participantCount:n,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true,...more});
const table=(n,more={})=>({version:1,format:'league',participantCount:n,circles:1,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference','goals_for'],...more});
const result=(a,b,kind='played',decider=null,side=null)=>({status:kind,goalsA:a,goalsB:b,decider,winnerSide:a>b?'A':b>a?'B':side});
const empty={status:'closed_unplayed',goalsA:null,goalsB:null,decider:null,winnerSide:null};
function fixture(rules,extra={}){
 const playerIds=names(rules.participantCount),p=prepareUniversalConstructor({requestId:tid,title:'Cup',name:'Stage',rules,playerIds,...extra},oid,playerIds);
 const scope={orgId:oid,tournamentId:tid,stageId:p.stage.plan.stageId};
 let raw={organizationId:oid,tournamentId:tid,stageId:scope.stageId,status:'published',revision:1,tournamentStatus:'published',tournamentRevision:1,configuration:p.configuration,entries:p.stage.plan.entries,nodes:p.stage.nodes,finalSummary:null,allStagesCompleted:false,reverts:[]};
 const req=(kind,args={})=>({...scope,op:'apply',page:0,tournamentRevision:raw.tournamentRevision,command:{id:randomUUID(),expectedRevision:raw.revision,kind,...args}});
 const run=(kind,args={})=>{const r=req(kind,args);assert.deepEqual(parseOfficialRequest(r),r);const p=planOfficialCommand(raw,r);
  const changes=new Map(p.changes.map(c=>[c.before.key,c.after]));
  raw={...raw,nodes:raw.nodes.map(n=>changes.get(n.key)??n),revision:raw.revision+(p.completeTournament?0:1),tournamentRevision:raw.tournamentRevision+1,
   ...(p.finalSummary?{finalSummary:p.finalSummary,status:'completed',allStagesCompleted:true}:{}),...(p.completeTournament?{tournamentStatus:'completed'}:{})};
  return {id:r.command.id,command:r.command,changes:p.changes,summary:p.finalSummary};};
 return {scope,get raw(){return raw;},set raw(v){raw=v;},req,run,goals:(key,number,a,b,kind='played')=>run('result',{nodeKey:key,number,result:result(a,b,kind)})};
}
test('gate defaults closed and refuses browser projection and identity injection',()=>{
 const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED:'true'};
 assert.equal(officialStageEnabled({}),false);assert.equal(officialStageEnabled(env),true);
 for(const key of ['IRON_LEAGUE_UNIVERSAL_RESULTS_ENABLED','IRON_LEAGUE_UNIVERSAL_RESULTS_SCHEMA_VERIFIED','IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED'])assert.equal(officialStageEnabled({...env,[key]:'false'}),false);
 const f=fixture(ko(4)),r=f.req('result',{nodeKey:'r1-p1',number:1,result:result(3,1)});
 for(const x of [{...r,changes:[]},{...r,p_user:randomUUID()},{...r,command:{...r.command,result:{...r.command.result,status:'cancelled'}}},{...r,command:{...r.command,number:6}}])assert.equal(parseOfficialRequest(x),null);
 assert.throws(()=>planOfficialCommand(f.raw,{...r,tournamentRevision:0}),/STALE/);
 assert.throws(()=>hydrateOfficialStage({...f.raw,organizationId:randomUUID()},f.scope),/SCOPE/);
});
test('6 players, BYEs, manual opening, single knockout and bronze',()=>{
 const f=fixture(ko(6,{autoOpen:false,thirdPlace:true}));
 assert.equal(f.raw.nodes.filter(n=>n.status==='bye').length,2);
 assert.equal(f.raw.nodes.filter(n=>n.status==='ready').length,3);
 while(f.raw.nodes.some(n=>n.status!=='complete'&&n.status!=='bye')){
  const n=f.raw.nodes.find(n=>n.status==='ready'||n.status==='open');assert.ok(n);
  if(n.status==='ready')f.run('open',{nodeKey:n.key});else f.goals(n.key,1,2,1);
 }
 f.run('finalize',{manualOrders:[]});assert.ok(f.raw.finalSummary.placements.third);
 f.run('complete_tournament');assert.equal(f.raw.tournamentStatus,'completed');
 assert.throws(()=>planOfficialCommand(f.raw,f.req('result',{nodeKey:'bronze',number:1,result:result(3,0)})),/STALE/);
});
test('aggregate tie: score remains factual, explicit decider, revert and exact restore',()=>{
 const f=fixture(ko(4,{series:'aggregate_two'}));
 f.goals('r1-p1',1,2,1);f.goals('r1-p1',2,1,2);
 assert.equal(f.raw.nodes[0].needsDecider,true);
 f.run('decide_tie',{nodeKey:'r1-p1',winnerSide:'B',decider:'penalties'});
 const original=f.raw.nodes[0];
 const ev=f.run('revert_result',{nodeKey:'r1-p1',number:2,reason:'wrong_result'});
 assert.equal(f.raw.nodes[0].games[1].result.status,'scheduled');
 f.raw={...f.raw,restoreEvent:ev};
 f.run('restore_result',{nodeKey:'r1-p1',number:2,eventId:ev.id});
 assert.deepEqual(f.raw.nodes[0],original);
});
test('restore denies changed series and stale event identity',()=>{
 const f=fixture(ko(4,{series:'aggregate_two'}));
 f.goals('r1-p1',1,1,1);f.goals('r1-p1',2,2,1);
 const ev=f.run('revert_result',{nodeKey:'r1-p1',number:2,reason:'wrong_result'});
 f.run('revert_result',{nodeKey:'r1-p1',number:1,reason:'wrong_result'});
 f.goals('r1-p1',1,3,1);f.raw={...f.raw,restoreEvent:ev};
 assert.throws(()=>f.run('restore_result',{nodeKey:'r1-p1',number:2,eventId:ev.id}),/RESTORE_SERIES_CHANGED/);
 assert.throws(()=>f.run('restore_result',{nodeKey:'r1-p1',number:2,eventId:randomUUID()}),/RESTORE_EVENT/);
});
test('reflow after cancel and no modification to officially decided downstream',()=>{
 const f=fixture(ko(4));f.goals('r1-p1',1,3,0);f.goals('r1-p2',1,2,1);
 const ev=f.run('revert_result',{nodeKey:'r1-p1',number:1,reason:'wrong_result'});
 assert.equal(f.raw.nodes[2].status,'waiting');
 f.raw={...f.raw,restoreEvent:ev};f.run('restore_result',{nodeKey:'r1-p1',number:1,eventId:ev.id});
 assert.equal(f.raw.nodes[2].status,'open');
 f.goals('r2-p1',1,1,0);
 assert.throws(()=>f.run('revert_result',{nodeKey:'r1-p1',number:1,reason:'wrong_result'}),/DOWNSTREAM_OFFICIAL/);
});
test('BO5 only materializes necessary matches and technical closed pass is not scored',()=>{
 const f=fixture(ko(4,{series:'best_of_five'}));f.goals('r1-p1',1,2,0);f.goals('r1-p1',2,0,1);f.goals('r1-p1',3,3,0);f.goals('r1-p1',4,2,0);
 assert.equal(f.raw.nodes[0].games.length,4);assert.equal(f.raw.nodes[0].status,'complete');
 f.run('result',{nodeKey:'r1-p2',number:1,result:empty});assert.equal(f.raw.nodes[1].needsDecision,true);
 f.run('technical_pass',{nodeKey:'r1-p2',winnerSide:'A',reason:'organizer_decision'});
 assert.equal(f.raw.nodes[1].games[0].result.status,'closed_unplayed');
 assert.equal(f.raw.nodes[2].status,'open');
});
test('league results, technical score distinct, closed unplayed no stats',()=>{
 const f=fixture(table(2,{circles:2}));f.goals(f.raw.nodes[0].key,1,3,0,'technical_score');
 f.run('result',{nodeKey:f.raw.nodes[1].key,number:1,result:empty});
 const view=officialStageView(f.raw,f.scope,0);
 assert.equal(view.standings[0].rows[0].played,1);assert.equal(view.standings[0].rows[0].realPlayed,0);
 assert.equal(view.standings[0].rows[0].points,3);
 f.run('finalize',{manualOrders:[]});assert.equal(f.raw.finalSummary.standings[0].rows[0].rank,1);
});
test('manual tied standings required to freeze awards, group 3+5 two circles',()=>{
 const f=fixture({version:1,format:'groups',participantCount:8,groupSizes:[3,5],circles:2,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference']});
 assert.equal(f.raw.nodes.length,26);
 for(const n of f.raw.nodes)f.goals(n.key,1,1,1);
 assert.throws(()=>f.run('finalize',{manualOrders:[]}),/MANUAL_ORDER_REQUIRED/);
 const view=officialStageView(f.raw,f.scope,0),orders=view.standings.flatMap(g=>g.unresolved.map(order=>({groupNo:g.groupNo,order:[...order].reverse()})));
 f.run('finalize',{manualOrders:orders});assert.deepEqual(f.raw.finalSummary.standings.map(g=>g.rows.map(r=>r.entryId)),orders.map(o=>o.order));
});
test('8064 fixtures, result delta only changes one, bounded view',()=>{
 const f=fixture(table(64,{circles:4}));const r=f.goals(f.raw.nodes[0].key,1,2,1);
 assert.equal(r.changes.length,1);assert.equal(officialStageView(f.raw,f.scope,0).nodes.length,20);assert.equal(officialStageView(f.raw,f.scope,403).nodes.length,4);
});
test('SQL static: deliberately review-only, shared fences, exact before, scoped mutations, no API grants',()=>{
 const s=readFileSync(new URL('../sql/REVIEW-ONLY-universal-u3-official-stage.sql',import.meta.url),'utf8');
 assert.match(s,/U3 REVIEW ONLY: execution not authorized/);assert.match(s,/ROLLBACK;\s*$/);
 assert.doesNotMatch(s,/\bGRANT\s+(?:EXECUTE|SELECT|ALL|USAGE)\b/i);
 for(const expected of ['il_verified_request_discord_v53','iron-league:universal:publish:','FOR SHARE','FOR UPDATE','IS DISTINCT FROM v_before','projection mismatch','Downstream history exists','ON DELETE SET NULL','FORCE ROW LEVEL SECURITY','v_restore_played_at'])assert.ok(s.toLowerCase().includes(expected.toLowerCase()),expected);
 assert.doesNotMatch(s,/(?:UPDATE|DELETE FROM|INSERT INTO)\s+(?:public\.|auth\.|storage\.)/i);
});
test('server route only accepts commands, and separate result gates',()=>{
 const s=readFileSync(new URL('../app/api/universal-stage/route.ts',import.meta.url),'utf8');
 for(const expected of ['getUser()','identities.length===1','adminRequestOriginAllowed','parseOfficialRequest','p_changes:plan.changes','p_summary:plan.finalSummary','officialStageEnabled','planOfficialCommand'])assert.ok(s.includes(expected),expected);
 assert.doesNotMatch(s,/p_changes:\s*(?:req|raw)\./);
});
