import test from 'node:test';
import assert from 'node:assert/strict';
import {stagePlan,stageTemplate,bracketSize,defaultKnockoutDraw,randomKnockoutDraw,validateDraw,groupDraw,roundRobin} from '../lib/universal-draw-calendar.mjs';
import {createStageDraft,replaceStageDraft,publishStage,applyStageCommand} from '../lib/universal-stage-engine.mjs';
import {stageStandings} from '../lib/universal-standings.mjs';
import {createTournamentDraft,applyTournamentCommand,eligibleSourcePlayers} from '../lib/universal-tournament-engine.mjs';
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=id(1),tournament=id(2),stageId=id(3);
const roster=n=>Array.from({length:n},(_,i)=>({id:id(100+i),playerId:'player-'+(i+1)}));
const knockout=(n,more={})=>({version:1,format:'single_elimination',participantCount:n,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true,...more});
const league=(n,more={})=>({version:1,format:'league',participantCount:n,circles:2,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference','goals_for'],...more});
const config=(rules,extra={})=>({organizationId:org,tournamentId:tournament,stageId,rules,entries:roster(rules.participantCount),...extra});
let sequence=100000;
const cmd=(s,kind,fields={})=>({id:id(sequence++),expectedRevision:s.revision,kind,...fields});
const apply=(s,kind,fields={})=>applyStageCommand(s,cmd(s,kind,fields));
const start=(rules,extra={})=>publishStage(createStageDraft(config(rules,extra)),0);
const score=(a=2,b=0,decider=null,winnerSide=a>b?'A':a<b?'B':null,status='played')=>({status,goalsA:a,goalsB:b,decider,winnerSide});
const empty=status=>({status,goalsA:null,goalsB:null,decider:null,winnerSide:null});
const result=(s,n,number=1,r=score())=>apply(s,'result',{nodeKey:typeof n==='string'?n:n.key,number,result:r});
const finalize=(s,manualOrders=[])=>apply(s,'finalize',{manualOrders});
const finishGames=(s,choose=()=>score())=>{
 let count=0;
 for(;;) {
   const node=s.nodes.find(n=>n.status==='open'&&!n.needsDecision&&!n.needsDecider&&n.games.some(g=>g.result.status==='scheduled'));
   if(!node)break;
   const g=node.games.find(g=>g.result.status==='scheduled');
   s=result(s,node,g.number,choose(node,g));assert.ok(++count<20000);
 }
 return s;
};
const allGames=s=>s.nodes.flatMap(n=>n.games);
const pairKey=(a,b)=>[a,b].sort().join(':');
for(let n=4;n<=64;n++)test('SE full simulation '+n,()=>{
 const rules=knockout(n),ids=roster(n).map(e=>e.id),draw=defaultKnockoutDraw(ids);
 assert.equal(draw.length,bracketSize(n));assert.equal(draw.filter(x=>x===null).length,bracketSize(n)-n);
 const initial=start(rules,{draw});
 assert.equal(initial.nodes.filter(x=>x.status==='bye').length,bracketSize(n)-n);
 assert.equal(initial.nodes.filter(x=>x.status==='bye').flatMap(x=>x.games).length,0);
 const done=finalize(finishGames(initial));
 assert.equal(done.status,'completed');assert.ok(done.placements.champion!==done.placements.runnerUp);
 assert.equal(allGames(done).length,n-1);assert.equal(allGames(done).filter(g=>g.result.status==='played').length,n-1);
 assert.equal(initial.revision,1);assert.ok(Object.isFrozen(done.nodes[0].games));
});
test('random draw is valid for all participant counts, custom draw guards',()=>{
 for(let n=4;n<=64;n++) {
   const ids=roster(n).map(e=>e.id),slots=randomKnockoutDraw(ids,m=>m-1);
   assert.deepEqual(validateDraw(ids,slots),slots);
 }
 const ids=roster(5).map(e=>e.id),good=[ids[0],null,ids[1],ids[2],ids[3],null,null,ids[4]];
 assert.deepEqual(validateDraw(ids,good),good);
 assert.throws(()=>validateDraw(ids,[null,null,ids[0],ids[1],ids[2],null,ids[3],ids[4]]),/BYE_BYE/);
 assert.throws(()=>validateDraw(ids,[ids[0],ids[0],ids[1],ids[2],ids[3],null,null,ids[4]]),/DRAW_ROSTER/);
 const holes=[...good];delete holes[1];assert.throws(()=>validateDraw(ids,holes),/DRAW_SIZE/);
 assert.throws(()=>randomKnockoutDraw(ids,()=>100),/RANDOM_RANGE/);
 assert.ok(validateDraw(ids,randomKnockoutDraw(ids)));
});
test('preview frozen, revision and template copy only configuration',()=>{
 const rules=knockout(8,{thirdPlace:true}),raw=config(rules,{roundSeries:{1:'best_of_three'},bronzeSeries:'single'});
 const draft=createStageDraft(raw);
 raw.entries[0].playerId='changed';rules.participantCount=6;
 assert.equal(draft.plan.entries[0].playerId,'player-1');assert.equal(draft.plan.rules.participantCount,8);
 const template=stageTemplate(draft.plan);
 assert.deepEqual(Object.keys(template).sort(),['bronzeSeries','roundSeries','rules']);
 const replaced=replaceStageDraft(draft,config(knockout(6)),0);
 assert.throws(()=>publishStage(replaced,0),/STALE/);
 const s=publishStage(replaced,1);assert.equal(publishStage(s,1),s);
 assert.throws(()=>replaceStageDraft(s,config(knockout(4)),2),/STALE/);
});
test('series configurations and bronze: 16 participants 2-leg to single final = 29',()=>{
 let s=start(knockout(16,{series:'aggregate_two'}));s=finalize(finishGames(s));
 assert.equal(allGames(s).length,29);
 let b=start(knockout(8,{series:'aggregate_two',finalSeries:'single',thirdPlace:true}),{roundSeries:{1:'best_of_three'},bronzeSeries:'best_of_five'});
 b=finalize(finishGames(b));
 assert.equal(allGames(b).length,16); // 4*2 + 2*2 + 1 + 3
 assert.ok(b.placements.third&&b.placements.fourth);
 assert.equal(new Set(Object.values(b.placements)).size,4);
});
test('aggregate tie decider separate, exact score retained, reversed legs',()=>{
 let s=start(knockout(4,{series:'aggregate_two'})),n=s.nodes[0];
 assert.deepEqual(n.games.map(g=>g.homeSide),['A','B']);
 s=result(s,n,2,score(0,1));s=result(s,n,1,score(1,0));
 assert.equal(s.nodes[0].needsDecider,true);assert.equal(s.nodes.find(x=>x.kind==='final').status,'waiting');
 s=apply(s,'decide_tie',{nodeKey:n.key,winnerSide:'B',decider:'penalties'});
 assert.equal(s.nodes[0].winner,n.entryB);assert.deepEqual(s.nodes[0].games.map(g=>[g.result.goalsA,g.result.goalsB]),[[1,0],[0,1]]);
 assert.throws(()=>apply(s,'decide_tie',{nodeKey:n.key,winnerSide:'A',decider:'penalties'}),/TIE_DECIDER_INVALID/);
});
for(const series of ['best_of_three','best_of_five'])test(series+' reaches deciding game only when required',()=>{
 let s=start(knockout(4,{series}));const key=s.nodes[0].key,target=series==='best_of_three'?2:3;
 assert.equal(s.nodes[0].games.length,1);
 for(let i=1;i<2*target;i++){
   const a=i%2===1;s=result(s,key,i,a?score(1,0):score(0,1));
 }
 const n=s.nodes[0];assert.equal(n.status,'complete');assert.equal(n.games.length,2*target-1);
 assert.equal(n.winner,n.entryA);assert.throws(()=>result(s,key,2*target),/NOT_OPEN/);
});
test('manual open stage, rounds, explicit publication and technical pass',()=>{
 let s=start(knockout(5,{autoOpen:false}));
 const first=s.nodes.find(n=>n.status==='ready');
 assert.throws(()=>result(s,first),/NOT_OPEN/);
 s=apply(s,'open',{nodeKey:first.key});s=result(s,first,1,empty('closed_unplayed'));
 assert.equal(s.nodes.find(n=>n.key===first.key).needsDecision,true);
 s=apply(s,'technical_pass',{nodeKey:first.key,winnerSide:'B',reason:'withdrawal'});
 const n=s.nodes.find(x=>x.key===first.key);assert.equal(n.outcome,'technical');assert.equal(n.winner,first.entryB);
 assert.equal(n.games[0].result.status,'closed_unplayed');
 const candidate=s.nodes.find(x=>x.status==='ready');s=apply(s,'open_round',{round:candidate.round});
 assert.ok(s.nodes.filter(n=>n.round===candidate.round&&n.status==='ready').length===0);
});
test('idempotency, stale command, and no unresolved winner or extra game',()=>{
 let s=start(knockout(4));const n=s.nodes[0];
 const c=cmd(s,'result',{nodeKey:n.key,number:1,result:score()});const next=applyStageCommand(s,c);
 assert.equal(applyStageCommand(next,c),next);
 assert.throws(()=>applyStageCommand(next,{...c,result:score(0,1)}),/COMMAND_ID_REUSED/);
 assert.throws(()=>applyStageCommand(next,{...c,id:id(sequence++)}),/STALE/);
 assert.throws(()=>result(s,n,1,score(0,0)),/DECIDER_REQUIRED/);
 assert.throws(()=>result(s,n,2),/RESULT_INVALID/);
 assert.throws(()=>finalize(next),/STAGE_INCOMPLETE/);
});
test('revert resets unplayed downstream, refuses to break confirmed downstream',()=>{
 let s=start(knockout(4));const a=s.nodes[0].key,b=s.nodes[1].key;
 s=result(result(s,a),b);const final=s.nodes.find(n=>n.kind==='final');assert.equal(final.status,'open');
 const snapshot=s;s=apply(s,'revert_result',{nodeKey:a,number:1,reason:'wrong_score'});
 assert.equal(s.nodes.find(n=>n.kind==='final').status,'waiting');
 assert.equal(s.nodes.find(n=>n.kind==='final').games.length,0);
 s=result(s,a,1,score(0,2));assert.notEqual(s.nodes.find(n=>n.kind==='final').entryA,final.entryA);
 const completed=result(snapshot,final);
 assert.throws(()=>apply(completed,'revert_result',{nodeKey:a,number:1,reason:'wrong_score'}),/DOWNSTREAM_OFFICIAL/);
});
test('BO correction refuses a later official game, removes later scheduled',()=>{
 let s=start(knockout(4,{series:'best_of_three'})),key=s.nodes[0].key;
 s=result(s,key);assert.equal(s.nodes[0].games.length,2);
 const corrected=apply(s,'revert_result',{nodeKey:key,number:1,reason:'wrong_score'});
 assert.equal(corrected.nodes[0].games.length,1);
 s=result(s,key,2,score(0,1));
 assert.throws(()=>apply(s,'revert_result',{nodeKey:key,number:1,reason:'wrong_score'}),/LATER_GAME_OFFICIAL/);
});
test('replacement before play, reject BYE advancement/pending/official',()=>{
 let s=start(knockout(5)),n=s.nodes.find(x=>x.status==='open'),bye=s.nodes.find(x=>x.status==='bye');
 const entry={id:id(999),playerId:'new-player'};
 assert.throws(()=>apply(s,'replace_entry',{oldEntryId:bye.winner,entry,pendingResult:false}),/REPLACEMENT_STARTED/);
 assert.throws(()=>apply(s,'replace_entry',{oldEntryId:n.entryA,entry,pendingResult:true}),/PENDING_RESULT/);
 const r=apply(s,'replace_entry',{oldEntryId:n.entryA,entry,pendingResult:false});
 assert.equal(r.nodes.find(x=>x.key===n.key).entryA,entry.id);
 assert.throws(()=>apply(result(s,n),'replace_entry',{oldEntryId:n.entryA,entry,pendingResult:false}),/REPLACEMENT_STARTED/);
});
for(let n=2;n<=64;n++)test('round robin all sizes and circles '+n,()=>{
 const ids=roster(n).map(e=>e.id);
 for(let circles=1;circles<=4;circles++){
   const matches=roundRobin(ids,circles),pairs=new Map(),rounds=new Map(),home=new Map(ids.map(i=>[i,0]));
   assert.equal(matches.length,circles*n*(n-1)/2);
   for(const m of matches) {
     const pair=pairKey(m.entryA,m.entryB);const list=pairs.get(pair)??[];list.push(m.homeSide);pairs.set(pair,list);
     const r=rounds.get(m.round)??new Set();assert.ok(!r.has(m.entryA)&&!r.has(m.entryB));r.add(m.entryA);r.add(m.entryB);rounds.set(m.round,r);
     const h=m.homeSide==='A'?m.entryA:m.entryB;home.set(h,home.get(h)+1);
   }
   assert.equal(pairs.size,n*(n-1)/2);for(const list of pairs.values())assert.equal(list.length,circles);
   for(const list of pairs.values())for(let i=1;i<list.length;i++)assert.notEqual(list[i],list[i-1]);
   for(const h of home.values())assert.ok(Math.abs(h-(n-1)*circles/2)<=0.5);
 }
});
test('16 league two circles 240 real games and table accounting',()=>{
 let s=start(league(16));assert.equal(s.nodes.length,240);
 s=finalize(finishGames(s));const rows=s.finalStandings[0].rows;
 assert.equal(rows.length,16);assert.ok(rows.every(r=>r.played===30&&r.realPlayed===30));
 assert.equal(rows.reduce((a,r)=>a+r.wins,0),240);assert.equal(rows.reduce((a,r)=>a+r.points,0),720);
 assert.equal(rows.reduce((a,r)=>a+r.goalsFor,0),480);
});
test('technical and closed table outcomes, no phantom stats; manual equal ranking frozen',()=>{
 let s=start(league(3,{circles:1}));
 s=result(s,s.nodes[0],1,score(3,0,null,'A','technical_score'));
 s=result(s,s.nodes[1],1,empty('closed_unplayed'));
 s=result(s,s.nodes[2],1,empty('cancelled'));
 const rows=stageStandings(s)[0].rows;
 assert.equal(rows.reduce((a,r)=>a+r.played,0),2);
 assert.equal(rows.reduce((a,r)=>a+r.realPlayed,0),0);
 assert.equal(rows.reduce((a,r)=>a+r.points,0),3);
 let tie=finishGames(start(league(4,{circles:1})),()=>score(0,0));
 const tied=stageStandings(tie)[0];assert.equal(tied.unresolved.length,1);assert.ok(tied.rows.every(r=>r.rank===1&&r.tied));
 const order=[...tied.unresolved[0]].reverse();
 assert.throws(()=>finalize(tie,[{groupNo:null,order:order.slice(1)}]),/MANUAL_ORDER/);
 tie=finalize(tie,[{groupNo:null,order}]);assert.deepEqual(stageStandings(tie)[0].rows.map(r=>r.entryId),order);
 assert.deepEqual(tie.finalStandings[0].rows.map(r=>r.rank),[1,2,3,4]);
});
test('head-to-head points applied within tied block only, incomplete mutual fixture is not used',()=>{
 // Four players, P1 beats P2, loses P3; P2 beats P3, loses P1;
 // P3 wins P1, loses P2; use P4 to create equal P1/P2 distinct P3.
 let s=start(league(4,{circles:1,tieBreaks:['head_to_head']}));
 const p=s.plan.entries.map(e=>e.id);
 const winners=new Map([[pairKey(p[0],p[1]),p[0]],[pairKey(p[0],p[2]),p[2]],[pairKey(p[0],p[3]),p[0]],[pairKey(p[1],p[2]),p[1]],[pairKey(p[1],p[3]),p[1]],[pairKey(p[2],p[3]),null]]);
 for(const n of s.nodes){const w=winners.get(pairKey(n.entryA,n.entryB));s=result(s,n,1,w===null?score(0,0):w===n.entryA?score(1,0):score(0,1));}
 const rows=stageStandings(s)[0].rows;assert.equal(rows[0].entryId,p[0]);assert.equal(rows[1].entryId,p[1]);
 const incomplete=start(league(4,{circles:1,tieBreaks:['head_to_head']}));
 const standings=stageStandings(incomplete)[0];assert.equal(standings.unresolved[0].length,4);
 assert.throws(()=>stageStandings(incomplete,[{groupNo:null,order:p}]),/TABLE_INCOMPLETE/);
});
test('groups uneven sizes, global position uniqueness, reject wrong membership',()=>{
 const rules=league(9,{format:'groups',groupSizes:[2,3,4],circles:2}),ids=roster(9).map(e=>e.id);
 const groups=groupDraw(ids,rules.groupSizes,n=>n-1),plan=stagePlan(config(rules,{groups}));
 assert.equal(plan.nodes.length,20);
 assert.equal(new Set(plan.nodes.map(n=>n.round+':'+n.position)).size,plan.nodes.length);
 const wrong=groups.map(g=>[...g]);wrong[1][0]=wrong[0][0];assert.throws(()=>stagePlan(config(rules,{groups:wrong})),/GROUP_ROSTER/);
 const done=finalize(finishGames(start(rules,{groups})));assert.deepEqual(done.finalStandings.map(g=>g.rows.length),[2,3,4]);
});
test('32 groups participants -> manual 16 SE, 96+29=125, no automatic top selection',()=>{
 let t=createTournamentDraft({organizationId:org,tournamentId:tournament,title:'Simulation'});
 const tapply=(kind,fields={})=>{t=applyTournamentCommand(t,cmd(t,kind,fields));};
 const rules=league(32,{format:'groups',groupSizes:Array(8).fill(4)});
 tapply('add_stage',{input:config(rules),sourceIds:[]});tapply('publish_stage',{stageId,expectedStageRevision:0});
 for(;;){
   const s=t.stages[0].stage,n=s.nodes.find(n=>n.status==='open');if(!n)break;
   tapply('stage_command',{stageId,command:cmd(s,'result',{nodeKey:n.key,number:1,result:score()})});
 }
 tapply('stage_command',{stageId,command:cmd(t.stages[0].stage,'finalize',{manualOrders:[]})});
 const source=t.stages[0].stage;
 assert.equal(source.nodes.length,96);
 const selected=source.finalStandings.flatMap(g=>g.rows.slice(-2).map(r=>source.plan.entries.find(e=>e.id===r.entryId)));
 const knockoutId=id(4),input=config(knockout(16,{series:'aggregate_two'}),{stageId:knockoutId,entries:selected});
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'add_stage',{input:{...input,entries:[...selected.slice(1),{id:id(777),playerId:'outsider'}]},sourceIds:[stageId]})),/SOURCE_INELIGIBLE/);
 tapply('add_stage',{input,sourceIds:[stageId]});tapply('publish_stage',{stageId:knockoutId,expectedStageRevision:0});
 for(;;){
   const s=t.stages[1].stage,n=s.nodes.find(n=>n.status==='open'&&n.games.some(g=>g.result.status==='scheduled'));if(!n)break;
   const g=n.games.find(g=>g.result.status==='scheduled');
   tapply('stage_command',{stageId:knockoutId,command:cmd(s,'result',{nodeKey:n.key,number:g.number,result:score()})});
 }
 tapply('stage_command',{stageId:knockoutId,command:cmd(t.stages[1].stage,'finalize',{manualOrders:[]})});
 assert.equal(allGames(t.stages[1].stage).length,29);assert.equal(allGames(t.stages[0].stage).length+allGames(t.stages[1].stage).length,125);
 assert.equal(t.stages[0].stage,source);tapply('finalize_tournament');assert.equal(t.status,'completed');
});
test('source eligibility same org, stale/cycle/scope and source completion guards',()=>{
 const s=finalize(finishGames(start(knockout(4))));
 assert.deepEqual(eligibleSourcePlayers(org,[s]),roster(4).map(e=>e.playerId));
 assert.throws(()=>eligibleSourcePlayers(id(999),[s]),/SCOPE/);
 assert.throws(()=>eligibleSourcePlayers(org,[s,s]),/SOURCE_DUPLICATE/);
 assert.throws(()=>eligibleSourcePlayers(org,[start(knockout(4))]),/NOT_COMPLETED/);
 let t=createTournamentDraft({organizationId:org,tournamentId:tournament,title:'Cup'});
 const add=cmd(t,'add_stage',{input:config(knockout(4)),sourceIds:[]});
 t=applyTournamentCommand(t,add);assert.equal(applyTournamentCommand(t,add),t);
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'add_stage',{input:config(knockout(4),{stageId:id(4),organizationId:id(999)}),sourceIds:[]})),/STAGE_SCOPE/);
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'replace_draft',{input:config(knockout(4)),expectedStageRevision:0,sourceIds:[stageId]})),/SOURCE_CYCLE/);
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'add_stage',{input:config(knockout(4),{stageId:id(4)}),sourceIds:[stageId]})),/NOT_COMPLETED/);
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'finalize_tournament')),/TOURNAMENT_INCOMPLETE/);
});
test('large league plan 64 x 4 yields 8064 games; first result changes one fixture',()=>{
 const s=start(league(64,{circles:4}));assert.equal(s.nodes.length,8064);
 const next=result(s,s.nodes[0]);
 assert.equal(next.nodes.filter(n=>n.status==='complete').length,1);
 assert.equal(stageStandings(next)[0].rows.reduce((a,r)=>a+r.played,0),2);
 assert.equal(s.nodes.filter(n=>n.status==='complete').length,0);
});
test('source IDs must be arrays and tournament player/entry identity remains stable',()=>{
 let t=createTournamentDraft({organizationId:org,tournamentId:tournament,title:'Cup'});
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'add_stage',{input:config(knockout(4)),sourceIds:''})),/SOURCE_INVALID/);
 t=applyTournamentCommand(t,cmd(t,'add_stage',{input:config(knockout(4)),sourceIds:[]}));
 const newEntries=roster(4);newEntries[0]={...newEntries[0],id:id(999)};
 assert.throws(()=>applyTournamentCommand(t,cmd(t,'add_stage',{input:config(knockout(4),{stageId:id(4),entries:newEntries}),sourceIds:[]})),/ENTRY_IDENTITY_CONFLICT/);
});
test('stage name validated and remains on roster replacement',()=>{
 let s=start(knockout(4),{name:'Кубок'});
 const n=s.nodes[0];
 s=apply(s,'replace_entry',{oldEntryId:n.entryA,entry:{id:id(999),playerId:'new-player'},pendingResult:false});
 assert.equal(s.plan.name,'Кубок');
 assert.throws(()=>createStageDraft(config(knockout(4),{name:''})),/STAGE_NAME/);
});
