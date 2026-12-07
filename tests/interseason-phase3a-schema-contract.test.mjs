import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schema = readFileSync(resolve(root, 'sql/REVIEW-ONLY-interseason-phase3a-schema.sql'), 'utf8');
const preflight = readFileSync(resolve(root, 'sql/READ_ONLY-interseason-phase3a-preflight.sql'), 'utf8');
const postflight = readFileSync(resolve(root, 'sql/READ_ONLY-interseason-phase3a-postflight.sql'), 'utf8');
const sqlOnly = (v) => v.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const tables = [
  'il_interseason_tournaments', 'il_interseason_participants', 'il_interseason_ties',
  'il_interseason_games', 'il_interseason_awards', 'il_interseason_audit_events',
];

test('single explicit transaction and fail-closed preflight', () => {
  assert.match(schema, /\bBEGIN;/);
  assert.match(schema, /\bCOMMIT;/);
  assert.match(schema, /to_regclass\(/);
  assert.match(schema, /RAISE EXCEPTION/);
  assert.doesNotMatch(sqlOnly(schema), /CREATE TABLE IF NOT EXISTS/i);
});

test('creates exactly six isolated new tables', () => {
  const all = [...sqlOnly(schema).matchAll(/CREATE TABLE public\.([a-z_]+)\s*\(/g)].map((m) => m[1]);
  assert.deepEqual(all, tables);
});

test('all new tables enable and force RLS', () => {
  for (const name of tables) {
    assert.match(schema, new RegExp(`ALTER TABLE public\\.${name} ENABLE ROW LEVEL SECURITY;`));
    assert.match(schema, new RegExp(`ALTER TABLE public\\.${name} FORCE ROW LEVEL SECURITY;`));
  }
  assert.doesNotMatch(sqlOnly(schema), /CREATE POLICY\b/i);
});

test('browser roles are not granted table access', () => {
  assert.match(schema, /REVOKE ALL PRIVILEGES ON TABLE/);
  assert.match(schema, /'anon','authenticated'/);
  assert.match(schema, /'service_role'/);
  assert.doesNotMatch(sqlOnly(schema), /GRANT\s+[^;]*\bTO\s+(?:anon|authenticated)\b/i);
});

test('legacy and existing application tables never modified', () => {
  const body = sqlOnly(schema);
  assert.doesNotMatch(body, /\b(?:DROP|TRUNCATE)\b/i);
  assert.doesNotMatch(body, /\b(?:INSERT|UPDATE|DELETE)\s+(?:INTO\s+|FROM\s+)?public\.(?:matches|player_profiles|il_legacy_players|player_discord_links)\b/i);
  assert.doesNotMatch(body, /\bALTER\s+TABLE\s+(?:public\.)?(?:matches|player_profiles|il_legacy_players|player_discord_links)\b/i);
});

test('two active formats and separate historical kind', () => {
  assert.match(schema, /kind\s*=\s*'double_elimination' AND participant_count IS NOT NULL AND participant_count IN \(48, 64\)/);
  assert.match(schema, /kind\s*=\s*'historical'/);
});

test('only gold and finalist awards can be stored', () => {
  assert.match(schema, /award IN \('champion','finalist'\)/);
  assert.doesNotMatch(sqlOnly(schema), /'third_place'|'bronze'/i);
});

test('bracket data preserve BYE sources and cross-tie routing', () => {
  assert.match(schema, /'seed','winner','loser','empty'/);
  assert.match(schema, /source_a_tie_key/);
  assert.match(schema, /source_b_tie_key/);
  assert.match(schema, /DEFERRABLE INITIALLY DEFERRED/);
});

test('champion and finalist cannot refer to outside players or the same person', () => {
  assert.match(schema, /il_interseason_tournaments_champion_member_fk/);
  assert.match(schema, /il_interseason_tournaments_finalist_member_fk/);
  assert.match(schema, /UNIQUE \(tournament_id, player_id\)/);
});

test('individual approved legs and scores remain separate', () => {
  assert.match(schema, /leg_number smallint NOT NULL CHECK \(leg_number IN \(1,2\)\)/);
  assert.match(schema, /goals_a BETWEEN 0 AND 99/);
  assert.match(schema, /goals_b BETWEEN 0 AND 99/);
  assert.match(schema, /'scheduled','approved'/);
});

test('all auxiliary SQL scripts are select-only', () => {
  for (const v of [preflight, postflight]) {
    const body = sqlOnly(v).trim();
    assert.match(body, /^SELECT\b/i);
    assert.doesNotMatch(body, /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|EXECUTE)\b/i);
  }
});

test('no auth/storage mutations or access-policy changes', () => {
  const body = sqlOnly(schema);
  assert.doesNotMatch(body, /\b(?:ALTER|CREATE|DROP)\s+(?:TABLE|FUNCTION|TRIGGER|POLICY)\s+(?:auth|storage)\./i);
  assert.doesNotMatch(body, /CREATE\s+TRIGGER|CREATE\s+FUNCTION|SECURITY\s+DEFINER/i);
});
