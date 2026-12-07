import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {prepareInterseasonAdminView} from '../lib/interseason-admin-view.mjs';
import {planInterseasonRevert,parseInterseasonRevertRequest,interseasonRevertEnabled} from '../lib/interseason-revert-plan.mjs';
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
  return {tournament:{slug:'winter-cup',title:'Winter Cup',revision:0,participant_count:format,kind:'double_elimination',status:'active'},participants,ties,games};
}
function command(g,a,b) {return {kind:'approve-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:a,goalsB:b};}
function apply(s,p) {
  if(p.gameUpdate) s.games=s.games.map(g=>g.tie_key===p.gameUpdate.tie_key&&g.leg_number===p.gameUpdate.leg_number?{...g,...p.gameUpdate}:g);
  if(p.tieUpdate) s.ties=s.ties.map(t=>t.tie_key===p.tieUpdate.tie_key?{...t,...p.tieUpdate}:t);
  s.games.push(...p.newGames);
}


const approve=(s,g,a,b)=>{const p=planInterseasonResult(s,command(g,a,b));apply(s,p);s.tournament.revision++;return p;};
const cancel=g=>({kind:'revert-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:g.goals_a,goalsB:g.goals_b});
const k=g=>`${g.tie_key}:${g.leg_number}`;
const current=(s,g)=>s.games.find(x=>k(x)===k(g));
function rollback(s,p){const removed=new Set(p.removedGames.map(k));s.games=s.games.filter(g=>!removed.has(k(g))).map(g=>k(g)===k(p.previousGame)?{...g,status:'scheduled',goals_a:null,goals_b:null}:g);s.ties=s.ties.map(t=>t.tie_key===p.previousGame.tie_key?{...t,tie_break_winner_player_id:null}:t);s.tournament.revision++;}
for(const format of [48,64])test(`${format}: cancel second leg first, preserve unrelated results, pure plan and re-approval`,()=>{
  const s=fixture(format);const [g1,g2,other]=s.games;approve(s,g2,1,3);approve(s,other,5,2);const before=JSON.stringify(s);
  const p=planInterseasonRevert(s,cancel(current(s,g2)));assert.equal(JSON.stringify(s),before);assert.equal(p.removedGames.length,0);assert.equal(p.previousGame.goals_b,3);rollback(s,p);
  assert.equal(current(s,g2).status,'scheduled');assert.equal(current(s,other).goals_a,5);assert.equal(current(s,g1).status,'scheduled');
  approve(s,current(s,g2),2,0);assert.equal(current(s,g2).goals_a,2);prepareInterseasonAdminView(s);
});
for(const format of [48,64])test(`${format}: completed opening tie withdraws only newly unavailable scheduled games`,()=>{
  const s=fixture(format);const [g1,g2,g3,g4]=s.games;for(const g of [g1,g2,g3,g4])approve(s,g,g.leg_number===1?3:0,g.leg_number===1?0:3);
  const saved=s.games.filter(g=>g.status==='approved'&&k(g)!==k(g2));const p=planInterseasonRevert(s,cancel(current(s,g2)));
  assert.ok(p.removedGames.length>=2);assert.ok(p.removedGames.every(g=>g.status==='scheduled'));assert.ok(p.changedTies.some(t=>t.tieKey===g2.tie_key&&t.beforeStatus==='complete'&&t.afterStatus==='in-progress'));
  rollback(s,p);assert.deepEqual(s.games.filter(g=>g.status==='approved'),saved);prepareInterseasonAdminView(s);
  approve(s,current(s,g2),4,0);prepareInterseasonAdminView(s);assert.equal(new Set(s.games.map(k)).size,s.games.length);
});
for(const format of [48,64])test(`${format}: downstream approved leg blocks cancellation without modifying anything`,()=>{
  const s=fixture(format);const [g1,g2,g3,g4]=s.games;for(const g of [g1,g2,g3,g4])approve(s,g,g.leg_number===1?3:0,g.leg_number===1?0:3);
  const dependent=s.games.find(g=>g.tie_key==='U2-1'&&g.leg_number===2);assert.ok(dependent);approve(s,dependent,0,2);const before=JSON.stringify(s);
  assert.throws(()=>planInterseasonRevert(s,cancel(current(s,g1))),/dependent approved result/);assert.equal(JSON.stringify(s),before);
});
test('equal aggregate and explicit resolution: cancellation clears deciding winner, keeps other approved leg',()=>{
 const s=fixture(48);const [g1,g2]=s.games;approve(s,g1,1,0);approve(s,g2,1,0);
 let p=planInterseasonRevert(s,cancel(current(s,g1)));assert.equal(p.previousTieBreakWinner,null);assert.equal(p.removedGames.length,0);
 apply(s,planInterseasonResult(s,{kind:'resolve-tie',tieKey:g1.tie_key,playerA:g1.player_a_id,playerB:g1.player_b_id,winnerId:g1.player_a_id}));s.tournament.revision++;
 p=planInterseasonRevert(s,cancel(current(s,g1)));assert.equal(p.previousTieBreakWinner,g1.player_a_id);assert.equal(p.removedGames.length,2);rollback(s,p);assert.equal(current(s,g2).status,'approved');prepareInterseasonAdminView(s);
});
test('grand final cancellation withdraws unused reset; completed event cannot be cancelled',()=>{
 const s=fixture(48);let grand;
 for(let i=0;i<300;i++){const g=s.games.find(g=>g.status==='scheduled');assert.ok(g);if(g.tie_key==='G1-1'){grand=g;approve(s,g,0,2);break;}approve(s,g,g.leg_number===1?2:0,g.leg_number===1?0:2);}
 assert.ok(grand);const p=planInterseasonRevert(s,cancel(current(s,grand)));assert.deepEqual(p.removedGames.map(g=>g.tie_key),['G2-1']);rollback(s,p);const completion=approve(s,current(s,grand),2,0).completion;assert.ok(completion);Object.assign(s.tournament,completion,{status:'completed'});assert.throws(()=>planInterseasonRevert(s,cancel(current(s,grand))),/active tournament/);
});
test('invalid command and incomplete snapshot fail closed; request projection rejects forged plan, invalid reason and preview',()=>{
 const s=fixture(48);const g=s.games[0];assert.throws(()=>planInterseasonRevert(s,cancel(g)));approve(s,g,3,1);const c=cancel(current(s,g));for(const x of [{playerA:'bad'},{goalsA:99},{legNumber:2},{kind:'approve-game'}])assert.throws(()=>planInterseasonRevert(s,{...c,...x}));assert.throws(()=>planInterseasonRevert({...s,games:s.games.slice(1)},c));
 const req={mode:'preview',slug:s.tournament.slug,expectedRevision:s.tournament.revision,command:c,reason:'  помилка  ',plan:{forged:true},actor:'bad',password:'x'};const clean=parseInterseasonRevertRequest(req);assert.equal(clean.reason,'помилка');assert.equal(clean.previewHash,null);assert.ok(!('plan' in clean)&&!('password' in clean)&&!('actor' in clean));
 for(const x of [{reason:''},{reason:'abc\nxyz'},{reason:'x'.repeat(501)},{mode:'apply'},{mode:'apply',previewHash:'x'},{expectedRevision:-1}])assert.throws(()=>parseInterseasonRevertRequest({...req,...x}));
 assert.equal(parseInterseasonRevertRequest({...req,mode:'apply',previewHash:'a'.repeat(64)}).previewHash,'a'.repeat(64));
});
test('revert API is separately gated, preview has no mutation and apply requires password, fresh server plan and hash',()=>{
 const enabled={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true',IRON_LEAGUE_INTERSEASON_REVERT_ENABLED:'true'};
 assert.equal(interseasonRevertEnabled(enabled),true);for(const key of Object.keys(enabled)){const bad={...enabled};delete bad[key];assert.equal(interseasonRevertEnabled(bad),false);}assert.equal(interseasonRevertEnabled({...enabled,VERCEL_ENV:'preview'}),false);assert.equal(interseasonRevertEnabled({...enabled,NODE_ENV:'development'}),false);
 const api=src('app/api/admin/interseason-revert/route.ts');assert.match(api,/if \(!interseasonRevertEnabled\(process.env\)\)/);assert.match(api,/return withPlayerAccountAdminDiscordGuard/);assert.match(api,/input.mode === 'apply' && !passwordMatches/);assert.ok(api.indexOf('passwordMatches((body')<api.indexOf("rpc('il_interseason_snapshot_v1'"));assert.ok(api.indexOf("if (input.mode === 'preview') return reply")<api.indexOf("rpc('il_interseason_revert_result_v1'"));assert.match(api,/input.previewHash !== previewHash/);assert.match(api,/p_expected_snapshot: data, p_plan: plan/);assert.match(api,/p_actor_user_id: actor.userId/);
});
test('review SQL is blocked, locks and compares snapshot, deletes only unplayed rows, records prior score and reason',()=>{
 const sql=src('sql/REVIEW-ONLY-interseason-phase4d1-revert.sql');assert.match(sql,/RAISE EXCEPTION 'STOP:/);assert.match(sql,/SECURITY INVOKER/);assert.ok(sql.indexOf('FOR UPDATE')<sql.indexOf('UPDATE public.il_interseason_games'));assert.ok(sql.indexOf('IS DISTINCT FROM p_expected_snapshot')<sql.indexOf('UPDATE public.il_interseason_games'));assert.match(sql,/DELETE FROM public.il_interseason_games[\s\S]*?status='scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL/);assert.match(sql,/status='approved'/);assert.match(sql,/'game_reverted'/);assert.match(sql,/'reason',p_reason/);assert.match(sql,/'previous_game',v_game/);assert.match(sql,/FROM PUBLIC,anon,authenticated/);assert.match(sql,/TO service_role/);
});
test('UI requires explicit preview and confirmation, shares write lock and refresh, no persisted secrets',()=>{
 const ui=src('app/admin/interseason-results/InterseasonRevertControl.tsx'),manager=src('app/admin/interseason-results/InterseasonResultsManager.tsx'),page=src('app/admin/interseason-results/page.tsx');assert.match(ui,/mode:'preview'/);assert.match(ui,/mode:'apply',previewHash:hash/);assert.match(ui,/window.confirm/);assert.match(ui,/setPassword\(''\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB/);assert.match(manager,/onRevert=\{revertEnabled\?save:undefined\}/);assert.match(page,/revertEnabled=\{interseasonRevertEnabled\(process.env\)\}/);
});

test('64: lower bracket already approved blocks reverting upper loss, even with upper dependent matches unplayed',()=>{
 const s=fixture(64);const [g1,g2,g3,g4]=s.games;for(const g of [g1,g2,g3,g4])approve(s,g,g.leg_number===1?3:0,g.leg_number===1?0:3);
 const lower=s.games.find(g=>g.tie_key==='L1-1'&&g.leg_number===1);assert.ok(lower);approve(s,lower,2,0);const before=JSON.stringify(s);assert.throws(()=>planInterseasonRevert(s,cancel(current(s,g1))),/dependent approved result/);assert.equal(JSON.stringify(s),before);
});
