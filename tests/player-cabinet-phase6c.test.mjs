import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planOfficialInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {playerCabinetEnabled, projectPersonalInterseason, loadPersonalInterseason} from '../lib/player-cabinet-interseason.mjs';
const id='00000000-0000-4000-8000-000000000001';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PLAYER_CABINET_ENABLED:'true'};
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function fixture(format=64){
  let i=0;
  const pairs=Array.from({length:32},(_,index)=>[`p-${++i}`,format===48&&index%2===0?null:`p-${++i}`]);
  const b=buildInterseasonBracket({participantCount:format,firstRoundPairs:pairs});
  const participants=b.participantIds.map(player_id=>({player_id,display_name_snapshot:player_id}));
  const source=(s,side)=>({[`source_${side}_kind`]:s.kind,[`source_${side}_player_id`]:s.playerId||null,[`source_${side}_tie_key`]:s.tieId||null});
  const ties=b.nodes.map(n=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,...source(n.sourceA,'a'),...source(n.sourceB,'b')}));
  const games=b.nodes.filter(n=>n.bracket==='U'&&n.round===1&&n.sourceB.kind==='seed').flatMap(n=>[1,2].map(leg=>({tie_key:n.id,leg_number:leg,player_a_id:leg===1?n.sourceA.playerId:n.sourceB.playerId,player_b_id:leg===1?n.sourceB.playerId:n.sourceA.playerId,goals_a:null,goals_b:null,status:'scheduled'})));
  return {tournament:{id,slug:'winter-cup',title:'Winter Cup',kind:'double_elimination',participant_count:format,status:'active',revision:0,champion_player_id:null,finalist_player_id:null},participants,ties,games};
}
function approve(s,g,a,b){
  const p=planOfficialInterseasonResult(s,{kind:'approve-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:a,goalsB:b});
  s.games=s.games.map(old=>old.tie_key===g.tie_key&&old.leg_number===g.leg_number?{...old,...p.gameUpdate}:old);
  s.games.push(...p.newGames);s.tournament.revision++;
  if(p.completion)Object.assign(s.tournament,p.completion,{status:'completed'});
}
test('6C cabinet opt-in is independent and denied in dev/preview/pilot/test',()=>{
  assert.equal(playerCabinetEnabled(env),true);
  for(const [k,v] of [['NODE_ENV','development'],['VERCEL_ENV','preview'],['PLAYER_ACCOUNTS_ENABLED','false'],['IRON_LEAGUE_PLAYER_CABINET_ENABLED',undefined],['IRON_LEAGUE_PLAYER_CABINET_ENABLED','TRUE'],['IRON_LEAGUE_E2E_TEST_ONLY','true'],['IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED','true']])assert.equal(playerCabinetEnabled({...env,[k]:v}),false);
  assert.equal(playerCabinetEnabled({...env,IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'false'}),true);
});
test('6C 48 player BYE never counts as game; real opponents see their own two games only',()=>{
  const s=fixture(48),a=projectPersonalInterseason(s,'p-1'),b=projectPersonalInterseason(s,'p-2');
  assert.equal(a.state,'waiting');assert.equal(a.scheduled,0);assert.equal(a.games.length,0);assert.equal(b.scheduled,2);
  assert.equal(b.games.every(g=>g.opponentId==='p-3'),true);assert.equal(b.games[0].playerIsA,true);assert.equal(b.games[1].playerIsA,false);
  assert.equal(new Set(b.games.map(g=>g.key)).size,2);assert.throws(()=>projectPersonalInterseason(s,'unknown'));
});
test('6C 64 player leg 2 first, score orientation and no early advance',()=>{
  const s=fixture(),g=s.games[1];approve(s,g,1,3);
  const a=projectPersonalInterseason(s,'p-1'),b=projectPersonalInterseason(s,'p-2');
  assert.deepEqual([a.scheduled,a.approved],[1,1]);assert.equal(a.games.find(g=>g.leg===2).goalsFor,3);assert.equal(b.games.find(g=>g.leg===2).goalsFor,1);assert.equal(a.games.every(g=>g.tieKey==='U1-1'),true);
});
test('6C corrupted, incomplete or wrong member snapshot never projects',()=>{
  const s=fixture();assert.throws(()=>projectPersonalInterseason({...s,games:s.games.slice(1)},'p-1'));
  assert.throws(()=>projectPersonalInterseason({...s,tournament:{...s.tournament,status:'completed'}},'p-1'));
  assert.throws(()=>projectPersonalInterseason({...s,games:[{...s.games[0],player_a_id:'fake'},...s.games.slice(1)]},'p-1'));
  assert.throws(()=>projectPersonalInterseason(s,'foreign'));
});
for(const reset of [false,true])test(`6C full tournament, actual elimination and finals reset=${reset}`,()=>{
  const s=fixture(48);let sawEliminated=false;
  for(let i=0;i<300&&s.tournament.status==='active';i++){
    const g=s.games.find(g=>g.status==='scheduled');assert.ok(g);
    const winB=(g.tie_key==='G1-1'&&reset)||g.tie_key==='G2-1';const aWins=g.leg_number===1?!winB:winB;
    approve(s,g,aWins?2:0,aWins?0:2);
    if(!sawEliminated&&s.tournament.status==='active'&&g.tie_key.startsWith('L')&&g.leg_number===2){const loser=aWins?g.player_b_id:g.player_a_id;const v=projectPersonalInterseason(s,loser);assert.equal(v.state,'eliminated');assert.equal(v.scheduled,0);sawEliminated=true;}
  }
  assert.equal(s.tournament.status,'completed');assert.ok(sawEliminated);
  assert.equal(projectPersonalInterseason(s,s.tournament.champion_player_id).state,'champion');assert.equal(projectPersonalInterseason(s,s.tournament.finalist_player_id).state,'finalist');
  assert.equal(s.games.some(g=>g.tie_key==='G2-1'),reset);
});
function readers(s=fixture()){return {memberships:async()=>[id],events:async()=>[s.tournament],snapshot:async()=>s};}
test('6C missing schema does no reads, empty membership differs from error',async()=>{
  const fail=async()=>{throw Error('no read')};const r={memberships:fail,events:fail,snapshot:fail};
  assert.deepEqual(await loadPersonalInterseason('p-1',false,r),{kind:'not-ready'});
  assert.deepEqual(await loadPersonalInterseason('p-1',true,r),{kind:'unavailable'});
  assert.deepEqual(await loadPersonalInterseason('p-1',true,{...r,memberships:async()=>[]}),{kind:'ready',events:[]});
});
test('6C exact discovery, historical adapter deferred, race fails closed',async()=>{
  const s=fixture(),r=readers(s);const good=await loadPersonalInterseason('p-1',true,r);assert.equal(good.kind,'ready');assert.equal(good.events.length,1);
  for(const patch of [{memberships:async()=>Array(101).fill(id)},{events:async()=>[]},{snapshot:async()=>null},{snapshot:async()=>({...s,tournament:{...s.tournament,id:'00000000-0000-4000-8000-000000000002'}})}])assert.deepEqual(await loadPersonalInterseason('p-1',true,{...r,...patch}),{kind:'unavailable'});
  assert.deepEqual(await loadPersonalInterseason('p-1',true,{...r,events:async()=>[{...s.tournament,kind:'historical'}],snapshot:async()=>{throw Error('must not read')}}),{kind:'ready',events:[]});
  assert.deepEqual(await loadPersonalInterseason('foreign',true,r),{kind:'unavailable'});
});
test('6C only linked owner branch can reach new server reader; no new API or mutations',()=>{
  const page=src('app/account/page.tsx'),server=src('lib/player-cabinet-interseason-server.ts'),ui=src('components/player-account/PlayerCabinetHome.tsx');
  assert.ok(page.indexOf('const state = await loadHubState()')<page.indexOf('state.kind === "linked" && playerCabinetEnabled'));
  assert.match(page,/playerId: profile\.id/);assert.match(page,/loadVerifiedCabinetInterseason\(state\.playerId\)/);
  assert.match(server,/import 'server-only'/);assert.ok(server.indexOf('IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED')<server.indexOf("await import('./supabase-admin')"));
  assert.match(server,/\.eq\('player_id', id\)/);assert.match(server,/snapshot: getPublishedInterseason/);
  assert.doesNotMatch(server,/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(/);assert.doesNotMatch(ui,/use client|supabase|fetch\(|localStorage|sessionStorage/);
  assert.match(ui,/interseason\.kind === 'not-ready'/);assert.match(ui,/interseason\.kind === 'unavailable'/);assert.match(ui,/interseason\.kind === 'ready'/);
});
