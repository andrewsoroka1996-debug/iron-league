import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {prepareInterseasonAdminView,canApproveInterseasonGame,makeInterseasonAdminCommand,filterInterseasonAdminNodes} from '../lib/interseason-admin-view.mjs';
const src = p => readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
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

for(const format of [48,64]) test(`${format}: only real scheduled games editable, filters count and find pairs`,()=>{
  const s=fixture(format),v=prepareInterseasonAdminView(s);
  assert.equal(v.nodes.length,127);assert.equal(v.counts.scheduled,format===48?32:64);
  assert.equal(filterInterseasonAdminNodes(v,'U','1','open','').length,format===48?16:32);
  const node=v.nodes.find(n=>n.matches.length),g=node.matches[1];
  assert.equal(filterInterseasonAdminNodes(v,'','','',node.id.toLowerCase()).some(n=>n.id===node.id),true);
  assert.equal(filterInterseasonAdminNodes(v,'','','',v.names[g.player_a_id]).some(n=>n.id===node.id),true);
  assert.equal(canApproveInterseasonGame(v,node,g),true);
  assert.equal(canApproveInterseasonGame(v,node,{...g,player_a_id:'wrong'}),false);
  const input=makeInterseasonAdminCommand(v,node,g,'0','99');
  assert.deepEqual(input,{slug:'winter-cup',expectedRevision:0,command:command(g,0,99)});
  for(const bad of ['', ' ', '-1','1.5','1e1','100','+1',1])assert.throws(()=>makeInterseasonAdminCommand(v,node,g,bad,'0'));
});
test('leg 2 first, canonical aggregate, confirmed leg read-only and tied series blocked',()=>{
  const s=fixture(48),[a,b]=s.games;
  apply(s,planInterseasonResult(s,command(b,0,2)));s.tournament.revision++;
  let v=prepareInterseasonAdminView(s),n=v.nodes.find(n=>n.id===a.tie_key);
  assert.equal(n.aggregateA,2);assert.equal(n.aggregateB,0);assert.equal(n.status,'in-progress');
  assert.equal(canApproveInterseasonGame(v,n,n.matches[1]),false);
  assert.equal(makeInterseasonAdminCommand(v,n,n.matches[0],'0','2').expectedRevision,1);
  apply(s,planInterseasonResult(s,command(a,0,2)));s.tournament.revision++;
  v=prepareInterseasonAdminView(s);n=v.nodes.find(n=>n.id===a.tie_key);
  assert.equal(n.status,'tie-break-required');assert.equal(v.counts.unresolved,1);assert.ok(n.matches.every(g=>!canApproveInterseasonGame(v,n,g)));
});
test('malformed, incomplete or inconsistent snapshot fails closed',()=>{
  const s=fixture(48);
  assert.throws(()=>prepareInterseasonAdminView({...s,games:s.games.slice(1)}),/incomplete schedule/);
  for(const patch of [{revision:undefined},{revision:-1},{revision:1.1},{status:'completed'},{status:'draft'},{champion_player_id:'fake'}])assert.throws(()=>prepareInterseasonAdminView({...s,tournament:{...s.tournament,...patch}}));
  assert.throws(()=>prepareInterseasonAdminView({...s,games:[{...s.games[0],player_a_id:'fake'},...s.games.slice(1)]}));
});
test('completed tournament remains read-only with actual champion and finalist',()=>{
  const s=fixture(48);let completion;
  for(let i=0;i<300&&!completion;i++){const g=s.games.find(g=>g.status==='scheduled');assert.ok(g);const p=planInterseasonResult(s,command(g,g.leg_number===1?2:0,g.leg_number===1?0:2));apply(s,p);completion=p.completion;s.tournament.revision++;}
  assert.ok(completion);Object.assign(s.tournament,completion,{status:'completed'});
  const v=prepareInterseasonAdminView(s);assert.equal(v.championId,completion.champion_player_id);assert.equal(v.finalistId,completion.finalist_player_id);
  assert.ok(v.nodes.every(n=>n.matches.every(g=>!canApproveInterseasonGame(v,n,g))));
  assert.equal(v.counts.scheduled,0);
});
test('page and read API deny access before privileged database read, no dev bypass',()=>{
  const page=src('app/admin/interseason-results/page.tsx'),api=src('app/api/admin/interseason-results-view/route.ts');
  assert.match(page,/if \(!interseasonResultsEnabled\(process.env\)\) notFound\(\)/);
  assert.match(page,/await requireAdminPage\(true, "\/admin\/interseason-results"\)/);const guard=src("lib/admin-access-page-server.ts");assert.match(guard,/client.auth.getUser\(\)/);assert.match(guard,/adminDiscordIdentityAllowed\(getDiscordProviderId\(identity\), process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS\)/);
  assert.doesNotMatch(page,/NODE_ENV|supabaseAdmin/);
  assert.ok(api.indexOf('if (!interseasonResultsEnabled')<api.indexOf('return withPlayerAccountAdminDiscordGuard'));
  assert.ok(api.indexOf('return withPlayerAccountAdminDiscordGuard')<api.indexOf('supabaseAdmin.from'));
  assert.match(api,/private, no-store/);assert.match(api,/getPublishedInterseason\(selected\)/);
  assert.match(api,/getPlayerEmblemUrls\(\)/);assert.match(api,/\.in\('status',\['active','completed'\]\)/);
  assert.doesNotMatch(api,/\.insert\(|\.update\(|\.delete\(|export async function POST/);
});
test('UI confirmation uses existing POST only, no optimistic writes or browser persistence, refreshes after every outcome',()=>{
  const ui=src('app/admin/interseason-results/InterseasonResultsManager.tsx');
  assert.match(ui,/window.confirm/);assert.match(ui,/setPassword\(''\)/);assert.match(ui,/if\(lock.current\)return;lock.current=true/);
  assert.equal((ui.match(/method:'POST'/g)||[]).length,1);
  assert.match(ui,/fetch\(dq\?'\/api\/admin\/interseason-dq':replacing\?'\/api\/admin\/interseason-replace':reverting\?'\/api\/admin\/interseason-revert':'\/api\/admin\/interseason-results'/);assert.match(ui,/finally \{await verifyAfterWrite\(body.slug,confirmed\);\}/);assert.match(ui,/finally \{await verifyAfterWrite\(current.slug,confirmed>0\);\}/);assert.match(ui,/await fetchView\(slug\)[\s\S]*?catch \{setData\(null\)/);
  assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB|supabaseAdmin|resolve-tie/);
  assert.match(src('app/admin/interseason-draw-preview/page.tsx'),/interseasonResultsEnabled\(process.env\) &&/);
});
