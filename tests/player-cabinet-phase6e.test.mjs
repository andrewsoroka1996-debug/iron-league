import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cabinetEventDigest} from '../lib/player-cabinet-events.mjs';
import {projectSeasonGames,combineCabinetGames} from '../lib/player-cabinet-season.mjs';
const src=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const now=Date.parse('2026-12-08T18:00:00Z');
const row=(p={})=>({id:'a',season:4,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:null,away_goals:null,status:'scheduled',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false,...p});
const played=(p={})=>row({status:'finished',home_goals:3,away_goals:1,played_at:'2026-12-08T17:00:00+00:00',...p});
const cup=(p={})=>row({competition:'champions-league',division:null,stage:'quarterfinal',series_id:'tie1',series_home_id:'p1',series_away_id:'p2',leg:1,...p});
const games=rows=>projectSeasonGames(rows,'p1',4);
const digest=rows=>cabinetEventDigest(games(rows),now);
test('6E division schedules never produce next-opponent events; group and association games excluded',()=>{
 const d=digest([row(),row({id:'b',round:30}),cup({id:'c',stage:'group'}),cup({id:'d',competition:'associations-cup'})]);assert.deepEqual(d,{current:[],currentTotal:0,recent:[],recentTotal:0});
});
test('6E genuine open knockout tie is one current pair, not two notifications',()=>{
 const d=digest([cup(),cup({id:'b',leg:2,home_id:'p2',away_id:'p1'})]);assert.equal(d.currentTotal,1);assert.equal(d.current[0].remaining,2);assert.equal(d.current[0].stage,'Чвертьфінал');
});
test('6E partial and completed knockout states derived from real games',()=>{
 const a=cup({status:'finished',home_goals:3,away_goals:1}),b=cup({id:'b',leg:2,home_id:'p2',away_id:'p1'});assert.equal(digest([a,b]).current[0].remaining,1);assert.equal(digest([a,{...b,status:'finished',home_goals:2,away_goals:1}]).currentTotal,0);
});
test('6E only actually scheduled interseason games, no BYE or waiting event',()=>{
 const event={id:'event1',title:'Cup',games:[{key:'actual',tieKey:'U1-1',leg:1,bracket:'U',round:1,legsRequired:2,opponentId:'p2',opponentName:'Opponent',playerIsA:true,goalsFor:null,goalsAgainst:null,status:'scheduled'}],currentTies:[{tieKey:'U2-1',status:'waiting'}]};
 const d=cabinetEventDigest(combineCabinetGames({kind:'unavailable',season:4},{kind:'ready',events:[event,{id:'bye',title:'BYE',games:[]}]}),now);assert.equal(d.currentTotal,1);assert.equal(d.recentTotal,0);
});
test('6E seven days inclusive, no future, missing, invalid or unplayed dates',()=>{
 const d=digest([played({played_at:'2026-12-01T18:00:00Z'}),played({id:'b',played_at:'2026-12-01T17:59:59Z'}),played({id:'c',played_at:'2026-12-08T18:00:01Z'}),played({id:'d',played_at:null}),played({id:'e',played_at:'bad'}),row({id:'f',played_at:'2026-12-08T17:00:00Z'}),row({id:'g',status:'closed_unplayed',played_at:'2026-12-08T17:00:00Z'})]);assert.equal(d.recent[0].count,1);
});
test('6E recent results grouped by stable competition key; date reflects latest stored result',()=>{
 const d=digest([played(),played({id:'b',played_at:'2026-12-07T18:00:00Z'}),played({id:'c',division:2,played_at:'2026-12-08T17:30:00Z'})]);assert.equal(d.recentTotal,2);assert.equal(d.recent[0].count,1);assert.equal(d.recent[1].count,2);assert.equal(d.recent[1].at,Date.parse('2026-12-08T17:00:00Z'));
});
test('6E cancellation removes recent result, duplicate key cannot inflate counts',()=>{
 const g=games([played()])[0];assert.equal(cabinetEventDigest([g,g],now).recent[0].count,1);assert.equal(digest([row()]).recentTotal,0);
});
test('6E compact limits and deterministic ordering without mutating input',()=>{
 const g=games(Array.from({length:8},(_,i)=>played({id:`m${i}`,competition:`cup-${i}`,division:null})));const before=JSON.stringify(g);const a=cabinetEventDigest(g,now),b=cabinetEventDigest([...g].reverse(),now);assert.equal(a.recent.length,5);assert.equal(a.recentTotal,8);assert.deepEqual(a,b);assert.equal(JSON.stringify(g),before);
 const d=digest(Array.from({length:6},(_,i)=>cup({id:`p${i}`,series_id:`s${i}`})));assert.equal(d.current.length,3);assert.equal(d.currentTotal,6);
});
test('6E owner-only digest reuses loaded games, no new queries or persistence; empty widget hidden',()=>{
 const home=src('components/player-account/PlayerCabinetHome.tsx'),ui=src('components/player-account/PlayerCabinetEvents.tsx'),server=src('lib/player-cabinet-season-server.ts'),page=src('app/account/page.tsx');
 assert.match(home,/cabinetEventDigest\(games,Date.now\(\)\)/);assert.match(home,/combineCabinetGames\(seasonal,interseason\)/);assert.match(ui,/return null/);assert.match(ui,/Europe\/Kyiv/);assert.match(ui,/digest.currentTotal/);assert.match(server,/is_tiebreak,played_at/);assert.equal((server.match(/\.from\(/g)||[]).length,1);assert.ok(page.indexOf('state.kind === "linked" && playerCabinetEnabled')<page.indexOf('<PlayerCabinetHome'));
 for(const s of [home,ui])assert.doesNotMatch(s,/supabase|fetch\(|localStorage|sessionStorage|setInterval|setTimeout/);
});
