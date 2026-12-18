import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareUniversalConstructor,PREVIEW_ORG,constructorPreviewEnabled,constructorPublicationEnabled} from '../lib/universal-constructor.mjs';
const requestId='24909293-669a-46b2-8922-0ca05e183aac';
const org='afa19b35-626f-4fca-a8b3-c205071260d7';
const players=Array.from({length:64},(_,i)=>'player-'+(i+1));
const base=(n=5)=>({requestId,title:'Кубок',name:'Плей-оф',playerIds:players.slice(0,n),rules:{version:1,format:'single_elimination',participantCount:n,series:'single',finalSeries:'aggregate_two',thirdPlace:true,autoOpen:false}});
const make=x=>prepareUniversalConstructor(x,PREVIEW_ORG,players);
for(let n=4;n<=64;n++)test('exact preview/server topology '+n,()=>{
  const p=make(base(n)),q=prepareUniversalConstructor(p.configuration,org,players);
  assert.equal(p.counts.byes,2**Math.ceil(Math.log2(n))-n);
  assert.deepEqual(p.stage.nodes,q.stage.nodes);
  assert.deepEqual(p.configuration,q.configuration);
  assert.equal(q.stage.plan.organizationId,org);
  assert.equal(p.counts.slots,2**Math.ceil(Math.log2(n)));
  assert.ok(p.stage.nodes.every(n=>n.games.every(g=>g.result.status==='scheduled')));
  assert.ok(p.stage.nodes.filter(n=>['waiting','bye'].includes(n.status)).every(n=>n.games.length===0));
  assert.ok(Object.isFrozen(p.configuration));
});
test('manual draw valid and stable',()=>{
  const x=base(5);x.draw=[players[4],null,players[3],null,players[2],null,players[1],players[0]];
  assert.deepEqual(make(x).configuration.draw,x.draw);
});
test('group mapping and calendar',()=>{
  const x=base(7);x.rules={version:1,format:'groups',participantCount:7,groupSizes:[3,4],circles:2,points:{win:3,draw:1,loss:0},tieBreaks:['head_to_head']};
  x.groups=[players.slice(4,7),players.slice(0,4)];
  const p=make(x);assert.equal(p.counts.games,18);assert.deepEqual(p.configuration.groups,x.groups);
  assert.deepEqual(make(p.configuration).stage.nodes,p.stage.nodes);
});
test('maximum calendar',()=>{
  const x=base(64);x.rules={version:1,format:'league',participantCount:64,circles:4,points:{win:3,draw:1,loss:0},tieBreaks:[]};
  const p=make(x);assert.equal(p.counts.games,8064);
  assert.ok(Buffer.byteLength(JSON.stringify(p.stage))<16777216);
});
for(const [name,modify] of [
  ['client org injection',x=>({...x,organizationId:org})],
  ['client stage injection',x=>({...x,stage:{}})],
  ['client result injection',x=>({...x,nodes:[]})],
  ['unknown player',x=>({...x,playerIds:['missing',...x.playerIds.slice(1)]})],
  ['duplicate',x=>({...x,playerIds:[x.playerIds[1],...x.playerIds.slice(1)]})],
  ['BYE vs BYE',x=>({...x,draw:[null,null,x.playerIds[0],null,...x.playerIds.slice(1)]})],
  ['bad request',x=>({...x,requestId:org.toUpperCase()})],
  ['wrong format',x=>({...x,groups:[x.playerIds]})],
  ['bad title',x=>({...x,title:' '} )],
])test('reject '+name,()=>assert.throws(()=>make(modify(base()))));
test('default closed and environment separation',()=>{
 const e={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_UNIVERSAL_PUBLISH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_PILOT_ORG_ID:org};
 assert.equal(constructorPublicationEnabled({}),false);assert.equal(constructorPublicationEnabled(e),true);
 for(const [k,v] of [['NODE_ENV','development'],['VERCEL_ENV','preview'],['IRON_LEAGUE_UNIVERSAL_PILOT_ORG_ID','wrong'],['IRON_LEAGUE_UNIVERSAL_SCHEMA_VERIFIED','false'],['IRON_LEAGUE_E2E_TEST_ONLY','true']])assert.equal(constructorPublicationEnabled({...e,[k]:v}),false);
 assert.equal(constructorPreviewEnabled({NODE_ENV:'development',IRON_LEAGUE_UNIVERSAL_PREVIEW_ENABLED:'true'}),true);
 assert.equal(constructorPreviewEnabled({...e,IRON_LEAGUE_UNIVERSAL_PREVIEW_ENABLED:'true'}),false);
});
const sql=readFileSync(new URL('../sql/REVIEW-ONLY-universal-u2-publication.sql',import.meta.url),'utf8');
test('review SQL guarded, revoked, rollback only',()=>{
 assert.match(sql,/BEGIN;\s*DO \$hard_stop\$/);assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/^\s*COMMIT\s*;/mi);
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/REVOKE ALL ON FUNCTION public\.il_universal_publish_v1[^;]+FROM PUBLIC,anon,authenticated,service_role/);
 assert.doesNotMatch(sql,/^\s*GRANT\s/mi);
});
test('review SQL actor, locks, receipt, provenance and scheduled-only boundary',()=>{
 for(const s of ['public.il_verified_request_discord_v53(p_user,p_discord)','pg_try_advisory_xact_lock','FOR SHARE','can_manage_organization(p_org,p_user,p_discord,false)','v_old IS DISTINCT FROM p_config','FOR KEY SHARE','ON CONFLICT DO NOTHING','Unresolved slot has games','Invalid initial game','Resolved entry mismatch'])assert.ok(sql.includes(s),s);
 assert.doesNotMatch(sql,/(?:INSERT INTO|UPDATE|DELETE FROM) public\.(?:matches|player_profiles|il_legacy_players|il_account_erasure_jobs)/i);
});
test('route gates before directory, service client and RPC',()=>{
 const route=readFileSync(new URL('../app/api/admin/universal-constructor/route.ts',import.meta.url),'utf8');
 assert.match(route,/if\(!enabled\(\)\)return reply\(404/);
 assert.match(route,/adminRequestOriginAllowed\(request\)/);
 assert.match(route,/withPlayerAccountAdminDiscordGuard\(request,async actor/);
 assert.ok(route.indexOf('adminPasswordMatches(password,512)')<route.indexOf("import('../../../../lib/supabase-admin')"));
 assert.ok(route.indexOf('prepareUniversalConstructor(configuration,org')<route.indexOf(".rpc('il_universal_publish_v1'"));
 assert.match(route,/p_user:actor.userId,p_discord:actor.discordId/);
 assert.doesNotMatch(route,/export (?:async )?function GET/);
});
test('local preview has no privileged database reads and no production default',()=>{
 const page=readFileSync(new URL('../app/admin/universal-constructor/page.tsx',import.meta.url),'utf8');
 assert.match(page,/if\(!local&&!live\)notFound\(\)/);
 assert.match(page,/if\(live\)await requireAdminPage/);
 assert.match(page,/const approved=live\?await/);
 assert.match(page,/\.map\(\(\{id,nickname\}\)=>\(\{id,nickname\}\)\)/);
});

test('constructor owns dark background and places section headings inside panels',()=>{
 const editor=readFileSync(new URL('../app/admin/universal-constructor/ConstructorEditor.tsx',import.meta.url),'utf8');
 assert.match(editor,/<main className="[^"]*min-h-screen[^"]*bg-il-background[^"]*text-il-text/);
 assert.match(editor,/const panel='[^']*bg-il-surface/);
 for(const heading of ['constructor-settings-heading','constructor-players-heading']){
   assert.ok(editor.includes('<h2 id="'+heading+'"'));
   assert.ok(editor.includes('<fieldset aria-labelledby="'+heading+'"'));
 }
 assert.doesNotMatch(editor,/<legend[^>]*>\s*[12]\./);
});
