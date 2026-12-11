import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {players} from '../data/players.ts';
import {validateHistoricalArchive,historicalStatsEvents} from '../lib/interseason-history.mjs';
import {summarizeInterseason} from '../lib/player-interseason-stats.mjs';
import {projectHistoricalSeason,projectHistoricalCoop,projectHistoricalArchive,summarizeHistoricalGames,loadCabinetHistory} from '../lib/player-cabinet-history.mjs';
const archive=validateHistoricalArchive(JSON.parse(readFileSync(new URL('../data/interseason-history.json',import.meta.url),'utf8')),players);
const names=new Map(players.map(p=>[p.id,p.nickname]));
const row=(o={})=>({id:'m1',season:1,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:3,away_goals:1,status:'finished',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false,played_at:null,...o});
const roster=[{id:'t1',season:3,name:'Team One',player_1_id:'p1',player_2_id:'p3'},{id:'t2',season:3,name:'Team Two',player_1_id:'p2',player_2_id:'p4'}];
const teamRow=(o={})=>row({id:'c1',season:3,competition:'iron-coop-cup',division:null,participant_type:'team',home_id:'Team Two',away_id:'t1',home_goals:1,away_goals:2,...o});
const complete=rows=>({rows,count:rows.length});
test('10B historical seasonal history counts real finished legs and retains unplayed without active status',()=>{
 const games=projectHistoricalSeason([row(),row({id:'m2',home_id:'p2',away_id:'p1',home_goals:4,away_goals:2}),row({id:'m3',home_goals:2,away_goals:2,competition:'qualification'}),row({id:'m4',status:'scheduled',home_goals:null,away_goals:null}),row({id:'m5',status:'closed_unplayed',home_goals:null,away_goals:null})],'p1',1,new Map([['p2','Opponent']]));
 assert.deepEqual(summarizeHistoricalGames(games),{matches:3,wins:1,draws:1,losses:1,goalsFor:7,goalsAgainst:7,goalDifference:0});
 assert.equal(games[1].home,false);assert.equal(games[1].goalsFor,2);assert.equal(games[1].opponentName,'Opponent');assert.equal(games[2].competitionLabel,'Кваліфікація');assert.equal(games[3].status,'unplayed');assert.equal(games[4].status,'closed_unplayed');assert.ok(games.every(g=>g.playedAt===null));assert.ok(games.every(g=>!('matchId' in g)));
});
test('10B seasonal projection rejects current, foreign, duplicate and corrupt rows',()=>{
 for(const r of [[row({season:4})],[row({home_id:'p3',away_id:'p4'})],[row(),row()],[row({status:'weird'})],[row({home_goals:null})]])assert.throws(()=>projectHistoricalSeason(r,'p1',1));
 assert.throws(()=>projectHistoricalSeason([],'p1',4));assert.throws(()=>summarizeHistoricalGames([{key:'a',status:'scheduled',goalsFor:null,goalsAgainst:null}]));
});
test('10B Co-op resolves exact ID or name, orients team scores, never infers individual goals',()=>{
 const games=projectHistoricalCoop(roster,[teamRow()],'p1',3,new Map([['p3','Partner']]));
 assert.equal(games.length,1);assert.equal(games[0].source,'coop');assert.equal(games[0].teamName,'Team One');assert.equal(games[0].partnerName,'Partner');assert.equal(games[0].opponentName,'Team Two');assert.equal(games[0].goalsFor,2);assert.equal(games[0].goalsAgainst,1);assert.equal(games[0].home,false);assert.deepEqual(projectHistoricalCoop(roster,[teamRow()],'p5',3),[]);
});
test('10B Co-op rejects missing, ambiguous, duplicate, same-team and foreign-season records',()=>{
 for(const rows of [[teamRow({home_id:'missing'})],[teamRow(),teamRow()],[teamRow({home_id:'Team One'})],[teamRow({season:2})],[teamRow({home_goals:null})]])assert.throws(()=>projectHistoricalCoop(roster,rows,'p1',3));
 assert.throws(()=>projectHistoricalCoop([roster[0],{...roster[1],name:'t1'}],[teamRow({home_id:'t2'})],'p1',3));
});
test('10B real archive: every one of 45 projections matches existing audited career stats',()=>{
 const ids=[...new Set(archive.events.flatMap(e=>e.participants.map(p=>p.playerId)))];assert.equal(ids.length,45);
 let count=0,goals=0;
 for(const id of ids){const result=projectHistoricalArchive(archive.events,id,names);const existing=summarizeInterseason(historicalStatsEvents(archive,id));assert.deepEqual(summarizeHistoricalGames(result.games),existing.stats);assert.equal(result.tournaments.length,existing.tournaments);assert.ok(result.games.every(g=>g.playedAt===null&&g.status==='finished'&&g.source==='archive'));count+=result.games.length;goals+=result.games.reduce((s,g)=>s+g.goalsFor,0);}
 assert.equal(count,544);assert.equal(goals,1100);
});
test('10B actual third archived games and final awards preserved; new player has honest empty history',()=>{
 const e=archive.events[0];const p=e.playoffPairs.find(p=>p.games.length===3);const projected=projectHistoricalArchive(archive.events,p.playerA,names);assert.ok(projected.games.some(g=>g.key===`history:archive:${e.slug}:${p.games[2].id}`&&g.leg===3));assert.equal(projectHistoricalArchive(archive.events,e.championId,names).tournaments.find(t=>t.key===`archive:${e.slug}`).award,'champion');assert.deepEqual(projectHistoricalArchive(archive.events,'new-player',names),{games:[],tournaments:[]});
});
test('10B independent source errors never become zero totals, count truncation fails closed',async()=>{
 const readers={personal:async()=>complete([]),coopRoster:async()=>complete([]),coopGames:async()=>complete([]),archive:async()=>archive.events};
 const empty=await loadCabinetHistory('new-player',readers);assert.equal(empty.personal.kind,'ready');assert.equal(empty.personal.stats.matches,0);assert.equal(empty.archive.kind,'ready');assert.equal(empty.archive.stats.matches,0);
 const bad=await loadCabinetHistory('p1',{...readers,personal:async()=>({rows:[],count:1}),coopGames:async()=>{throw Error('network')},archive:async()=>null});assert.deepEqual(bad,{personal:{kind:'unavailable'},coop:{kind:'unavailable'},archive:{kind:'not-ready'}});
 const invalid=await loadCabinetHistory('bad,id',readers);assert.equal(invalid.personal.kind,'unavailable');
});
test('10B isolated server adapter uses bounded exact public reads and no writers',()=>{
 const server=readFileSync(new URL('../lib/player-cabinet-history-server.ts',import.meta.url),'utf8');assert.match(server,/import 'server-only'/);assert.ok(server.indexOf('playerCabinetEnabled(process.env)')<server.indexOf("await import('./supabase')"));assert.match(server,/\.eq\('season',season\)/);assert.match(server,/count:'exact'/);assert.doesNotMatch(server.split('export async function loadLocalCabinetHistoryPreview')[0],/supabase-admin|\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
});
test('10B history entry point follows verified linked ownership; preview is development loopback only',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const account=read('app/account/page.tsx'),preview=read('app/account-history-preview/page.tsx'),server=read('lib/player-cabinet-history-server.ts');
 assert.ok(account.indexOf('state.kind === "linked" && playerCabinetEnabled')<account.indexOf('loadVerifiedCabinetHistory(state.playerId)'));
 assert.ok(preview.indexOf("process.env.NODE_ENV!=='development'")<preview.indexOf('loadLocalCabinetHistoryPreview'));
 assert.match(preview,/127\\\.0\\\.0\\\.1/);assert.match(preview,/resultsEnabled=\{false\}/);assert.match(preview,/interseasonSubmissionEnabled=\{false\}/);
 assert.match(server,/const playerId='andrew-sm'/);assert.match(server,/IRON_LEAGUE_CABINET_HISTORY_PREVIEW/);assert.doesNotMatch(preview+server,/\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
});

test('10B.7 preview emblem uses exactly the fixed public player server-side, after all dev/source gates, no private inventory',()=>{
 const source=readFileSync(new URL('../lib/player-cabinet-history-server.ts',import.meta.url),'utf8');const [owner,preview]=source.split('export async function loadLocalCabinetHistoryPreview');assert.doesNotMatch(owner,/supabase-admin/);assert.ok(preview.indexOf("process.env.NODE_ENV!=='development'")<preview.indexOf("import('./supabase-admin')"));assert.ok(preview.indexOf("url.origin!=='https://mrihbcbmpzenhepaglcm.supabase.co'")<preview.indexOf("import('./supabase-admin')"));assert.match(preview,/const playerId='andrew-sm'/);assert.match(preview,/supabaseAdmin\.from\('player_emblems'\)\.select\('player_id,image_path',\{count:'exact'\}\)\.eq\('player_id',playerId\)\.limit\(2\)/);assert.equal((preview.match(/supabaseAdmin\.from\(/g)||[]).length,1);assert.match(preview,/projectCabinetImages\(playerId,\{rows:data,count\},\{rows:\[\],count:0\},\{rows:\[\],count:0\},false\)/);assert.doesNotMatch(source,/\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/);assert.doesNotMatch(preview,/auth\.|loadAuthorizedImageInventory|il_player_image_operations|il_player_profile_images/);
});

 test('10B.12 exact archive URLs cover all audited seasonal competition types and never invent unknown destinations',()=>{
  const check=(season,competition,division,expected)=>{
    const [g]=projectHistoricalSeason([row({season,competition,division})],'p1',season);
    assert.equal(g.href,expected);
    if(expected){const route=expected.split('?')[0];assert.ok(readFileSync(new URL('../app'+route+'/page.tsx',import.meta.url),'utf8').includes('searchParams'));}
  };
  for(const season of [1,2,3]){
    for(let division=1;division<=(season===1?3:4);division++)check(season,'division',division,`/divisions/${division}?season=${season}`);
    for(let division=1;division<=(season===3?4:3);division++)check(season,`division-${division}-cup`,null,`/tournaments/division-cups?season=${season}`);
    for(const c of ['champions-league','europa-league','european-super-cup'])check(season,c,null,`/tournaments/${c}?season=${season}`);
    for(const c of ['qualification','season-qualification'])check(season,c,null,`/tournaments/qualification?season=${season}`);
    check(season,'unknown-competition',null,null);check(season,'constructor',null,null);
  }
  check(3,'conference-league',null,'/tournaments/conference-league?season=3');
  check(2,'associations-cup',null,'/tournaments/associations?season=2#cup');check(3,'associations-cup',null,'/tournaments/associations?season=3#cup');
  check(3,'associations-league',null,'/tournaments/associations?season=3#league');
  check(1,'associations-cup',null,null);check(1,'division',4,null);check(2,'conference-league',null,null);check(2,'division-4-cup',null,null);
  assert.equal(projectHistoricalCoop(roster,[teamRow()],'p1',3)[0].href,'/tournaments/coop-cup?season=3');
  assert.ok(projectHistoricalArchive(archive.events,archive.events[0].participants[0].playerId).tournaments.every(t=>t.href===`/interseason/${t.key.slice(8)}`));
 });
