import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {prepareInterseasonAdminView} from '../lib/interseason-admin-view.mjs';
import {planInterseasonReplacement,parseInterseasonReplacementRequest,interseasonReplacementEnabled} from '../lib/interseason-replacement-plan.mjs';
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
const directory=[{id:'new-player',nickname:'New player'},{id:'p-2',nickname:'Existing'}];
const replace=(outgoingId,incomingId='new-player')=>({kind:'replace-player',outgoingId,incomingId});
for(const format of [48,64]){
 test(`${format}: real opening pair replacement preserves slot, both orientations and unrelated results`,()=>{
   const s=fixture(format),g=s.games[0],other=s.games[2];approve(s,other,2,0);
   const original=JSON.stringify(s),p=planInterseasonReplacement(s,replace(g.player_b_id),directory);
   assert.equal(JSON.stringify(s),original);assert.equal(p.seed.side,'b');assert.equal(p.changedGames.length,2);
   assert.deepEqual(p.afterSnapshot.participants.map(x=>x.player_id),s.participants.map(x=>x.player_id===g.player_b_id?'new-player':x.player_id));
   assert.equal(p.changedGames[0].after.player_b_id,'new-player');assert.equal(p.changedGames[1].after.player_a_id,'new-player');
   assert.deepEqual(p.afterSnapshot.games.filter(x=>x.status==='approved'),s.games.filter(x=>x.status==='approved'));
   assert.equal(p.afterSnapshot.tournament.revision,s.tournament.revision+1);prepareInterseasonAdminView(p.afterSnapshot);
   const newGame=p.afterSnapshot.games.find(x=>x.tie_key===g.tie_key&&x.leg_number===1);approve(p.afterSnapshot,newGame,1,0);
 });
 test(`${format}: an approved first or second leg or previously reverted result blocks replacement`,()=>{
   const s=fixture(format),g=s.games[1];approve(s,g,1,0);const original=JSON.stringify(s);
   for(const id of [g.player_a_id,g.player_b_id])assert.throws(()=>planInterseasonReplacement(s,replace(id),directory),/already played/);
   assert.equal(JSON.stringify(s),original);const fresh=fixture(format);assert.throws(()=>planInterseasonReplacement(fresh,replace(fresh.games[0].player_a_id),directory,true),/already played/);
 });
}
test('48: BYE player can be replaced even before the first real opponent exists',()=>{
 const s=fixture(48),p=planInterseasonReplacement(s,replace('p-1'),directory);assert.deepEqual(p.seed,{tieKey:'U1-1',side:'a'});assert.equal(p.changedGames.length,0);assert.equal(p.changedTies.find(t=>t.tieKey==='U1-1').status,'bye');assert.equal(prepareInterseasonAdminView(p.afterSnapshot).nodes.find(t=>t.id==='U1-1').winnerId,'new-player');
});
test('48: BYE player with real U2 opponent determined can be replaced before first approved leg',()=>{
 const s=fixture(48);for(const g of s.games.slice(0,2))approve(s,g,g.leg_number===1?2:0,g.leg_number===1?0:2);
 const g=s.games.find(g=>g.tie_key==='U2-1');assert.ok(g);const p=planInterseasonReplacement(s,replace('p-1'),directory);assert.equal(p.changedGames.length,2);assert.ok(p.changedGames.every(x=>x.before.tie_key==='U2-1'));assert.deepEqual(p.afterSnapshot.games.filter(g=>g.status==='approved'),s.games.filter(g=>g.status==='approved'));
 approve(s,g,1,0);assert.throws(()=>planInterseasonReplacement(s,replace('p-1'),directory),/already played/);
});
test('unknown or duplicate candidate, missing roster, invalid graph, duplicate participant and exhausted revision fail closed',()=>{
 const s=fixture(64),old=s.games[0].player_a_id;
 for(const c of [replace(old,'unknown'),replace(old,'p-2'),replace(old,old),replace('absent')])assert.throws(()=>planInterseasonReplacement(s,c,directory));
 for(const d of [[],[directory[0],directory[0]],[{id:'new-player',nickname:' '}],null])assert.throws(()=>planInterseasonReplacement(s,replace(old),d));
 assert.throws(()=>planInterseasonReplacement({...s,games:s.games.slice(1)},replace(old),directory));
 assert.throws(()=>planInterseasonReplacement({...s,tournament:{...s.tournament,revision:2147483647}},replace(old),directory));
 assert.throws(()=>planInterseasonReplacement({...s,tournament:{...s.tournament,status:'completed'}},replace(old),directory));
});
test('request projection and independent gate fail closed',()=>{
 const enabled={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true',IRON_LEAGUE_INTERSEASON_REPLACEMENT_ENABLED:'true'};
 assert.equal(interseasonReplacementEnabled(enabled),true);for(const k of Object.keys(enabled)){const env={...enabled};delete env[k];assert.equal(interseasonReplacementEnabled(env),false);}
 const req={mode:'preview',slug:'winter-cup',expectedRevision:0,command:{...replace('p-1'),nickname:'forged'},reason:'  test reason  ',plan:{},actor:'forged',password:'x'};
 const clean=parseInterseasonReplacementRequest(req);assert.deepEqual(clean.command,replace('p-1'));assert.equal(clean.reason,'test reason');assert.ok(!('plan' in clean)&&!('actor' in clean)&&!('password' in clean));
 for(const x of [{expectedRevision:-1},{mode:'apply'},{reason:'a'},{reason:'abc\nx'},{command:replace('p-1','p-1')},{command:replace('p-1','bad/id')}])assert.throws(()=>parseInterseasonReplacementRequest({...req,...x}));
 assert.equal(parseInterseasonReplacementRequest({...req,mode:'apply',previewHash:'f'.repeat(64)}).previewHash,'f'.repeat(64));
});
test('API authorizes before privileged reads; preview strips internal snapshot, apply checks password and fresh plan, catalog is server-derived',()=>{
 const api=src('app/api/admin/interseason-replace/route.ts');assert.match(api,/return withPlayerAccountAdminDiscordGuard/);assert.ok(api.indexOf('passwordMatches((body')<api.indexOf("rpc('il_interseason_snapshot_v1'"));assert.ok(api.indexOf("if (input.mode === 'preview')")<api.indexOf("rpc('il_interseason_replace_player_v1'"));assert.match(api,/afterSnapshot: _internal, ...summary/);assert.match(api,/input.previewHash !== previewHash/);assert.match(api,/p_expected_snapshot: data, p_plan: plan/);assert.match(api,/mergePlayerDirectory\(players/);assert.match(api,/\.eq\('event_kind','game_reverted'\)/);assert.match(api,/history.some\(r=>r.error/);
});
test('SQL review gate, lock, audit history, immediate foreign keys, scheduled-only writes and exact postcondition',()=>{
 const sql=src('sql/REVIEW-ONLY-interseason-phase4d2-replace.sql');assert.match(sql,/RAISE EXCEPTION 'STOP:/);assert.match(sql,/SECURITY INVOKER/);assert.ok(sql.indexOf('FOR UPDATE')<sql.indexOf('INSERT INTO public.il_interseason_participants'));assert.ok(sql.indexOf('IS DISTINCT FROM p_expected_snapshot')<sql.indexOf('INSERT INTO public.il_interseason_participants'));assert.match(sql,/event_kind='game_reverted'/);assert.match(sql,/VALUES\(v_id,v_new,NULL,v_name\)/);assert.ok(sql.indexOf('UPDATE public.il_interseason_games')<sql.indexOf('DELETE FROM public.il_interseason_participants'));assert.match(sql,/AND status='scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL/);assert.match(sql,/SET initial_slot=v_slot/);assert.match(sql,/IS DISTINCT FROM p_plan->'afterSnapshot'/);assert.match(sql,/'player_replaced'/);assert.match(sql,/'previous_participant',v_old_row/);assert.match(sql,/FROM PUBLIC,anon,authenticated/);assert.match(sql,/TO service_role/);
});
test('UI requires preview and explicit apply, shared write lock, no persistence',()=>{
 const ui=src('app/admin/interseason-results/InterseasonReplacementControl.tsx'),manager=src('app/admin/interseason-results/InterseasonResultsManager.tsx'),page=src('app/admin/interseason-results/page.tsx');assert.match(ui,/mode:'preview'/);assert.match(ui,/mode:'apply',previewHash:hash/);assert.match(ui,/window.confirm/);assert.match(ui,/setPassword\(''\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB/);assert.match(manager,/replacementEnabled&&<div[\s\S]*?replacementOpen&&<InterseasonReplacementControl/);assert.match(manager,/onApply=\{save\}/);assert.match(page,/replacementEnabled=\{interseasonReplacementEnabled\(process.env\)\}/);
});
