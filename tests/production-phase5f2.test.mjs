import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../sql/'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const review=read('REVIEW-ONLY-production-phase5f2-account-schema.sql');
const pre=read('READ_ONLY-production-phase5f2-preflight.sql');
const post=read('READ_ONLY-production-phase5f2-postflight.sql');
test('5F2 review blocked before locks or DDL and always rollback',()=>{
  assert.match(review,/BEGIN;\s*DO \$review_only\$ BEGIN\s*RAISE EXCEPTION/);
  assert.ok(review.indexOf('RAISE EXCEPTION')<review.indexOf('LOCK TABLE'));
  assert.match(review,/ROLLBACK;\s*$/); assert.doesNotMatch(review,/^\s*COMMIT;/mi);
});
test('5F2 only three audited tables are altered; no profile or Auth writes',()=>{
  assert.deepEqual([...new Set([...review.matchAll(/^\s*ALTER TABLE public\.(\w+)/gm)].map(m=>m[1]))].sort(),['player_discord_link_requests','player_discord_links','player_profile_creation_requests']);
  assert.deepEqual([...review.matchAll(/^\s*UPDATE public\.(\w+)/gm)].map(m=>m[1]),['player_discord_link_requests']);
  assert.doesNotMatch(review,/^\s*(CREATE TABLE|DROP TABLE|DELETE FROM|INSERT INTO|GRANT |REVOKE |CREATE (?:OR REPLACE )?FUNCTION|ALTER FUNCTION|DROP FUNCTION|ALTER POLICY|CREATE POLICY)/mi);
});
test('5F2 backfill matches existing owner, target and canonical Discord; exactly one row',()=>{
  assert.match(review,/JOIN auth\.identities i\s+ON i\.user_id=l\.auth_user_id AND i\.provider='discord' AND i\.provider_id=l\.discord_user_id/);
  assert.match(review,/r\.auth_user_id=l\.auth_user_id AND r\.player_id=l\.player_id AND r\.status='approved'/);
  assert.match(review,/GET DIAGNOSTICS v_rows = ROW_COUNT;\s*IF v_rows <> 1/);
  assert.match(review,/IF v_before IS DISTINCT FROM v_after/);
});
test('5F2 mandatory Discord columns, rejection checks and two quota indexes',()=>{
  assert.equal((review.match(/ADD COLUMN discord_user_id text;/g)||[]).length,2);
  assert.equal((review.match(/ALTER COLUMN discord_user_id SET NOT NULL/g)||[]).length,2);
  assert.equal((review.match(/ADD CONSTRAINT \w+ CHECK \(discord_user_id ~ '\^\[0-9\]\{17,20\}\$'\)/g)||[]).length,3);
  assert.equal((review.match(/status='rejected' AND decided_at IS NOT NULL AND decision_reason IS NOT NULL/g)||[]).length,2);
  assert.equal((review.match(/^\s*CREATE INDEX il_\w+_request_user_created ON public\.\w+\(auth_user_id,created_at\);/gm)||[]).length,2);
});
test('5F2 read-only checks use strict baseline and are embedded in migration',()=>{
  for(const s of [pre,post]) {
    assert.doesNotMatch(s,/^\s*(ALTER TABLE|CREATE INDEX|UPDATE |DELETE |INSERT |DO |BEGIN;|LOCK TABLE)/mi);
    assert.match(s,/1878d40a25fa21a10055cb7fb4ac0aea/);
    assert.match(s,/public_signup_enabled FROM public\.il_prod_discord_signup_control_v2 WHERE singleton_id=1\) IS FALSE/);
    assert.match(s,/p\.id='andrew-sm' AND p\.nickname='Andrew_SM'/);
    assert.match(s,/'all_ok'/);
    assert.ok(review.includes(s.split('\n').slice(2).join('\n').trim().replace(/;$/,'').split('\n').map(l=>'    '+l).join('\n')));
  }
  assert.match(post,/r\.discord_user_id=l\.discord_user_id/);
  assert.equal((review.match(/IF \(v_check->>'all_ok'\) IS DISTINCT FROM 'true'/g)||[]).length,2);
});
