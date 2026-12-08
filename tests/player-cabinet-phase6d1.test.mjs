import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectSeasonGames,loadPersonalSeason,combineCabinetGames,groupCabinetGames,SEASON_MATCH_LIMIT} from '../lib/player-cabinet-season.mjs';
const src=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const base={id:'a',season:4,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:null,away_goals:null,status:'scheduled',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false};
const row=patch=>({...base,...patch});
const project=rows=>projectSeasonGames(rows,'p1',4,new Map([['p2','Opponent']]));
const euro=(patch={})=>row({competition:'champions-league',division:null,stage:'quarterfinal',series_id:'s1',series_home_id:'p1',series_away_id:'p2',leg:1,...patch});
const second=(patch={})=>euro({id:'b',leg:2,home_id:'p2',away_id:'p1',...patch});
const finished=(home,away)=>({status:'finished',home_goals:home,away_goals:away});
test('6D1 all actual scheduled rounds are shown without week access gating',()=>{
 const games=project([row({round:1}),row({id:'b',round:30}),row({id:'c',round:15})]);
 assert.deepEqual(games.map(g=>g.round),[1,30,15]);assert.ok(games.every(g=>g.status==='scheduled'&&g.week===null));assert.equal(new Set(games.map(g=>g.matchId)).size,3);
});
test('6D1 finished versus closed_unplayed preserve actual score and orientation',()=>{
 const games=project([row({...finished(1,4),home_id:'p2',away_id:'p1'}),row({id:'c',status:'closed_unplayed'})]);
 assert.deepEqual([games[0].goalsFor,games[0].goalsAgainst,games[0].home],[4,1,false]);assert.deepEqual([games[1].status,games[1].goalsFor,games[1].goalsAgainst],['closed_unplayed',null,null]);
});
test('6D1 replacement uses actual game participants, not inherited standings; foreign/team/archive invalid',()=>{
 for(const patch of [{home_id:'former'},{participant_type:'team'},{season:3},{away_id:'p1'},{home_id:''}]) assert.throws(()=>project([row(patch)]));
 assert.equal(project([row({home_id:'p1',away_id:'new-op'})])[0].opponentId,'new-op');
});
test('6D1 duplicated IDs and inconsistent scores fail closed',()=>{
 assert.throws(()=>project([row({}),row({})]));
 for(const patch of [{status:'finished'},{status:'scheduled',home_goals:0},{status:'closed_unplayed',away_goals:0},{...finished(-1,0)},{...finished(1.1,0)}])assert.throws(()=>project([row(patch)]));
});
test('6D1 all direct competition IDs including association individual games preserve identity',()=>{
 const ids=['season-qualification','division-1-cup','division-2-cup','division-3-cup','division-4-cup','champions-league','europa-league','conference-league','european-super-cup','associations-cup','associations-league'];
 const games=project(ids.map((competition,i)=>row({id:`m${i}`,competition,division:null})));
 assert.equal(games.length,ids.length);assert.equal(new Set(games.map(g=>g.competitionKey)).size,ids.length);assert.equal(games[9].competitionLabel,'Кубок асоціацій');assert.equal(games[10].competitionLabel,'Ліга асоціацій');
});
test('6D1 correct European aggregate only after both actual official legs',()=>{
 const games=project([euro(finished(3,1)),second(finished(2,4))]);
 assert.deepEqual(groupCabinetGames(games)[0].aggregate,{goalsFor:7,goalsAgainst:3});
 assert.equal(groupCabinetGames(project([euro(),second(finished(2,4))]))[0].aggregate,null);
 assert.equal(groupCabinetGames(project([second(finished(2,4))]))[0].aggregate,null);
});
test('6D1 repeated opponents, distinct series and mismatched replacement metadata never generate aggregates',()=>{
 const groups=groupCabinetGames(project([euro(finished(3,1)),second({...finished(2,4),series_id:'s2'})]));
 assert.equal(groups.length,2);assert.ok(groups.every(g=>g.aggregate===null));
 assert.equal(groupCabinetGames(project([euro(finished(3,1)),second({...finished(2,4),series_home_id:'former'})])).length,2);
 assert.equal(groupCabinetGames(project([row({}),row({id:'b',round:16})])).length,2);
});
test('6D1 association team series never summed as individual two-leg tie',()=>{
 const groups=groupCabinetGames(project([euro({...finished(3,1),competition:'associations-cup'}),second({...finished(2,4),competition:'associations-cup',is_tiebreak:true})]));
 assert.equal(groups.length,2);assert.ok(groups.every(g=>g.aggregate===null));assert.ok(groups.some(g=>g.games[0].isTiebreak));
});
test('6D1 exact count, empty, incomplete, failed read, cap',async()=>{
 const load=(rows,count)=>loadPersonalSeason('p1',4,async()=>({rows,count}));
 assert.deepEqual(await load([],0),{kind:'ready',season:4,games:[]});
 for(const [rows,count] of [[[],1],[[row({})],null],[Array(SEASON_MATCH_LIMIT+1).fill(row({})),SEASON_MATCH_LIMIT+1]])assert.equal((await load(rows,count)).kind,'unavailable');
 assert.equal((await loadPersonalSeason('p1',4,async()=>{throw Error('network')})).kind,'unavailable');
});
test('6D1 unified real interseason games use separate keys and status; absent source does not remove other',()=>{
 const seasonal={kind:'ready',season:4,games:project([row({})])};
 const event={id:'event1',title:'Cup',games:[{key:'a',tieKey:'U1-1',leg:1,bracket:'U',round:1,legsRequired:2,opponentId:'p2',opponentName:'Opponent',playerIsA:true,goalsFor:3,goalsAgainst:1,status:'approved'},{key:'b',tieKey:'U1-1',leg:2,bracket:'U',round:1,legsRequired:2,opponentId:'p2',opponentName:'Opponent',playerIsA:false,goalsFor:1,goalsAgainst:2,status:'approved'}]};
 const inter={kind:'ready',events:[event]};const games=combineCabinetGames(seasonal,inter);
 assert.equal(new Set(games.map(g=>g.key)).size,3);assert.equal(games[1].status,'finished');assert.equal(games[1].week,null);
 assert.deepEqual(groupCabinetGames(games).find(g=>g.games[0].source==='interseason').aggregate,{goalsFor:4,goalsAgainst:3});
 assert.equal(combineCabinetGames({kind:'unavailable',season:4},inter).length,2);assert.equal(combineCabinetGames(seasonal,{kind:'not-ready'}).length,1);
});
test('6D1 server stays behind verified owner, actual source, no writes or arbitrary target',()=>{
 const page=src('app/account/page.tsx'),server=src('lib/player-cabinet-season-server.ts'),ui=src('components/player-account/PlayerCabinetMatches.tsx');
 assert.ok(page.indexOf('state.kind === "linked" && playerCabinetEnabled')<page.indexOf('await import("../../lib/player-cabinet-season-server")'));
 assert.match(page,/loadVerifiedCabinetSeason\(state\.playerId\)/);assert.match(server,/import 'server-only'/);
 assert.ok(server.indexOf('playerCabinetEnabled(process.env)')<server.indexOf("await import('./supabase')"));
 assert.match(server,/\.eq\('season',selectedSeason\)\.eq\('participant_type','player'\)/);
 assert.match(server,/count:'exact'/);assert.doesNotMatch(server,/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(/);
 assert.doesNotMatch(ui,/supabase|fetch\(|localStorage|sessionStorage/);assert.match(ui,/useState\('scheduled'\)/);
});
