import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planOfficialInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {projectPersonalInterseason} from '../lib/player-cabinet-interseason.mjs';
import {INTERSEASON_STATS_IMPLEMENTED,interseasonStatsEnabled,combineCareerStats,summarizeInterseason,loadInterseasonStats} from '../lib/player-interseason-stats.mjs';
const id='00000000-0000-4000-8000-000000000001';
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

const readers=s=>({memberships:async()=>[s.tournament.id],events:async()=>[s.tournament],snapshot:async()=>s});
const env={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_PUBLIC_INTERSEASON_STATS_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co'};
test('8A read-only public gate independent of account and writer, source fence enabled',()=>{
  assert.equal(INTERSEASON_STATS_IMPLEMENTED,true);assert.equal(interseasonStatsEnabled(env),true);assert.equal(interseasonStatsEnabled(env,false),false);assert.equal(interseasonStatsEnabled({}),false);
  assert.equal(interseasonStatsEnabled({...env,IRON_LEAGUE_PUBLIC_INTERSEASON_STATS_ENABLED:undefined}),false);
  for(const [k,v] of [['NODE_ENV','development'],['VERCEL_ENV','preview'],['IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED',undefined],['IRON_LEAGUE_PUBLIC_INTERSEASON_STATS_ENABLED','TRUE'],['IRON_LEAGUE_E2E_TEST_ONLY','true'],['IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED','true'],['NEXT_PUBLIC_SUPABASE_URL','https://wrong.supabase.co']]) assert.equal(interseasonStatsEnabled({...env,[k]:v}),false);
});
test('8A 48-player BYE has participation, zero games and no trophy',async()=>{
  const s=fixture(48),r=await loadInterseasonStats('p-1',true,readers(s));assert.equal(r.kind,'ready');assert.equal(r.tournaments,1);assert.equal(r.stats.matches,0);assert.equal(r.champions,0);
});
test('8A second leg first counts one real game with reverse orientation; scheduled ignored',async()=>{
  const s=fixture();approve(s,s.games[1],1,3);
  const a=await loadInterseasonStats('p-1',true,readers(s)),b=await loadInterseasonStats('p-2',true,readers(s));
  assert.deepEqual(a.stats,{matches:1,wins:1,draws:0,losses:0,goalsFor:3,goalsAgainst:1,goalDifference:2});
  assert.deepEqual(b.stats,{matches:1,wins:0,draws:0,losses:1,goalsFor:1,goalsAgainst:3,goalDifference:-2});
  approve(s,s.games[0],1,1);const both=await loadInterseasonStats('p-1',true,readers(s));assert.equal(both.stats.draws,1);assert.equal(both.stats.matches,2);
});
for(const reset of [false,true]) test(`8A completed 48-player final reset=${reset}; actual games and separate awards`,async()=>{
  const s=fixture(48);
  for(let i=0;i<300&&s.tournament.status==='active';i++){
    const g=s.games.find(g=>g.status==='scheduled');assert.ok(g);
    const winB=(g.tie_key==='G1-1'&&reset)||g.tie_key==='G2-1';const aWins=g.leg_number===1?!winB:winB;
    approve(s,g,aWins?2:0,aWins?0:2);
  }
  assert.equal(s.tournament.status,'completed');assert.equal(s.games.some(g=>g.tie_key==='G2-1'),reset);
  for(const [player,award] of [[s.tournament.champion_player_id,'champion'],[s.tournament.finalist_player_id,'finalist']]){
    const r=await loadInterseasonStats(player,true,readers(s));assert.equal(r.kind,'ready');assert.equal(r.awards[0].award,award);assert.equal(r.champions,Number(award==='champion'));assert.equal(r.finalists,Number(award==='finalist'));
    const real=s.games.filter(g=>g.status==='approved'&&(g.player_a_id===player||g.player_b_id===player));assert.equal(r.stats.matches,real.length);assert.equal(r.stats.wins+r.stats.draws+r.stats.losses,real.length);
  }
});
test('8A career merge does not change seasonal totals or add finalists as wins',()=>{
  const s={matches:150,wins:90,draws:20,losses:40,goalsFor:320,goalsAgainst:180,goalDifference:140};const i={matches:20,wins:12,draws:3,losses:5,goalsFor:45,goalsAgainst:23,goalDifference:22};
  assert.deepEqual(combineCareerStats(s,i),{matches:170,wins:102,draws:23,losses:45,goalsFor:365,goalsAgainst:203,goalDifference:162});assert.equal(s.matches,150);assert.equal(i.matches,20);
});
test('8A multiple distinct tournaments count independently, duplicated games and events fail',()=>{
  const s=fixture();approve(s,s.games[0],2,0);const a=projectPersonalInterseason(s,'p-1');const t=structuredClone(s);t.tournament.id='00000000-0000-4000-8000-000000000002';t.tournament.slug='other-cup';const b=projectPersonalInterseason(t,'p-1');
  assert.equal(summarizeInterseason([a,b]).stats.matches,2);assert.throws(()=>summarizeInterseason([a,a]));assert.throws(()=>summarizeInterseason([{...a,games:[...a.games,a.games[0]]}]));
});
test('8A disabled, empty, unavailable, historical and changed membership distinct',async()=>{
  const s=fixture(),r=readers(s);assert.deepEqual(await loadInterseasonStats('p-1',false,{memberships:()=>{throw Error('never read')}}),{kind:'not-ready'});
  assert.equal((await loadInterseasonStats('p-1',true,{...r,memberships:async()=>[]})).tournaments,0);
  for(const patch of [{snapshot:async()=>null},{events:async()=>[{...s.tournament,kind:'historical'}]},{snapshot:async()=>({...s,games:s.games.slice(1)})},{events:async()=>[]}]) assert.deepEqual(await loadInterseasonStats('p-1',true,{...r,...patch}),{kind:'unavailable'});
  let n=0;assert.deepEqual(await loadInterseasonStats('p-1',true,{...r,memberships:async()=>++n===1?[id]:[]}),{kind:'unavailable'});
});
test('8A resolved legacy/dynamic profile only; gate before privileged import; seasonal views untouched',()=>{
  const s=src('lib/player-interseason-stats-server.ts'),p=src('app/players/[id]/page.tsx'),u=src('components/player-account/NewPlayerPublicProfile.tsx');
  assert.ok(s.indexOf('if (!interseasonStatsEnabled')<s.indexOf("await import('./supabase-admin')"));assert.match(s,/snapshot:getPublishedInterseason/);assert.doesNotMatch(s,/\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
  assert.ok(p.indexOf('const player = await resolvePublicPlayer(playerId)')<p.indexOf('loadResolvedInterseasonStats(player)'));
  assert.match(p,/seasonTrophyCount = seasonHonours.length/);assert.match(p,/combineCareerStats\(seasonalCareerStats, interseason.stats\)/);assert.match(p,/honours.length \+ \(interseason.kind === "ready" \? interseason.champions : 0\)/);assert.match(p,/PlayerInterseasonStats data=\{interseason\}/);assert.match(u,/interseason.champions/);
});
