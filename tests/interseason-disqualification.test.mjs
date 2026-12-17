import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInterseasonBracket } from '../lib/interseason-double-elimination.mjs';
import { preparePublishedInterseasonView } from '../lib/interseason-public-bracket.mjs';
import { planInterseasonResult } from '../lib/interseason-result-plan.mjs';
function fixture(format) {
  let i = 0;
  const pairs = Array.from({length:32}, (_,index) => [
    `p-${++i}`, format === 48 && index % 2 === 0 ? null : `p-${++i}`,
  ]);
  const bracket = buildInterseasonBracket({ participantCount: format, firstRoundPairs: pairs });
  const participants = bracket.participantIds.map((id) => ({player_id:id,display_name_snapshot:`Player ${id}`}));
  const source=(s,side)=>({[`source_${side}_kind`]:s.kind,
    [`source_${side}_player_id`]:s.playerId||null,[`source_${side}_tie_key`]:s.tieId||null});
  const ties=bracket.nodes.map((n)=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,
    legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,
    ...source(n.sourceA,'a'),...source(n.sourceB,'b')}));
  const games=bracket.nodes.filter(n=>n.round===1 && n.bracket==='U' && n.sourceB.kind==='seed').flatMap(n=>[1,2].map(leg=>({tie_key:n.id,leg_number:leg,player_a_id:leg===1?n.sourceA.playerId:n.sourceB.playerId,player_b_id:leg===1?n.sourceB.playerId:n.sourceA.playerId,goals_a:null,goals_b:null,status:'scheduled'})));
  return {tournament:{participant_count:format,kind:'double_elimination',status:'active',slug:'iron-cup-ukraine',title:'Iron Cup Ukraine',revision:0,champion_player_id:null,finalist_player_id:null},participants,ties,games};
}
function command(g,a,b) {return {kind:'approve-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:a,goalsB:b};}
function apply(s,p) {
  if(p.gameUpdate) s.games=s.games.map(g=>g.tie_key===p.gameUpdate.tie_key&&g.leg_number===p.gameUpdate.leg_number?{...g,...p.gameUpdate}:g);
  if(p.tieUpdate) s.ties=s.ties.map(t=>t.tie_key===p.tieUpdate.tie_key?{...t,...p.tieUpdate}:t);
  s.games.push(...p.newGames);
}

import { planDoubleDisqualification } from '../lib/interseason-disqualification-plan.mjs';
import { prepareInterseasonAdminView } from '../lib/interseason-admin-view.mjs';
const view=s=>prepareInterseasonAdminView(s);
const node=(s,k)=>view(s).nodes.find(n=>n.id===k);
const dq=(s,k,undo=false)=>{const n=node(s,k);return planDoubleDisqualification(s,{kind:undo?'undo-double-disqualification':'double-disqualify',tieKey:k,playerA:n.playerA,playerB:n.playerB});};
function approve(s,g,a,b) {
  const p=planInterseasonResult(s,command(g,a,b));apply(s,p);
  if(p.completion) s.tournament={...s.tournament,status:'completed',...p.completion};
  return s;
}
function play(s,k,side='A') {
  for(const g of s.games.filter(g=>g.tie_key===k&&g.status==='scheduled')) {
    const a=(g.leg_number===1)===(side==='A');
    approve(s,g,a?2:0,a?0:2);
  }
  return s;
}
test('64: upper DQ sends neither player down, then adjacent winner/loser advance independently',()=>{
  let s=fixture(64); const original=structuredClone(s); const p=dq(s,'U1-1');
  assert.deepEqual(s,original);assert.equal(p.removedGames.length,2);assert.equal(p.newGames.length,0);
  s=p.afterSnapshot;assert.equal(node(s,'U1-1').status,'disqualified');
  s=play(s,'U1-2');assert.equal(node(s,'U2-1').status,'bye');assert.equal(node(s,'L1-1').status,'bye');
  assert.equal(node(s,'U2-1').winnerId,'p-3');assert.equal(node(s,'L1-1').winnerId,'p-4');
  assert.equal(s.games.length,62);
  assert.ok(!s.games.some(g=>g.player_a_id==='p-1'||g.player_b_id==='p-1'));
});
test('partial leg retained exactly; undo restores schedule without altering approved rows',()=>{
  let s=fixture(64);approve(s,s.games[1],2,3);
  const original=structuredClone(s.games[1]);const p=dq(s,'U1-1');assert.equal(p.removedGames.length,1);
  s=p.afterSnapshot;assert.deepEqual(s.games.find(g=>g.tie_key==='U1-1'),original);
  assert.equal(node(s,'U1-1').aggregateA,3);
  assert.throws(()=>dq(s,'U1-1'),/tie status/);
  const u=dq(s,'U1-1',true);assert.equal(u.newGames.length,1);
  assert.deepEqual(u.afterSnapshot.games.find(g=>g.tie_key==='U1-1'&&g.leg_number===2),original);
  assert.equal(node(u.afterSnapshot,'U1-1').status,'in-progress');
});
test('48 and 64: repeated DQ empty branches propagated, no phantom matches or deadlock',()=>{
  for(const count of [48,64]) {
    let s=fixture(count);
    for(const n of view(s).nodes.filter(n=>n.bracket==='U'&&n.round===1&&n.status==='ready')) s=dq(s,n.id).afterSnapshot;
    if(count===64){assert.equal(s.tournament.status,'completed');assert.equal(s.tournament.champion_player_id,null);assert.equal(s.games.length,0);}
    else{assert.equal(node(s,'L10-1').status,'waiting');assert.equal(node(s,'U2-1').status,'bye');assert.ok(s.games.length>0);}
  }
});
test('lower DQ, grand final DQ, reset DQ, normal finish after DQ',()=>{
  for(const scenario of ['lower','grand','reset','normal']) {
    let s=fixture(64), steps=0, done=false;
    s=dq(s,'U1-1').afterSnapshot;
    while(s.tournament.status==='active' && steps++<300) {
      const n=view(s).nodes.find(x=>['ready','in-progress'].includes(x.status));
      assert.ok(n,'deadlock');
      if((scenario==='lower'&&!done&&n.bracket==='L')||(scenario==='grand'&&n.id==='G1-1')||(scenario==='reset'&&n.id==='G2-1')){
        s=dq(s,n.id).afterSnapshot; done=true;
      } else s=play(s,n.id,scenario==='reset'&&n.id==='G1-1'?'B':'A');
    }
    assert.equal(s.tournament.status,'completed');
    assert.equal(s.games.filter(g=>g.status==='scheduled').length,0);
    if(['grand','reset'].includes(scenario)){assert.equal(s.tournament.champion_player_id,null);assert.equal(s.tournament.finalist_player_id,null);assert.ok(done);}
    else assert.ok(s.tournament.champion_player_id);
    if(scenario==='lower') assert.ok(done);
  }
});
test('undo blocks when prior auto-advance led to a later approved match',()=>{
  let s=fixture(64);
  s=dq(s,'U1-1').afterSnapshot;
  for(const k of ['U1-2','U1-3','U1-4','U2-2','U3-1'])s=play(s,k);
  assert.throws(()=>dq(s,'U1-1',true),/game without ready|stale/);
});
test('wrong pair and completed tie fail closed',()=>{
  const s=fixture(64);
  assert.throws(()=>planDoubleDisqualification(s,{kind:'double-disqualify',tieKey:'U1-1',playerA:'wrong',playerB:'p-2'}),/stale pair/);
  play(s,'U1-1');assert.throws(()=>dq(s,'U1-1'),/tie status/);
});
import { projectPersonalInterseason } from '../lib/player-cabinet-interseason.mjs';
import { summarizeInterseason } from '../lib/player-interseason-stats.mjs';
test('cabinet shows eliminated, still counts real approved leg and no artificial losses',()=>{
  let s=fixture(64);s.tournament.id='10000000-0000-4000-8000-000000000001';
  approve(s,s.games[0],3,1);
  s=dq(s,'U1-1').afterSnapshot;
  const e=projectPersonalInterseason(s,'p-1');
  assert.equal(e.state,'eliminated');
  assert.equal(e.scheduled,0);
  const a=summarizeInterseason([e]);
  assert.equal(a.stats.matches,1);assert.equal(a.stats.wins,1);assert.equal(a.stats.losses,0);
});
test('one surviving finalist wins by BYE, no invented finalist',()=>{
  let s=fixture(64);
  let step=0;
  while(s.tournament.status==='active'&&step++<300){
    const n=view(s).nodes.find(x=>['ready','in-progress'].includes(x.status));
    assert.ok(n,'deadlock');
    if(n.id==='U6-1') s=dq(s,n.id).afterSnapshot;
    else s=play(s,n.id);
  }
  assert.equal(s.tournament.status,'completed');
  assert.ok(s.tournament.champion_player_id);
  assert.equal(s.tournament.finalist_player_id,null);
  assert.equal(node(s,'G1-1').status,'bye');
  assert.ok(!s.games.some(g=>g.tie_key==='G1-1'));
});
import { dqEnabled,parseDQ } from '../lib/interseason-disqualification-plan.mjs';
import { hasConsistentInterseasonAwards } from '../lib/interseason-completion.mjs';
import { planInterseasonRevert } from '../lib/interseason-revert-plan.mjs';
test('only the production event with all gates accepts DQ commands and projects trusted fields',()=>{
 const env={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true',IRON_LEAGUE_INTERSEASON_DQ_ENABLED:'true'};
 assert.ok(dqEnabled(env));for(const k of Object.keys(env)) assert.equal(dqEnabled({...env,[k]:''}),false);
 const cmd={kind:'double-disqualify',tieKey:'U1-1',playerA:'p-1',playerB:'p-2'};
 const input={mode:'preview',slug:'iron-cup-ukraine',expectedRevision:3,reason:'deadline',command:{...cmd,plan:{}},password:'x'};
 assert.deepEqual(parseDQ(input).command,cmd);assert.ok(!('password' in parseDQ(input)));
 for(const x of [{slug:'other'},{mode:'apply'},{reason:' '},{expectedRevision:-1},{command:{...cmd,kind:'single'}}])assert.throws(()=>parseDQ({...input,...x}));
});
test('zero or one award needs a scoped exceptional outcome',()=>{
 const t={...fixture(64).tournament,status:'completed',dq_outcome:true};
 assert.ok(hasConsistentInterseasonAwards(t,[]));
 for(const x of [{dq_outcome:false},{slug:'other'},{finalist_player_id:'p'}])assert.ok(!hasConsistentInterseasonAwards({...t,...x},[]));
 const champion={...t,champion_player_id:'p'};
 assert.ok(hasConsistentInterseasonAwards(champion,[{award:'champion',player_id:'p'}]));
 assert.ok(!hasConsistentInterseasonAwards(champion,[]));
});
test('partial DQ preserves an unrelated revert and protects its own approved leg',()=>{
 let s=fixture(64);approve(s,s.games[0],1,2);approve(s,s.games[2],3,1);s=dq(s,'U1-1').afterSnapshot;
 const revert=g=>planInterseasonRevert(s,{...command(g,g.goals_a,g.goals_b),kind:'revert-game'});
 assert.throws(()=>revert(s.games[0]),/disqualification/);assert.ok(revert(s.games[1]));
});
