import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sql=readFileSync(resolve(root,'sql/REVIEW-ONLY-interseason-phase3b-publish-rpc.sql'),'utf8');
const pre=readFileSync(resolve(root,'sql/READ_ONLY-interseason-phase3b-preflight.sql'),'utf8');
const post=readFileSync(resolve(root,'sql/READ_ONLY-interseason-phase3b-postflight.sql'),'utf8');
const route=readFileSync(resolve(root,'app/api/admin/interseason-publish/route.ts'),'utf8');
const noComments=v=>v.replace(/--[^\n]*/g,'');
test('RPC creation guarded and atomic with security invoker',()=>{
  assert.match(sql,/BEGIN;/);assert.match(sql,/COMMIT;/);
  assert.match(sql,/to_regprocedure/);assert.match(sql,/SECURITY INVOKER/);
  assert.match(sql,/current_database\(\) <> 'il_interseason_phase3a_test_20261207'/);
  assert.match(sql,/inet_server_port\(\) IS DISTINCT FROM 55432/);
  assert.doesNotMatch(noComments(sql),/SECURITY DEFINER/i);
  assert.match(sql,/SET search_path = pg_catalog/);
});
test('execute permissions are revoked from browser roles and PUBLIC',()=>{
  assert.match(sql,/REVOKE ALL ON FUNCTION .* FROM PUBLIC/);
  assert.match(sql,/FROM anon/);assert.match(sql,/FROM authenticated/);
  assert.match(sql,/TO service_role/);
});
test('function inserts atomic tourney, roster, 127 ties, U1 games and audit',()=>{
  for (const table of ['tournaments','participants','ties','games','audit_events']) {
    assert.match(sql,new RegExp(`INSERT INTO public\\.il_interseason_${table}`));
  }
  assert.match(sql,/jsonb_array_length\(p_payload->'ties'\) <> 127/);
  assert.match(sql,/generate_series\(1,2\)/);
  assert.match(sql,/v_count - 32/);
  assert.match(sql,/status, schema_version/);
});
test('SQL changes no original Iron League or auth tables',()=>{
  const body=noComments(sql);
  assert.doesNotMatch(body,/\b(?:ALTER|DROP|TRUNCATE|CREATE)\s+TABLE\b/i);
  assert.doesNotMatch(body,/\b(?:UPDATE|INSERT INTO|DELETE FROM)\s+(?:public\.)?(?:matches|player_profiles|il_legacy_players|auth\.|storage\.)/i);
});
test('read-only pre/post checks and API fail-closed feature gate',()=>{
  assert.match(pre,/^--[\s\S]+?SELECT\b/);assert.match(post,/SELECT\b/);
  assert.doesNotMatch(noComments(pre+post),/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i);
  assert.match(route,/interseasonWriteEnabled\(process\.env\)/);
  assert.match(route,/withPlayerAccountAdminDiscordGuard/);
  assert.match(route,/adminPasswordMatches\(candidate, 512\)/);
  assert.match(route,/lib\/admin-password-server/);
  assert.match(route,/request\.headers\.get\('origin'\)/);
});
