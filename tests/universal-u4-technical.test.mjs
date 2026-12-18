import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {prepareUniversalConstructor} from '../lib/universal-constructor.mjs';
import {orgTechnicalEnabled} from '../lib/universal-organization.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const org=randomUUID(),playerIds=['player-a','player-b'];
const cfg={requestId:randomUUID(),title:'Cup',name:'League',playerIds,rules:{version:1,format:'league',participantCount:2,circles:1,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference']}};
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED:'true',IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_TECHNICAL_ENABLED:'true',IRON_LEAGUE_UNIVERSAL_TECHNICAL_SCHEMA_VERIFIED:'true'};
test('technical mode gated independently; ordinary configuration unchanged',()=>{
 assert.equal(orgTechnicalEnabled({}),false);assert.equal(orgTechnicalEnabled(env),true);
 for(const key of Object.keys(env))assert.equal(orgTechnicalEnabled({...env,[key]:undefined}),false,key);
 const a=prepareUniversalConstructor(cfg,org,playerIds),b=prepareUniversalConstructor({...cfg,technical:true},org,playerIds);
 assert.equal(Object.hasOwn(a.configuration,'technical'),false);
 assert.equal(b.configuration.technical,true);assert.deepEqual(a.stage,b.stage);
 assert.deepEqual(prepareUniversalConstructor(b.configuration,org,playerIds),b);
 assert.ok(Object.isFrozen(b.configuration));
});
test('technical type cannot be changed on append or supplied in noncanonical form',()=>{
 for(const technical of [null,false,'true',1,{},undefined])assert.throws(()=>prepareUniversalConstructor({...cfg,technical},org,playerIds));
 const scope={tournamentId:randomUUID(),entryIds:{},newId:randomUUID};
 assert.throws(()=>prepareUniversalConstructor({...cfg,technical:true},org,playerIds,scope));
 assert.ok(prepareUniversalConstructor(cfg,org,playerIds,scope));
});
test('technical SQL guarded, classification immutable, server RPC ungranted, append inherits, active roster enforced',()=>{
 const sql=read('sql/REVIEW-ONLY-universal-u4-technical.sql');
 assert.match(sql,/RAISE EXCEPTION 'REVIEW ONLY:/);assert.match(sql,/ROLLBACK;\s*$/);
 assert.match(sql,/ADD COLUMN is_technical boolean NOT NULL DEFAULT false/);
 assert.match(sql,/BEFORE UPDATE OF is_technical ON il_universal.tournaments/);
 assert.match(sql,/NEW.is_technical IS DISTINCT FROM OLD.is_technical/);
 assert.match(sql,/INSERT INTO il_universal.tournaments\(organization_id,id,slug,title,status,revision,is_technical\)/);
 assert.equal((sql.match(/Technical participant not active in roster/g)||[]).length,2);
 assert.match(sql,/IF p_config \? 'technical' THEN RAISE EXCEPTION 'Technical mode is inherited from tournament'/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.il_universal_publish_technical_v1\(uuid,uuid,text,jsonb,jsonb\) FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(sql,/v_id:=public\.il_universal_publish_v1\(p_org,p_user,p_discord,p_config,p_stage\)/);
 assert.doesNotMatch(sql,/^GRANT /m);
});
test('technical catalog list and direct detail denied publicly, player history excludes even in owner preview',()=>{
 const sql=read('sql/REVIEW-ONLY-universal-u4-technical.sql');
 assert.equal((sql.match(/\(v_preview OR NOT t\.is_technical\)/g)||[]).length,2);
 assert.match(sql,/WHERE e\.player_id=p_cmd->>'playerId' AND t\.status IN \('published','completed'\) AND NOT t\.is_technical AND \(v_preview OR o\.public_read_enabled\)/);
 assert.equal((sql.match(/'tournament',CASE WHEN t\.is_technical THEN '\[Технічний\] '/g)||[]).length,2);
});
test('route technical publication cannot fall back to old RPC when schema missing',()=>{
 const route=read('app/api/universal-organizations/route.ts');
 assert.match(route,/if\(plan\.configuration\.technical===true&&!orgTechnicalEnabled\(process.env\)\)return reply\(404/);
 assert.match(route,/plan\.configuration\.technical===true\?'il_universal_publish_technical_v1':'il_universal_publish_v1'/);
 assert.match(read('app/api/admin/universal-constructor/route.ts'),/if\(plan\.configuration\.technical===true\)return reply\(400/);
});
