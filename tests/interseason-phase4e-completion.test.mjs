import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {preparePublishedInterseasonView} from '../lib/interseason-public-bracket.mjs';
import {planOfficialInterseasonResult, officialResultWouldDraw, OFFICIAL_DRAW_ERROR} from '../lib/interseason-result-plan.mjs';
import {planInterseasonRevert} from '../lib/interseason-revert-plan.mjs';
import {hasConsistentInterseasonAwards} from '../lib/interseason-completion.mjs';
const src=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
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

for (const format of [48,64]) for (const reverse of [false,true]) test(`${format}: individual draws allowed, final aggregate draw rejected, reverse=${reverse}`,()=>{
  const s=fixture(format); const [a,b]=s.games; const first=reverse?b:a, second=reverse?a:b;
  apply(s,planOfficialInterseasonResult(s,command(first,1,1)));
  const before=JSON.stringify(s);
  assert.throws(()=>planOfficialInterseasonResult(s,command(second,2,2)), {message:OFFICIAL_DRAW_ERROR});
  assert.equal(JSON.stringify(s),before);
  assert.equal(officialResultWouldDraw(2,s.games,{...second,goals_a:2,goals_b:2}),true);
  // Golden goal always belongs to sporting leg 2, not the last approval.
  if(reverse){
    Object.assign(s.tournament,{slug:'winter-cup',title:'Winter Cup',revision:1});
    const revert=planInterseasonRevert(s,{...command(b,1,1),kind:'revert-game'});
    assert.equal(revert.removedGames.length,0);
    s.games=s.games.map(g=>g.tie_key===b.tie_key&&g.leg_number===2?{...g,status:'scheduled',goals_a:null,goals_b:null}:g);
    apply(s,planOfficialInterseasonResult(s,command(a,2,2)));
  }
  const plan=planOfficialInterseasonResult(s,command(b,reverse?1:2,reverse?2:3));
  assert.equal(plan.tieUpdate,null); assert.equal(plan.completion,null);
  apply(s,plan);
  const node=preparePublishedInterseasonView(s.tournament,s.participants,s.ties,s.games).nodes.find(n=>n.id===a.tie_key);
  assert.equal(node.status,'complete'); assert.equal(node.winnerId,b.player_b_id);
});
for(const format of [48,64]) for(const reset of [false,true]) test(`${format}: official finals reject draws and complete only decisive grand final, reset=${reset}`,()=>{
  const s=fixture(format);let complete=null;let steps=0;let checked=0;
  while(!complete && steps++<300){
    const g=s.games.find(g=>g.status==='scheduled');assert.ok(g);
    const tie=s.ties.find(t=>t.tie_key===g.tie_key);
    if(tie.legs_required===1){
      const before=JSON.stringify(s);assert.throws(()=>planOfficialInterseasonResult(s,command(g,1,1)),{message:OFFICIAL_DRAW_ERROR});assert.equal(JSON.stringify(s),before);checked++;
    }
    const winB= g.tie_key==='G1-1'&&reset || g.tie_key==='G2-1';
    const aWins=g.leg_number===1?!winB:winB;
    const p=planOfficialInterseasonResult(s,command(g,aWins?2:0,aWins?0:2));apply(s,p);complete=p.completion;
    if(g.tie_key==='G1-1'&&reset){assert.equal(complete,null);assert.equal(p.newGames.filter(x=>x.tie_key==='G2-1').length,1);}
    if(complete){assert.equal(g.tie_key,reset?'G2-1':'G1-1');assert.equal(complete.champion_player_id,aWins?g.player_a_id:g.player_b_id);assert.equal(complete.finalist_player_id,aWins?g.player_b_id:g.player_a_id);}
  }
  assert.ok(complete);assert.ok(checked>=3);assert.equal(s.games.filter(g=>g.status==='scheduled').length,0);
  Object.assign(s.tournament,complete,{status:'completed'});
  assert.throws(()=>planOfficialInterseasonResult(s,command(s.games[0],2,0)),/active double elimination/);
});
test('reverse home/away orientation: 3:1 and 3:1 draw, 3:2 resolves, individual final-leg draw can be valid',()=>{
  const s=fixture(64),[a,b]=s.games;
  apply(s,planOfficialInterseasonResult(s,command(a,3,1)));
  assert.throws(()=>planOfficialInterseasonResult(s,command(b,3,1)),{message:OFFICIAL_DRAW_ERROR});
  assert.doesNotThrow(()=>planOfficialInterseasonResult(s,command(b,3,2)));
  assert.doesNotThrow(()=>planOfficialInterseasonResult(s,command(b,2,2)));
});
test('manual tie resolution is rejected at official boundary',()=>{
  const s=fixture(48),g=s.games[0];assert.throws(()=>planOfficialInterseasonResult(s,{kind:'resolve-tie',tieKey:g.tie_key,winnerId:g.player_a_id}),/official game approval required/);
});
test('award snapshot exactly matches active or completed metadata, no missing/duplicate/third awards',()=>{
  const t={kind:'double_elimination',status:'active',champion_player_id:null,finalist_player_id:null};
  const completed={...t,status:'completed',champion_player_id:'a',finalist_player_id:'b'};
  const awards=[{award:'champion',player_id:'a'},{award:'finalist',player_id:'b'}];
  assert.equal(hasConsistentInterseasonAwards(t,[]),true);
  assert.equal(hasConsistentInterseasonAwards(completed,awards),true);
  assert.equal(hasConsistentInterseasonAwards(completed,[...awards].reverse()),true);
  for(const bad of [undefined,null,[],[awards[0]],[awards[0],awards[0]],[...awards,{award:'third',player_id:'c'}],[{award:'champion',player_id:'b'},awards[1]],[null,awards[1]]])assert.equal(hasConsistentInterseasonAwards(completed,bad),false);
  assert.equal(hasConsistentInterseasonAwards(t,awards),false);assert.equal(hasConsistentInterseasonAwards({...completed,finalist_player_id:'a'},awards),false);
});
test('review SQL rejects draws, validates decisive final, assigns exactly two awards under lock before audit; public read verifies awards',()=>{
  const sql=src('sql/REVIEW-ONLY-interseason-phase4b2-results.sql');const b=sql.split('AS $approve$')[1].split('$approve$;')[0];
  assert.match(sql,/RAISE EXCEPTION 'STOP: Phase 4B2\/4E/);
  assert.match(sql,/'awards', coalesce/);assert.match(sql,/ORDER BY a.award/);
  assert.match(b,/v_approved = v_legs AND v_diff = 0/);assert.match(b,/WHEN g.leg_number = 1 THEN g.goals_a-g.goals_b ELSE g.goals_b-g.goals_a/);
  assert.match(b,/v_game->>'tie_key' = 'G2-1' OR/);assert.match(b,/v_game->>'tie_key' = 'G1-1' AND v_diff > 0/);
  assert.match(b,/v_decisive IS DISTINCT FROM/);assert.match(b,/v_champion IS DISTINCT FROM/);
  assert.ok(b.indexOf('FOR UPDATE;')<b.indexOf('Active tournament already has awards'));
  assert.ok(b.indexOf('UPDATE public.il_interseason_games')<b.indexOf('Official series cannot end in a draw'));
  assert.ok(b.indexOf("status = 'completed'")<b.indexOf('INSERT INTO public.il_interseason_awards'));
  assert.ok(b.indexOf('INSERT INTO public.il_interseason_awards')<b.indexOf('INSERT INTO public.il_interseason_audit_events'));
  assert.match(b,/VALUES \(v_id, 'champion', v_champion\), \(v_id, 'finalist', v_finalist\)/);
  assert.equal((b.match(/INSERT INTO public.il_interseason_awards/g)||[]).length,1);
  assert.match(src('lib/interseason-public-data.ts'),/hasConsistentInterseasonAwards\(data.tournament, data.awards\)/);
  const page=src('app/interseason/[slug]/page.tsx');assert.match(page,/view.finished !==/);assert.match(page,/Фіналіст · 2 місце/);
  const ui=src('app/admin/interseason-results/InterseasonResultsManager.tsx');assert.match(ui,/officialResultWouldDraw/);assert.match(ui,/disabled=\{!valid\(d\)\|\|!!reason\(\[d\]\)/);assert.match(ui,/золотий гол/);
});
