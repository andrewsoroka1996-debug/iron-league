import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../sql/phase14-erasure-review/REVIEW-ONLY-14C-cleanup-R4.sql',import.meta.url),'utf8');
const routines=[...s.matchAll(/CREATE FUNCTION public\.(\w+)\(/g)].map(m=>m[1]);
const protectedTables=['matches','il_legacy_players','player_profiles','player_emblems','il_interseason_games','il_interseason_tournaments','il_interseason_participants','il_interseason_ties','il_interseason_awards','il_result_target_generations','il_public_result_generations'];
test('review blocker precedes DDL; rollback; all five routines revoked',()=>{
 assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('CREATE FUNCTION'));
 assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/^\s*COMMIT\s*;/im);assert.doesNotMatch(s,/^\s*GRANT\s/im);
 assert.equal(routines.length,5);
 for(const r of routines)assert.match(s,new RegExp(`REVOKE ALL ON FUNCTION public\\.${r}\\([^;]+service_role,supabase_auth_admin;`));
});
test('no direct writes to sporting tables, Auth or Storage',()=>{
 for(const table of [...protectedTables.map(t=>'public.'+t),'auth.users','auth.identities','auth.sessions','storage.objects'])assert.doesNotMatch(s,new RegExp(`(?:UPDATE|DELETE FROM|INSERT INTO)\\s+${table.replace('.','\\.')}\\b`,'i'));
});
test('proof classification pins source dependencies and refuses unconfirmed current or unsettled evidence',()=>{
 for(const name of ['il_public_result_read_v1','il_public_result_target_v1','il_public_result_metadata_ready_v1','il_public_result_bump_v1','il_public_result_source_changed_v1','il_public_result_event_changed_v1','il_public_result_matches_changed_v1','il_public_result_games_changed_v1','il_public_result_event_changed_v1'])assert.ok(s.includes(name));
 assert.match(s,/generation_now<b\.generation/);assert.match(s,/generation_now=b\.generation/);assert.match(s,/proof:=public\.il_public_result_read_v1\(r\.target_key\)/);assert.match(s,/Current proof requires review/);assert.match(s,/Unsettled result upload/);
});
test('scrub is limited to exact actor or verified player, with retained proof path',()=>{
 assert.match(s,/Erasure identity pair mismatch/);assert.match(s,/Ownership changed/);assert.match(s,/Protected account/);assert.match(s,/WHERE r\.auth_user_id=j\.auth_user_id/);
 assert.match(s,/state=CASE WHEN state='pending' THEN 'cancelled'/);assert.match(s,/proofs->'retained_requests' @> jsonb_build_array\(r\.id\)/);assert.match(s,/DELETE FROM public\.il_player_profile_images WHERE player_id=j\.player_id/);
});
test('start and terminal transitions require exact durable state and final absent references',()=>{
 assert.match(s,/RETURN public\.il_account_erasure_prepare_review_v1\(p_job\)/);assert.match(s,/Erasure object or live reference remains/);assert.match(s,/Auth account remains/);assert.match(s,/Residual account data/);assert.match(s,/auth_user_id=NULL,discord_id=NULL,player_id=NULL/);
});
