// Static guard tests. These do NOT execute PostgreSQL or certify runtime ACLs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('sql/REVIEW-ONLY-universal-u1-foundation.sql');
const preflight=read('sql/READ_ONLY-universal-u1-preflight.sql');
test('DDL is blocked inside transaction before any DDL and ends rollback',()=>{
 assert.ok(sql.indexOf('BEGIN;')<sql.indexOf('RAISE EXCEPTION'));
 assert.ok(sql.indexOf('RAISE EXCEPTION')<sql.indexOf('CREATE SCHEMA'));
 assert.match(sql,/ROLLBACK;\s*$/);
 assert.doesNotMatch(sql,/^\s*COMMIT\s*;/im);
 assert.doesNotMatch(sql,/^\s*CREATE\s+(TABLE|FUNCTION|SCHEMA)\s+(public|auth|storage)\./im);
});
test('16 new tables only, schema private, all browser and service role rights revoked',()=>{
 const tables=[...sql.matchAll(/^CREATE TABLE il_universal\.(\w+)/gm)].map(m=>m[1]);
 assert.equal(tables.length,16); assert.equal(new Set(tables).size,16);
 assert.match(sql,/REVOKE ALL ON SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role/);
 assert.match(sql,/ALTER TABLE il_universal\.%I ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/ALTER TABLE il_universal\.%I FORCE ROW LEVEL SECURITY/);
 assert.match(sql,/REVOKE ALL ON ALL TABLES IN SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role/);
 assert.match(sql,/REVOKE ALL ON ALL FUNCTIONS IN SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role/);
 assert.doesNotMatch(sql,/^\s*(GRANT|CREATE POLICY)\s/im);
 assert.doesNotMatch(sql,/^\s*(INSERT INTO|UPDATE|DELETE FROM|TRUNCATE|DROP)\s/im);
});
test('scope constraints use composite organization keys and source references, no private identity copied into player registry',()=>{
 for(const fk of [
 'FOREIGN KEY(organization_id,season_id) REFERENCES il_universal.seasons(organization_id,id)',
 'FOREIGN KEY(organization_id,source_tournament_id,source_stage_id) REFERENCES il_universal.stages',
 'FOREIGN KEY(organization_id,tournament_id,entry_id) REFERENCES il_universal.entries',
 'FOREIGN KEY(organization_id,tournament_id,stage_id,entry_a) REFERENCES il_universal.stage_entries',
 'FOREIGN KEY(organization_id,tournament_id,stage_id,entry_b) REFERENCES il_universal.stage_entries',
 'FOREIGN KEY(organization_id,tournament_id,stage_id,tie_id,entry_a,entry_b) REFERENCES il_universal.ties',
 'REFERENCES public.il_legacy_players(id) ON DELETE RESTRICT',
 'REFERENCES public.player_profiles(id) ON DELETE RESTRICT'
 ]) {
   assert.ok(sql.includes(fk),fk);
 }
 assert.match(sql,/CHECK\(entry_b<>entry_a\)/);
 assert.match(sql,/CREATE TRIGGER u1_stage_version_immutable BEFORE UPDATE OR DELETE/);
 assert.match(sql,/CREATE TRIGGER u1_tournament_version_immutable BEFORE UPDATE OR DELETE/);
});
test('account erasure cascade on membership and nullable actor, checks current exact Discord and active jobs',()=>{
 assert.match(sql,/auth_user_id uuid NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
 assert.match(sql,/actor_user_id uuid REFERENCES auth\.users\(id\) ON DELETE SET NULL/);
 assert.match(sql,/i\.provider_id=p_discord/);
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM public\.il_account_erasure_jobs/);
 assert.doesNotMatch(sql,/SECURITY DEFINER/);
});
test('preflight is read only and returns aggregate values, never identity rows',()=>{
 assert.match(preflight,/BEGIN TRANSACTION READ ONLY/);
 assert.match(preflight,/ROLLBACK;\s*$/);
 assert.doesNotMatch(preflight,/^\s*(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|GRANT)\s/im);
});
