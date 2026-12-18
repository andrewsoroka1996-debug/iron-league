import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {catalogMode,catalogPage,parseCatalogCommand,publicStage} from '../lib/universal-catalog.mjs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
import {planOfficialCommand} from '../lib/universal-official-stage.mjs';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_UNIVERSAL_PUBLIC_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_PUBLIC_MODE:'preview',IRON_LEAGUE_UNIVERSAL_PUBLIC_PREVIEW_DISCORD_ID:'123456789012345678'};
test('catalog is closed by default, exact production and owner preview gates',()=>{
 assert.equal(catalogMode({}),'off');assert.equal(catalogMode(env),'preview');
 for(const [k,v] of [['NODE_ENV','development'],['VERCEL_ENV','preview'],['IRON_LEAGUE_UNIVERSAL_PUBLIC_SCHEMA_VERIFIED','false'],['IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED','false'],['IRON_LEAGUE_UNIVERSAL_PUBLIC_PREVIEW_DISCORD_ID','123'],['NEXT_PUBLIC_SUPABASE_URL','https://example.com'],['IRON_LEAGUE_E2E_TEST_ONLY','true']])
  assert.equal(catalogMode({...env,[k]:v}),'off');
 assert.equal(catalogMode({...env,IRON_LEAGUE_UNIVERSAL_PUBLIC_MODE:'public'}),'public');
 assert.equal(catalogMode({...env,IRON_LEAGUE_UNIVERSAL_PUBLIC_MODE:'true'}),'off');
});
test('strict URL/scope commands and bounded pagination',()=>{
 const cmd={op:'tournament',org:'partner-a',tournament:'fast-cup',stage:randomUUID(),page:0};
 assert.deepEqual(parseCatalogCommand(cmd),cmd);
 assert.deepEqual(parseCatalogCommand({op:'org',org:'partner-a',page:1}),{op:'org',org:'partner-a',page:1});
 assert.ok(parseCatalogCommand({op:'player',playerId:'il-player',page:0}));
 for(const c of [{...cmd,org:'../../x'},{...cmd,org:'partner\n'},{...cmd,stage:'all'},{...cmd,page:10000},{...cmd,page:-1},{...cmd,user:randomUUID()},{...cmd,preview:true},{...cmd,op:'write'}])
  assert.equal(parseCatalogCommand(c),null);
 assert.equal(catalogPage('2'),1);assert.equal(catalogPage('99999'),9999);assert.equal(catalogPage(['2']),0);assert.equal(catalogPage('1\n'),0);
});
function fixture(rules){
 const oid=randomUUID(),tid=randomUUID(),playerIds=Array.from({length:rules.participantCount},(_,i)=>'player-'+i);
 const p=prepareUniversalConstructor({requestId:tid,title:'Cup',name:'Stage',rules,playerIds},oid,playerIds);
 const scope={orgId:oid,tournamentId:tid,stageId:p.stage.plan.stageId};
 let raw={organizationId:oid,tournamentId:tid,stageId:scope.stageId,status:'published',revision:1,tournamentStatus:'published',tournamentRevision:1,configuration:p.configuration,entries:p.stage.plan.entries,nodes:p.stage.nodes,finalSummary:null};
 return {get raw(){return raw;},result(kind,result){const command={id:randomUUID(),expectedRevision:raw.revision,kind:'result',nodeKey:kind,number:1,result};const plan=planOfficialCommand(raw,{...scope,op:'apply',page:0,tournamentRevision:raw.tournamentRevision,command});
  const changes=new Map(plan.changes.map(c=>[c.before.key,c.after]));raw={...raw,revision:raw.revision+1,tournamentRevision:raw.tournamentRevision+1,nodes:raw.nodes.map(n=>changes.get(n.key)??n)};}};
}
test('nonstandard knockout includes complete bracket and does not synthesize BYE games',()=>{
 const f=fixture({version:1,format:'single_elimination',participantCount:6,series:'single',finalSeries:'single',thirdPlace:true,autoOpen:true});
 const v=publicStage(f.raw,7);assert.equal(v.nodes.length,8);assert.equal(v.page,0);assert.equal(v.pages,1);assert.equal(v.nodes.filter(n=>n.status==='bye').length,2);assert.ok(v.nodes.filter(n=>n.status==='bye').every(n=>n.games.length===0));assert.equal(v.standings,null);
 assert.throws(()=>publicStage({...f.raw,nodes:f.raw.nodes.slice(1)},0));
});
test('large league calendar bounded, live table relies only on engine results',()=>{
 const f=fixture({version:1,format:'league',participantCount:64,circles:4,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference']});
 const first=f.raw.nodes[0];f.result(first.key,{status:'technical_score',goalsA:3,goalsB:0,decider:null,winnerSide:'A'});
 const v=publicStage(f.raw,0);assert.equal(v.pages,404);assert.equal(v.nodes.length,20);
 const w=v.standings[0].rows.find(r=>r.entryId===first.entryA);assert.equal(w.played,1);assert.equal(w.realPlayed,0);assert.equal(w.points,3);
 assert.equal(publicStage(f.raw,9999).nodes.length,4);
});
test('frozen final table is preserved rather than reranked',()=>{
 const f=fixture({version:1,format:'league',participantCount:2,circles:1,points:{win:3,draw:1,loss:0},tieBreaks:[]});
 const s=publicStage(f.raw,0).standings;
 const fixed=[{...s[0],rows:[...s[0].rows].reverse(),unresolved:[],complete:true}];
 assert.deepEqual(publicStage({...f.raw,status:'completed',revision:2,finalSummary:{standings:fixed,placements:null}},0).standings,fixed);
});
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('SQL is review-only, scoped read, default invisible, no grants or writes to existing rows',()=>{
 const sql=read('sql/REVIEW-ONLY-universal-u3-catalog.sql');
 assert.match(sql,/RAISE EXCEPTION 'U3 R3 REVIEW ONLY'/);
 assert.match(sql,/public_read_enabled boolean NOT NULL DEFAULT false/);
 assert.match(sql,/STABLE SECURITY DEFINER SET search_path=pg_catalog/);
 assert.match(sql,/platform_owners po WHERE po.auth_user_id=p_user AND po.discord_provider_id=p_discord/);
 assert.match(sql,/v_preview OR o.public_read_enabled/g);
 assert.match(sql,/g.status IN \('played','technical_score'\)/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public.il_universal_catalog_v1\(uuid,text,jsonb\) FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(sql,/ROLLBACK;\s*$/);
 assert.doesNotMatch(sql,/\b(?:INSERT INTO|UPDATE il_universal\.|DELETE FROM|GRANT EXECUTE|TRUNCATE TABLE)\b/i);
 assert.doesNotMatch(sql,/private_payload|evidence_bytes|stage_commands|result_submissions|audit_events/);
});
test('server preview verifies identity before privileged client and all pages are dynamic unindexed',()=>{
 const server=read('lib/universal-catalog-server.ts');
 assert.ok(server.indexOf('session.auth.getUser()')<server.indexOf("await import('./supabase-admin')"));
 assert.match(server,/discord!==process.env.IRON_LEAGUE_UNIVERSAL_PUBLIC_PREVIEW_DISCORD_ID/);
 assert.match(server,/error.code==='42501'\)return null/);
 for(const path of ['app/organizations/[slug]/page.tsx','app/organizations/[slug]/[tournament]/page.tsx','app/players/[id]/universal/page.tsx']){
  const page=read(path);assert.match(page,/dynamic='force-dynamic'/);assert.match(page,/revalidate=0/);assert.match(page,/robots:\{index:false,follow:false\}/);
 }
 assert.match(read('components/UniversalPlayerHistory.tsx'),/catalogMode\(process.env\)==='off'\)return null/);
});
