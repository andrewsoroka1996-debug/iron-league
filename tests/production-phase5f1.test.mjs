import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../sql/' + name, import.meta.url), 'utf8');
const pre = read('READ_ONLY-production-phase5f1-preflight.sql');
const post = read('READ_ONLY-production-phase5f1-postflight.sql');
const review = read('REVIEW-ONLY-production-phase5f1-privileges.sql');
const tables = ['association_seed_ranks','coop_teams','featured_matches','match_result_revert_log','matches','news'];
const restricted = ['close_superseded_match_result_snapshot','protect_association_league_finalization','rls_auto_enable','sync_division_cup_winner'];
const paths = ['replace_player_in_division','replace_player_in_season','revert_player_replacement','set_weekly_featured_match','set_weekly_featured_pair','sync_division_cup_winner'];
test('5F1 review cannot execute as delivered and ends in rollback', () => {
  assert.match(review, /BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION/);
  assert.match(review, /ROLLBACK;\s*$/);
  assert.doesNotMatch(review, /^\s*COMMIT\s*;/mi);
});
test('5F1 only six named tables lose four privileges', () => {
  const actual = [...review.matchAll(/^REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public\.(\w+) FROM anon, authenticated;$/gm)].map(m => m[1]);
  assert.deepEqual(actual, tables);
  assert.equal((review.match(/^REVOKE .* ON TABLE /gm)||[]).length, 6);
  assert.doesNotMatch(review, /^\s*(CREATE TABLE|DROP|TRUNCATE TABLE|INSERT INTO|UPDATE |DELETE FROM|ALTER TABLE)/mi);
});
test('5F1 routine privileges and search paths are exact', () => {
  assert.deepEqual([...review.matchAll(/^REVOKE EXECUTE ON FUNCTION public\.(\w+)\(.*\) FROM PUBLIC, anon, authenticated;$/gm)].map(m=>m[1]).sort(), restricted.sort());
  assert.deepEqual([...review.matchAll(/^ALTER FUNCTION public\.(\w+)\(.*\) SET search_path TO pg_catalog, pg_temp;$/gm)].map(m=>m[1]).sort(), paths.sort());
  assert.equal((review.match(/^GRANT EXECUTE ON FUNCTION .* TO service_role, supabase_auth_admin;$/gm)||[]).length, 4);
  assert.doesNotMatch(review, /CREATE OR REPLACE FUNCTION/);
});
test('5F1 changes only postgres public scoped table defaults', () => {
  assert.equal((review.match(/^ALTER DEFAULT PRIVILEGES/gm)||[]).length, 1);
  assert.match(review, /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLES FROM anon, authenticated;/);
});
test('5F1 read-only checks and embedded fail-closed assertions', () => {
  for (const s of [pre,post]) {
    assert.match(s, /'all_ok'/);
    assert.equal((s.match(/^        \('public\./gm)||[]).length,21);
    assert.doesNotMatch(s,/^\s*(GRANT |REVOKE |ALTER |CREATE |DROP |INSERT |UPDATE |DELETE |DO |BEGIN;)/mi);
  }
  assert.match(pre,/pg_get_functiondef/);
  assert.match(post,/p\.prosrc/);
  assert.equal((review.match(/IF \(v_result->>'all_ok'\) IS DISTINCT FROM 'true'/g)||[]).length,2);
});
