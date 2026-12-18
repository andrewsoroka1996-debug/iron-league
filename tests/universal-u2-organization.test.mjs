import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {parseOrganizationCommand,orgEnabled,orgPublishEnabled,platformMutation,balancedGroupSizes,groupSizesValid} from '../lib/universal-organization.mjs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
import {randomKnockoutDraw} from '../lib/universal-draw-calendar.mjs';
const org=randomUUID(),tournament=randomUUID(),requestId=randomUUID(),other=randomUUID();
const discord='123456789012345678';
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true'};
test('organization release gates and separate publication gate are default denied',()=>{
 assert.equal(orgEnabled({}),false);assert.equal(orgEnabled(env),true);assert.equal(orgPublishEnabled(env),false);
 const live={...env,IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED:'true'};
 assert.equal(orgPublishEnabled(live),true);
 for(const key of Object.keys(env))assert.equal(orgEnabled({...env,[key]:'false'}),false,key);
 for(const key of ['IRON_LEAGUE_E2E_TEST_ONLY','IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED'])assert.equal(orgPublishEnabled({...live,[key]:'true'}),false,key);
});
const commands=[
 {op:'list'},{op:'detail',orgId:org},{op:'context',orgId:org,tournamentId:tournament},
 {op:'create',slug:'agassi-cup',name:'Кубок',ownerDiscord:discord,password:'x'},
 {op:'status',orgId:org,revision:0,status:'suspended',password:'x'},
 {op:'recovery_owner',orgId:org,revision:0,targetDiscord:discord,password:'x'},
 {op:'revoke_owner',orgId:org,revision:0,targetDiscord:discord,password:'x'},
 {op:'settings',orgId:org,revision:0,name:'Назва',ratingsEnabled:false},
 {op:'roster_set',orgId:org,revision:0,playerId:'player-1',activity:'reserve'},
 {op:'roster_remove',orgId:org,revision:0,playerId:'player-1'},
 {op:'role_set',orgId:org,revision:0,targetDiscord:discord,revoked:true},
 {op:'publish',orgId:org,configuration:{}},
 {op:'append',orgId:org,tournamentId:tournament,revision:1,sourceIds:[other],configuration:{}}
];
for(const c of commands)test('strict operation '+c.op,()=>{
 assert.deepEqual(parseOrganizationCommand(c),c);
 for(const k of ['p_user','p_discord','platform','role','isHidden','sql','stage','userId','organizationId'])assert.equal(parseOrganizationCommand({...c,[k]:true}),null,k);
 for(const k of Object.keys(c)){const d={...c};delete d[k];assert.equal(parseOrganizationCommand(d),null,k);}
 assert.equal(platformMutation(c.op),Object.hasOwn(c,'password'));
});
test('invalid domain values, stale revision representation, and duplicate sources rejected',()=>{
 for(const c of [{...commands[1],orgId:'no'},{...commands[3],slug:'bad slug'},{...commands[3],ownerDiscord:'foo'},
 {...commands[4],revision:'0'},{...commands[4],status:'published'},{...commands[7],ratingsEnabled:'true'},
 {...commands[8],activity:'banned'},{...commands[9],playerId:'../bad'},{...commands[10],revoked:'false'},
 {...commands[12],sourceIds:[other,other]},{...commands[12],sourceIds:'anything'}, {op:'constructor'}])
 assert.equal(parseOrganizationCommand(c),null);
});
test('balanced groups every legal roster and group count',()=>{
 for(let n=4;n<=64;n++)for(let g=2;g<=Math.floor(n/2);g++){
  const s=balancedGroupSizes(n,g);assert.equal(s.length,g);assert.ok(groupSizesValid(s,n));assert.ok(Math.max(...s)-Math.min(...s)<=1);
 }
 assert.deepEqual(balancedGroupSizes(10,3),[4,3,3]);assert.deepEqual(balancedGroupSizes(3,2),[]);
 assert.ok(groupSizesValid([3,5],8));assert.equal(groupSizesValid([1,7],8),false);
});
const ids=Array.from({length:8},(_,i)=>'player-'+i);
const config={requestId,title:'Кубок',name:'Етап',playerIds:ids.slice(0,4),rules:{version:1,format:'single_elimination',participantCount:4,series:'single',finalSeries:'single',thirdPlace:false,autoOpen:true}};
test('append stage keeps existing entry identities, uses new stage id and never shares old topology',()=>{
 const entryIds={[ids[0]]:randomUUID(),[ids[1]]:randomUUID(),[ids[7]]:randomUUID()};
 const p=prepareUniversalConstructor(config,org,ids,{tournamentId:tournament,entryIds,newId:randomUUID});
 assert.equal(p.stage.plan.tournamentId,tournament);assert.equal(p.stage.plan.stageId,requestId);
 assert.equal(p.stage.plan.entries[0].id,entryIds[ids[0]]);assert.equal(p.stage.plan.entries[1].id,entryIds[ids[1]]);
 assert.ok(!p.stage.plan.entries.some(e=>e.id===entryIds[ids[7]]));assert.equal(p.counts.games,2);
 assert.ok(p.stage.nodes.every(n=>n.games.every(g=>g.result.status==='scheduled')));
 const q=prepareUniversalConstructor(p.configuration,org,ids,{tournamentId:tournament,entryIds:Object.fromEntries(p.stage.plan.entries.map(e=>[e.playerId,e.id])),newId:()=>assert.fail('no new entries')});
 assert.deepEqual(p.stage,q.stage);
 assert.throws(()=>prepareUniversalConstructor(config,org,ids.slice(1),{tournamentId:tournament,entryIds,newId:randomUUID}));
 assert.throws(()=>prepareUniversalConstructor(config,org,ids,{tournamentId:tournament,entryIds,newId:()=>entryIds[ids[0]]}));
});
test('append manual groups and knockout versions preserve explicit draw with stable IDs',()=>{
 const entryIds=Object.fromEntries(ids.map(id=>[id,randomUUID()]));
 const raw={...config,playerIds:ids,rules:{version:1,format:'groups',participantCount:8,groupSizes:[3,5],circles:2,points:{win:3,draw:1,loss:0},tieBreaks:[]},groups:[ids.slice(5),ids.slice(0,5)]};
 const p=prepareUniversalConstructor(raw,org,ids,{tournamentId:tournament,entryIds,newId:randomUUID});
 assert.equal(p.counts.games,26);assert.deepEqual(p.configuration.groups,raw.groups);
 const q=prepareUniversalConstructor(config,org,ids,{tournamentId:tournament,entryIds,newId:randomUUID});
 assert.equal(randomKnockoutDraw(q.stage.plan.entries.map(e=>e.id)).length,4);
});
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('sql/REVIEW-ONLY-universal-u2-organization.sql');
test('SQL deployment artifact fail closed; no permissions added or legacy writes',()=>{
 assert.match(sql,/BEGIN;\s*DO \$hard_stop\$/);assert.match(sql,/ROLLBACK;\s*$/);
 assert.doesNotMatch(sql,/^\s*(?:COMMIT|GRANT)\b/mi);
 assert.doesNotMatch(sql,/(?:INSERT INTO|UPDATE|DELETE FROM)\s+(?:public|auth)\./i);
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);
 for(const fn of ['manage_v1','append_stage_v1'])assert.match(sql,new RegExp('REVOKE ALL ON FUNCTION public\\.il_universal_'+fn+'[^;]+FROM PUBLIC,anon,authenticated,service_role'));
});
test('SQL security fences, source eligibility and exclusive stage mutation predicates (static)',()=>{
 for(const x of ['public.il_verified_request_discord_v53(p_user,p_discord)','il_universal.platform_owners','can_manage_organization(v_org,p_user,p_discord,false)','Platform scope denied','Owner role protected','Another bound owner required','Stale organization revision','pg_try_advisory_xact_lock','Player provenance mismatch','Stale tournament','Player outside completed source stages','Entry identity mismatch','Source stage scope or status invalid','v_old IS DISTINCT FROM v_receipt','Invalid initial game'])assert.ok(sql.includes(x),x);
 assert.doesNotMatch(sql,/UPDATE il_universal\.(?:games|ties|stage_versions|tournament_versions|bracket_slots|stage_entries)\b/);
 assert.match(sql,/DELETE FROM il_universal\.organization_players WHERE organization_id=v_org AND player_id=v_player/);
});
test('server route uses verified identities, gates, scoped data and no password to RPC (static)',()=>{
 const r=read('app/api/universal-organizations/route.ts');
 for(const x of ['if(!orgEnabled(process.env))','adminRequestOriginAllowed(request)','client.auth.getUser()','identities.length===1','getDiscordProviderId','adminDiscordIdentityAllowed','adminPasswordMatches','delete command.password','prepareUniversalConstructor(cmd.configuration,cmd.orgId','p_sources:cmd.sourceIds','scope.data.role','Cache-Control'])assert.ok(r.includes(x),x);
 assert.ok(r.indexOf('client.auth.getUser()')<r.indexOf("import('../../../lib/supabase-admin')"));
 assert.doesNotMatch(r,/export (?:async )?function GET/);
});
