import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInterseasonBracket } from '../lib/interseason-double-elimination.mjs';
import { preparePublishedInterseasonView } from '../lib/interseason-public-bracket.mjs';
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
  return {tournament:{participant_count:format},participants,ties,games:[], pairs};
}
test('both formats render 127 trusted nodes without invented results',()=>{
  for (const count of [48,64]) {
    const f=fixture(count);
    const view=preparePublishedInterseasonView(f.tournament,f.participants,f.ties,[]);
    assert.equal(view.nodes.length,127);
    assert.equal(view.championId,null);
    assert.equal(view.finished,false);
    assert.equal(view.nodes.filter(x=>x.bracket==='U'&&x.round===1&&x.status==='bye').length,count===48?16:0);
    assert.equal(view.nodes.filter(x=>x.bracket==='U'&&x.round===1&&x.status==='ready').length,count-32);
  }
});
test('approved two legs progress U1 winner with reverse second-leg orientation',()=>{
  const f=fixture(64);
  const games=[
    {tie_key:'U1-1',leg_number:1,player_a_id:'p-1',player_b_id:'p-2',goals_a:2,goals_b:1,status:'approved'},
    {tie_key:'U1-1',leg_number:2,player_a_id:'p-2',player_b_id:'p-1',goals_a:0,goals_b:3,status:'approved'},
  ];
  const view=preparePublishedInterseasonView(f.tournament,f.participants,f.ties,games);
  const one=view.nodes.find(x=>x.id==='U1-1');
  assert.equal(one.status,'complete');assert.equal(one.winnerId,'p-1');
  assert.equal(one.aggregateA,5);assert.equal(one.aggregateB,1);
  assert.equal(view.nodes.find(x=>x.id==='U2-1').playerA,'p-1');
});
test('incomplete result does not advance',()=>{
  const f=fixture(64);
  const games=[{tie_key:'U1-1',leg_number:1,player_a_id:'p-1',player_b_id:'p-2',goals_a:4,goals_b:0,status:'approved'}];
  const view=preparePublishedInterseasonView(f.tournament,f.participants,f.ties,games);
  assert.equal(view.nodes.find(x=>x.id==='U1-1').status,'in-progress');
  assert.equal(view.nodes.find(x=>x.id==='U2-1').playerA,null);
});
test('server rejects manipulated graph',()=>{
  const f=fixture(48);
  f.ties.find(x=>x.tie_key==='U2-1').source_b_tie_key='U1-16';
  assert.throws(()=>preparePublishedInterseasonView(f.tournament,f.participants,f.ties,[]),/unexpected graph/);
});
test('no results may be attached to bye',()=>{
  const f=fixture(48);
  const games=[{tie_key:'U1-1',leg_number:1,player_a_id:'p-1',player_b_id:'p-2',goals_a:0,goals_b:0,status:'approved'}];
  assert.throws(()=>preparePublishedInterseasonView(f.tournament,f.participants,f.ties,games),/game without ready/);
});

test('second leg alone is independently approved with correct orientation',()=>{
  const f=fixture(64);
  const games=[
    {tie_key:'U1-1',leg_number:1,player_a_id:'p-1',player_b_id:'p-2',goals_a:null,goals_b:null,status:'scheduled'},
    {tie_key:'U1-1',leg_number:2,player_a_id:'p-2',player_b_id:'p-1',goals_a:1,goals_b:3,status:'approved'},
  ];
  const v=preparePublishedInterseasonView(f.tournament,f.participants,f.ties,games);
  const n=v.nodes.find(x=>x.id==='U1-1');
  assert.equal(n.status,'in-progress'); assert.equal(n.aggregateA,3); assert.equal(n.aggregateB,1);
  assert.equal(v.nodes.find(x=>x.id==='U2-1').playerA,null);
});
test('scheduled games also require correct orientation and null scores',()=>{
  const f=fixture(64);
  const g={tie_key:'U1-1',leg_number:2,player_a_id:'p-1',player_b_id:'p-2',goals_a:null,goals_b:null,status:'scheduled'};
  assert.throws(()=>preparePublishedInterseasonView(f.tournament,f.participants,f.ties,[g]),/stale game participants/);
  assert.throws(()=>preparePublishedInterseasonView(f.tournament,f.participants,f.ties,[{...g,player_a_id:'p-2',player_b_id:'p-1',goals_a:0}]),/scheduled game has goals/);
});
test('orphaned deciding winner is rejected even without a game',()=>{
  const f=fixture(64); f.ties[0].tie_break_winner_player_id='p-1';
  assert.throws(()=>preparePublishedInterseasonView(f.tournament,f.participants,f.ties,[]),/tie-break without games/);
});
