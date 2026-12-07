import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schema = readFileSync(resolve(root, 'sql/REVIEW-ONLY-interseason-phase3b2a-drafts.sql'), 'utf8');
const pre = readFileSync(resolve(root, 'sql/READ_ONLY-interseason-phase3b2a-preflight.sql'), 'utf8');
const post = readFileSync(resolve(root, 'sql/READ_ONLY-interseason-phase3b2a-postflight.sql'), 'utf8');
test('local-only PostgreSQL guard and no changes to season tables', () => {
  assert.match(schema, /current_database\(\)\s*<>\s*'il_interseason_phase3a_test_20261207'/);
  assert.match(schema, /inet_server_port\(\)\s+IS\s+DISTINCT\s+FROM\s+55432/);
  assert.match(schema, /inet_server_addr\(\)\s+IS\s+DISTINCT\s+FROM\s+'127\.0\.0\.1'/);
  assert.match(schema, /\bBEGIN;/);
  assert.match(schema, /\bCOMMIT;/);
  assert.doesNotMatch(schema, /\b(?:ALTER|UPDATE|DELETE|DROP|TRUNCATE)\s+(?:TABLE\s+)?(?:public\.)?(?:matches|player_profiles|il_legacy_players)\b/i);
});
test('one isolated draft table, write RPC and optimistic locking', () => {
  assert.equal((schema.match(/\bCREATE TABLE\s+public\./g) || []).length, 1);
  assert.equal((schema.match(/\bCREATE FUNCTION\s+public\./g) || []).length, 1);
  assert.match(schema, /revision\s+bigint\s+NOT\s+NULL/);
  assert.match(schema, /FOR UPDATE/);
  assert.match(schema, /p_expected_revision <> v_revision/);
  assert.match(schema, /USING ERRCODE = '40001'/);
});
test('browser access denied; server RPC is invoker only', () => {
  assert.match(schema, /ENABLE ROW LEVEL SECURITY/);
  assert.match(schema, /FORCE ROW LEVEL SECURITY/);
  assert.match(schema, /SECURITY INVOKER/);
  assert.match(schema, /REVOKE ALL ON TABLE.*FROM PUBLIC/);
  assert.match(schema, /REVOKE ALL ON FUNCTION.*FROM PUBLIC/);
  assert.match(schema, /GRANT EXECUTE ON FUNCTION.*TO service_role/);
  assert.doesNotMatch(schema, /CREATE POLICY/);
});
test('drafts never create an active event; format, BYE and identity validated', () => {
  assert.doesNotMatch(schema, /INSERT INTO\s+public\.il_interseason_tournaments/i);
  assert.match(schema, /v_format\s*=\s*48\s+AND\s+v_idx % 2 = 0/);
  assert.match(schema, /Invalid or repeated roster ID/);
  assert.match(schema, /Invalid or repeated player in pair/);
  assert.match(schema, /Locked roster must be complete/);
});
test('auxiliary scripts contain read-only selects', () => {
  for (const source of [pre, post]) {
    assert.match(source, /SELECT/);
    assert.doesNotMatch(source, /\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|GRANT|REVOKE|DROP|TRUNCATE|DO)\b/i);
  }
});
test('generated fixture has rollback and two local-only tests', () => {
  const output = execFileSync(process.execPath, [resolve(root, 'tests/interseason-phase3b2a-local-sql-fixture.mjs')], { encoding: 'utf8' });
  assert.match(output, /SET LOCAL ROLE service_role;/);
  assert.match(output, /ROLLBACK;/);
  assert.match(output, /persisted_test_drafts/);
  assert.match(output, /fixture-draft-64/);
  assert.match(output, /fixture-draft-48/);
  assert.match(output, /Stale revision rejected/);
  assert.match(output, /Cannot activate|cannot activate/i);
});
