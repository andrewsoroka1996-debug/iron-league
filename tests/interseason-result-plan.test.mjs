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
  return {tournament:{participant_count:format,kind:'double_elimination',status:'active'},participants,ties,games};
}
function command(g,a,b) {return {kind:'approve-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:a,goalsB:b};}
function apply(s,p) {
  if(p.gameUpdate) s.games=s.games.map(g=>g.tie_key===p.gameUpdate.tie_key&&g.leg_number===p.gameUpdate.leg_number?{...g,...p.gameUpdate}:g);
  if(p.tieUpdate) s.ties=s.ties.map(t=>t.tie_key===p.tieUpdate.tie_key?{...t,...p.tieUpdate}:t);
  s.games.push(...p.newGames);
}
test('48: approve leg 2 first; only second approval opens U2 with inverse legs',()=>{
  const s=fixture(48); const [g1,g2]=s.games; const original=JSON.stringify(s);
  const p=planInterseasonResult(s,command(g2,0,2)); assert.equal(JSON.stringify(s),original); assert.equal(p.newGames.length,0); apply(s,p);
  const q=planInterseasonResult(s,command(g1,1,0));
  assert.deepEqual(q.newGames.map(g=>[g.tie_key,g.leg_number,g.player_a_id,g.player_b_id]),[['U2-1',1,'p-1','p-2'],['U2-1',2,'p-2','p-1']]);
});
test('equal aggregate needs explicit winner; no advancement without it',()=>{
  const s=fixture(48);const [a,b]=s.games;
  apply(s,planInterseasonResult(s,command(b,1,0)));const p=planInterseasonResult(s,command(a,1,0));assert.equal(p.newGames.length,0);apply(s,p);
  const cmd={kind:'resolve-tie',tieKey:a.tie_key,playerA:a.player_a_id,playerB:a.player_b_id,winnerId:a.player_a_id};
  assert.throws(()=>planInterseasonResult(s,{...cmd,winnerId:'outsider'}),/invalid deciding winner/);
  assert.equal(planInterseasonResult(s,cmd).newGames.length,2);
});
test('reject stale identities, invalid scores, missing schedule, duplicates and unapproved resolution',()=>{
  const s=fixture(64); const g=s.games[0]; const c=command(g,3,1);
  assert.throws(()=>planInterseasonResult(s,{...c,playerA:'wrong'}),/stale command/);
  for(const score of [-1,100,1.2,'3',null]) assert.throws(()=>planInterseasonResult(s,{...c,goalsA:score}),/invalid score/);
  assert.throws(()=>planInterseasonResult({...s,games:s.games.slice(1)},c),/incomplete schedule/);
  assert.throws(()=>planInterseasonResult(s,{kind:'resolve-tie',tieKey:g.tie_key}),/does not require/);
  apply(s,planInterseasonResult(s,c));assert.throws(()=>planInterseasonResult(s,c),/not scheduled/);
});
for(const count of [48,64]) for(const reset of [false,true]) test(`${count}: full tournament, reset=${reset}, no phantom or duplicate games`,()=>{
  const s=fixture(count); let completed=null; let steps=0;
  while(!completed && steps++<300) {
    const g=s.games.filter(g=>g.status==='scheduled').at(-1); assert.ok(g,'no ready game');
    const winB=g.tie_key==='G1-1' && reset;
    const aWins=g.leg_number===1?!winB:winB;
    const p=planInterseasonResult(s,command(g,aWins?2:0,aWins?0:2));apply(s,p);completed=p.completion;
    assert.equal(new Set(s.games.map(g=>`${g.tie_key}:${g.leg_number}`)).size,s.games.length);
  }
  assert.ok(completed);assert.notEqual(completed.champion_player_id,completed.finalist_player_id);
  assert.equal(s.games.some(g=>g.tie_key==='G2-1'),reset);
  assert.equal(s.games.filter(g=>g.status==='scheduled').length,0);
  const view=preparePublishedInterseasonView(s.tournament,s.participants,s.ties,s.games);
  assert.equal(view.championId,completed.champion_player_id);
});
