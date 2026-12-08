import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectCoopRoster,projectCoopGames,loadCoopMembership,projectAssociationMembership,loadAssociationMembership,COOP_TEAM_LIMIT,COOP_GAME_LIMIT,ASSOCIATION_RANK_LIMIT} from '../lib/player-cabinet-teams.mjs';
import {combineCabinetGames} from '../lib/player-cabinet-season.mjs';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const team=(o={})=>({id:'t1',season:4,name:'Team One',player_1_id:'p1',player_2_id:'p2',...o});
const roster=[team(),team({id:'t2',name:'Team Two',player_1_id:'p3',player_2_id:'p4'})];
const names=new Map([['p2','Partner']]);
const game=(o={})=>({id:'g1',season:4,competition:'iron-coop-cup',participant_type:'team',home_id:'t1',away_id:'t2',stage:'quarterfinal',round:1,leg:1,is_tiebreak:false,status:'scheduled',home_goals:null,away_goals:null,...o});
const read=rows=>({rows,count:rows.length});
const rank=(o={})=>({season:4,player_id:'p1',rank:2,association_id:'ita',...o});
const catalog=new Map([['ita','Італія'],['fra','Франція']]);
test('6D2 current Co-op membership and incomplete roster are distinct from no membership',()=>{
 assert.deepEqual(projectCoopRoster(roster,'p1',4,names),{teamId:'t1',teamName:'Team One',partnerId:'p2',partnerName:'Partner'});
 assert.equal(projectCoopRoster(roster,'p2',4).partnerId,'p1');
 assert.equal(projectCoopRoster([team({player_2_id:null})],'p1',4).partnerName,null);
 assert.equal(projectCoopRoster(roster,'foreign',4),null);
 assert.equal(projectCoopRoster([team({player_1_id:'replacement'})],'p1',4),null);
});
test('6D2 duplicate membership, invalid season and excessive rosters fail closed',()=>{
 for(const rows of [[team({player_2_id:'p1'})],[...roster,team({id:'t3',player_1_id:'p1',player_2_id:null})],[team({season:3})],[team({id:'t.1'})],Array(COOP_TEAM_LIMIT+1).fill(team())]) assert.throws(()=>projectCoopRoster(rows,'p1',4));
});
test('6D2 actual team results retain orientation and are not personal games after replacement',()=>{
 const current=[team({player_1_id:'replacement'}),roster[1]];
 const own=projectCoopRoster(current,'replacement',4);
 const games=projectCoopGames([game({status:'finished',home_goals:3,away_goals:1}),game({id:'g2',home_id:'t2',away_id:'t1',leg:2,status:'finished',home_goals:2,away_goals:4}),game({id:'g3',leg:3,is_tiebreak:true}),game({id:'g4',status:'closed_unplayed'})],current,own,4);
 assert.deepEqual(games.map(g=>[g.status,g.goalsFor,g.goalsAgainst]),[['finished',3,1],['finished',4,2],['scheduled',null,null],['closed_unplayed',null,null]]);
 assert.equal(games[2].isTiebreak,true);assert.equal(games[0].opponentName,'Team Two');assert.equal(games[0].key,'coop-team:g1');
 assert.deepEqual(combineCabinetGames({kind:'ready',season:4,games:[]},{kind:'ready',events:[]}),[]);
});
test('6D2 rejects malformed, duplicate, orphaned and foreign Co-op fixtures',()=>{
 const own=projectCoopRoster(roster,'p1',4);
 for(const rows of [[game({participant_type:'player'})],[game({competition:'division'})],[game({home_id:'t3'})],[game({home_id:'t2',away_id:'t2'})],[game({status:'scheduled',home_goals:0})],[game({status:'finished'})],[game(),game()],Array(COOP_GAME_LIMIT+1).fill(game())])assert.throws(()=>projectCoopGames(rows,roster,own,4));
});
test('6D2 current roster read, actual matches and consistency recheck',async()=>{
 let n=0;const readers={roster:async()=>{n++;return read(roster)},games:async(s,t)=>{assert.equal(s,4);assert.equal(t,'t1');return read([game()])}};
 const res=await loadCoopMembership('p1',4,readers,names);assert.equal(res.kind,'ready');assert.equal(res.games.length,1);assert.equal(n,2);
 const empty=await loadCoopMembership('absent',4,{...readers,games:async()=>{throw Error('no membership must not query')}});assert.deepEqual(empty,{kind:'ready',membership:null,games:[]});
});
test('6D2 incomplete, unavailable and changing Co-op roster fail closed',async()=>{
 for(const readers of [{roster:async()=>({rows:roster,count:3}),games:async()=>read([])},{roster:async()=>read(roster),games:async()=>({rows:[],count:1})},{roster:async()=>{throw Error('network')},games:async()=>read([])}]) assert.deepEqual(await loadCoopMembership('p1',4,readers),{kind:'unavailable'});
 let n=0;assert.deepEqual(await loadCoopMembership('p1',4,{roster:async()=>read(++n===1?roster:[team({player_1_id:'replacement'}),roster[1]]),games:async()=>read([game()])}),{kind:'unavailable'});
});
test('6D2 frozen rank, assigned association and unassigned association are distinct',()=>{
 assert.deepEqual(projectAssociationMembership([rank()],'p1',4,catalog),{rank:2,associationId:'ita',associationName:'Італія'});
 assert.deepEqual(projectAssociationMembership([rank({association_id:null})],'p1',4,catalog),{rank:2,associationId:null,associationName:null});
 assert.equal(projectAssociationMembership([rank()],'p2',4,catalog),null);
 assert.equal(projectAssociationMembership([rank({rank:1})],'p1',4,catalog).rank,1);
});
test('6D2 invalid ranks, unknown association and duplicate slots or players fail closed',()=>{
 for(const rows of [[rank({rank:7})],[rank({rank:1.5})],[rank({association_id:'foreign'})],[rank(),rank({player_id:'p2'})],[rank(),rank({association_id:'fra'})],Array(ASSOCIATION_RANK_LIMIT+1).fill(rank()),[rank({season:3})]])assert.throws(()=>projectAssociationMembership(rows,'p1',4,catalog));
});
test('6D2 association read distinguishes no membership, error and incomplete inventory',async()=>{
 assert.deepEqual(await loadAssociationMembership('p1',4,async()=>read([]),catalog),{kind:'ready',membership:null});
 assert.deepEqual(await loadAssociationMembership('p1',4,async()=>({rows:[],count:1}),catalog),{kind:'unavailable'});
 assert.deepEqual(await loadAssociationMembership('p1',4,async()=>{throw Error('network')},catalog),{kind:'unavailable'});
});
test('6D2 owner-only internal server readers, exact current season, independent sources, no writes',()=>{
 const page=src('app/account/page.tsx'),server=src('lib/player-cabinet-teams-server.ts'),ui=src('components/player-account/PlayerCabinetTeams.tsx'),home=src('components/player-account/PlayerCabinetHome.tsx');
 assert.ok(page.indexOf('state.kind === "linked" && playerCabinetEnabled')<page.indexOf('await import("../../lib/player-cabinet-teams-server")'));
 assert.match(page,/loadVerifiedCabinetTeams\(state\.playerId\)/);assert.match(server,/import 'server-only'/);assert.ok(server.indexOf('playerCabinetEnabled(process.env)')<server.indexOf("await import('./supabase')"));
 assert.match(server,/from\('coop_teams'\)/);assert.match(server,/from\('association_seed_ranks'\)/);assert.match(server,/\.eq\('competition','iron-coop-cup'\)\.eq\('participant_type','team'\)/);assert.match(server,/Promise\.all/);assert.doesNotMatch(server,/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(/);
 assert.doesNotMatch(ui,/use client|supabase|fetch\(|localStorage|sessionStorage/);assert.match(home,/<PlayerCabinetTeams teams=\{teams\}/);assert.match(home,/combineCabinetGames\(seasonal,interseason\)/);assert.match(ui,/не зараховуються автоматично/);
});
