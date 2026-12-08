import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const sql=read('sql/REVIEW-ONLY-production-phase5f2-f3-account-migration.sql');
const old=read('sql/REVIEW-ONLY-production-phase5f2-account-schema.sql');
const link=read('lib/player-account-link-server.ts');
const profile=read('lib/player-profile-request-server.ts');
test('5F3 combined review is blocked and has a single rollback transaction',()=>{
  assert.match(sql,/BEGIN;\s*DO \$review_only\$ BEGIN\s*RAISE EXCEPTION/);
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1); assert.match(sql,/ROLLBACK;\s*$/); assert.doesNotMatch(sql,/^\s*COMMIT;/mi);
  assert.ok(sql.includes(old.slice(old.indexOf('DO $migration$'),old.indexOf('-- Phase 5F3 must be integrated'))));
});
test('5F3 exact API contracts and original two slot triggers preserved',()=>{
  assert.match(sql,/CREATE OR REPLACE FUNCTION public\.il_guard_pending_player_request_slot\(\)/);
  assert.equal((sql.match(/^CREATE FUNCTION public\./gm)||[]).length,3);
  assert.doesNotMatch(sql,/^\s*(DROP FUNCTION|DROP TRIGGER|CREATE TRIGGER|DROP TABLE|CREATE TABLE)/mi);
  assert.match(link,/rpc\("admin_decide_player_discord_link_v53"/);
  assert.match(profile,/APPROVAL_RPC = "admin_approve_new_player_profile_v53"/);
  assert.match(sql,/p_request_id uuid,\s*p_action text,\s*p_reason text,\s*p_expected_discord_id text,\s*p_expected_player_id text/);
  assert.match(sql,/p_request_id uuid,\s*p_expected_discord_id text,\s*p_legacy_ids text\[\],\s*p_legacy_nicknames text\[\]/);
});
test('5F3 shared slot precedes quota, verifies identity and freezes decisions',()=>{
  const guard=sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.il_guard_pending_player_request_slot'),sql.indexOf('CREATE FUNCTION public.admin_approve_new_player_profile_v53'));
  assert.ok(guard.indexOf('INSERT INTO public.il_pending_player_request_slots')<guard.indexOf("interval '24 hours'"));
  assert.match(guard,/transaction_isolation.*read committed/);
  assert.match(guard,/NEW\.discord_user_id IS DISTINCT FROM OLD\.discord_user_id/);
  assert.match(guard,/OLD.status <> 'pending' AND NEW IS DISTINCT FROM OLD/);
  assert.match(guard,/Approved request lacks matching profile and link/);
  assert.match(guard,/Approved request lacks matching link/);
  assert.match(guard,/DELETE FROM public\.il_pending_player_request_slots/);
  assert.match(sql,/INTO STRICT v_id, v_metadata[\s\S]*?FOR SHARE/);
});
test('5F3 exact execute privileges and safe search paths',()=>{
  assert.equal((sql.match(/^GRANT EXECUTE ON FUNCTION public\.admin_.*_v53\(/gm)||[]).length,2);
  assert.equal((sql.match(/^REVOKE ALL ON FUNCTION public\./gm)||[]).length,6);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.admin_decide_player_discord_link\(uuid,text,text\) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin/);
  assert.equal((sql.match(/SET search_path = pg_catalog, pg_temp/g)||[]).length,4);
  assert.match(sql,/ALTER TABLE public.player_profiles ADD CONSTRAINT il_player_profile_no_double_spaces/);
});
test('5F3 read-only metadata checks are embedded, actual binding checked',()=>{
  for (const stage of ['preflight','postflight']) {
    const s=read('sql/READ_ONLY-production-phase5f3-'+stage+'.sql').split('\n').slice(2).join('\n').trim().replace(/;$/,'');
    assert.ok(sql.includes(s.split('\n').map(l=>'    '+l).join('\n')));
    assert.doesNotMatch(s,/^\s*(ALTER|CREATE|DROP|UPDATE|DELETE|INSERT|GRANT|REVOKE|DO)\b/mi);
    assert.match(s,/md5\(replace\(p.prosrc/); assert.match(s,/aclexplode/); assert.match(s,/all_ok/);
  }
  assert.match(sql,/PERFORM public.il_verified_request_discord_v53\(l.auth_user_id,l.discord_user_id\)/);
});
