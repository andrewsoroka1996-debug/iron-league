import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calendarProgress,competitionProgress,opponentMatchGroups} from '../lib/player-cabinet-progress.mjs';
import {projectSeasonGames,combineCabinetGames} from '../lib/player-cabinet-season.mjs';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const row=(o={})=>({id:'a',season:4,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:null,away_goals:null,status:'scheduled',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false,...o});
const project=rows=>projectSeasonGames(rows,'p1',4,new Map([['p2','Опонент'],['p3','Опонент']]));
const finished={status:'finished',home_goals:3,away_goals:1};
const all={status:'all',competition:'all',opponent:''};
const euro=(o={})=>row({competition:'champions-league',division:null,stage:'quarterfinal',series_id:'s1',series_home_id:'p1',series_away_id:'p2',leg:1,...o});
const flatten=buckets=>buckets.flatMap(b=>b.groups.flatMap(g=>g.games.map(r=>r.key)));
test('6D3 played, administrative closure, scheduled and other are distinct',()=>{
 const games=project([row(finished),row({id:'b',status:'closed_unplayed'}),row({id:'c'}),row({id:'d',status:'pending'})]);
 assert.deepEqual(calendarProgress(games),{total:4,played:1,scheduled:1,closed:1,other:1,resolved:2,remaining:2,percent:50});
});
test('6D3 empty calendar has no percentage, incomplete inventory never rounds to 100',()=>{
 assert.deepEqual(calendarProgress([]),{total:0,played:0,scheduled:0,closed:0,other:0,resolved:0,remaining:0,percent:null});
 assert.equal(calendarProgress([...Array(5000).fill({status:'finished'}),{status:'scheduled'}]).percent,99.9);
 assert.equal(calendarProgress([{status:'closed_unplayed'}]).percent,100);
});
test('6D3 approvals and reversals recalculate from the current official snapshot',()=>{
 const pending=project([row()]),approved=project([row(finished)]),closed=project([row({status:'closed_unplayed'})]);
 assert.equal(calendarProgress(pending).percent,0);assert.equal(calendarProgress(approved).played,1);assert.equal(calendarProgress(approved).percent,100);
 assert.equal(calendarProgress(closed).played,0);assert.equal(calendarProgress(closed).resolved,1);assert.equal(calendarProgress(pending).played,0);
});
test('6D3 distinct competitions and divisions retain independent progress even with identical labels',()=>{
 const games=project([row(finished),row({id:'b',division:2}),euro({id:'c'})]);
 const cups=competitionProgress([...games,{...games[2],key:'new',competitionKey:'interseason:one',source:'interseason',season:null}]);
 assert.equal(cups.length,4);assert.equal(cups.find(x=>x.key==='season:4:division:1').progress.played,1);
 assert.equal(cups.reduce((sum,x)=>sum+x.progress.total,0),4);
});
test('6D3 division games group by opponent and retain their individual IDs and rounds without aggregates',()=>{
 const games=project([row(finished),row({id:'b',round:16,home_id:'p2',away_id:'p1'})]);
 const groups=opponentMatchGroups(games,all);assert.equal(groups.length,1);assert.equal(groups[0].groups.length,2);
 assert.deepEqual(flatten(groups).sort(),games.map(g=>g.key).sort());assert.ok(groups[0].groups.every(g=>g.aggregate===null));
 assert.deepEqual(groups[0].groups.map(g=>g.games[0].round).sort((a,b)=>a-b),[1,16]);
});
test('6D3 grouping separates identical nicknames, competitions, divisions and distinct events',()=>{
 const games=project([row(),row({id:'b',away_id:'p3'}),row({id:'c',division:2}),euro({id:'d'})]);
 const more=[...games,{...games[3],key:'new1',groupKey:'new1',competitionKey:'interseason:one',source:'interseason',season:null},{...games[3],key:'new2',groupKey:'new2',competitionKey:'interseason:two',source:'interseason',season:null}];
 assert.equal(opponentMatchGroups(more,all).length,6);
 assert.equal(opponentMatchGroups(more,{...all,opponent:'p3'}).length,1);
});
test('6D3 status filters preserve true tie but not unrelated matches against the same opponent',()=>{
 const games=project([euro(finished),euro({id:'b',leg:2,home_id:'p2',away_id:'p1'}),euro({id:'c',series_id:'s2',...finished})]);
 const visible=opponentMatchGroups(games,{...all,status:'scheduled'});
 assert.equal(visible.length,1);assert.equal(visible[0].groups.length,1);assert.deepEqual(flatten(visible).sort(),['season-match:a','season-match:b']);
 assert.equal(visible[0].groups[0].aggregate,null);assert.equal(calendarProgress(games).played,2);
});
test('6D3 genuine completed aggregates preserved, separate series not combined',()=>{
 const games=project([euro(finished),euro({id:'b',leg:2,home_id:'p2',away_id:'p1',...finished}),euro({id:'c',series_id:'s2',...finished})]);
 const [bucket]=opponentMatchGroups(games,all);assert.equal(bucket.groups.length,2);
 assert.deepEqual(bucket.groups.find(g=>g.games.length===2).aggregate,{goalsFor:4,goalsAgainst:4});
 assert.equal(bucket.groups.find(g=>g.games.length===1).aggregate,null);
});
test('6D3 ordinary filters exclude independent finished games, search by nickname and ID, pending first',()=>{
 const games=project([row(finished),row({id:'b'}),row({id:'c',away_id:'p3',...finished})]);
 assert.deepEqual(flatten(opponentMatchGroups(games,{...all,status:'scheduled',opponent:' ОПОНЕНТ '})),['season-match:b']);
 assert.deepEqual(flatten(opponentMatchGroups(games,{...all,opponent:'p3'})),['season-match:c']);
 assert.equal(opponentMatchGroups(games,all)[0].opponentId,'p2');
 assert.equal(opponentMatchGroups(games,{...all,competition:'unknown'}).length,0);
});
test('6D3 combined source counts real legs only and does not invent future opponents or games',()=>{
 const event={id:'event1',title:'Cup',games:[{key:'actual',tieKey:'U1-1',leg:1,bracket:'U',round:1,legsRequired:2,opponentId:'p2',opponentName:'Opponent',playerIsA:true,goalsFor:null,goalsAgainst:null,status:'scheduled'}],currentTies:[{tieKey:'U2-1',status:'waiting'}]};
 const games=combineCabinetGames({kind:'ready',season:4,games:project([row()])},{kind:'ready',events:[event,{id:'bye-only',title:'BYE',games:[]}]});
 assert.equal(calendarProgress(games).total,2);assert.equal(competitionProgress(games).length,2);
 assert.equal(combineCabinetGames({kind:'unavailable',season:4},{kind:'ready',events:[event]}).length,1);
});
test('6D3 UI derives progress before filters, marks incomplete sources, keeps team counts separate and read-only',()=>{
 const home=src('components/player-account/PlayerCabinetHome.tsx'),ui=src('components/player-account/PlayerCabinetMatches.tsx'),teams=src('components/player-account/PlayerCabinetTeams.tsx'),bar=src('components/player-account/PlayerCabinetProgress.tsx');
 assert.match(home,/partial=\{seasonal\.kind !== 'ready' \|\| interseason\.kind !== 'ready'\}/);
 assert.match(ui,/calendarProgress\(games\)/);assert.match(ui,/competitionProgress\(games\)/);assert.match(ui,/opponentMatchGroups\(games,/);assert.match(ui,/Відсоток не означає завершення турніру/);
 assert.match(teams,/calendarProgress\(coop\.games\)/);assert.match(teams,/не особистий/);assert.match(bar,/progress\.total===0/);
 for(const s of [home,ui,teams,bar])assert.doesNotMatch(s,/supabase|fetch\(|localStorage|sessionStorage/);
});
