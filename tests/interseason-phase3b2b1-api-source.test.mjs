import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const api = readFileSync(new URL('../app/api/admin/interseason-drafts/route.ts', import.meta.url), 'utf8');
const gate = readFileSync(new URL('../lib/interseason-write-gate.mjs', import.meta.url), 'utf8');
test('server-only POST route gates authorization before database access', () => {
  assert.match(api, /export async function POST/);
  assert.doesNotMatch(api, /export async function GET/);
  assert.match(api, /if \(!interseasonWriteEnabled\(process\.env\)\) return fail\(404/);
  assert.match(api, /withPlayerAccountAdminDiscordGuard\(request/);
  assert.match(api, /adminPasswordCorrect\(body\.password\)/);
  assert.match(api, /request\.headers\.get\('origin'\)/);
  assert.match(api, /MAX_BODY_BYTES/);
  assert.match(api, /timingSafeEqual\(/);
});
test('save is based on canonical server-validated draft and version, not client graph', () => {
  assert.match(api, /prepareInterseasonDraftSave\(body, directory\)/);
  assert.match(api, /prepareInterseasonDraftLoaded\(data,/);
  assert.match(api, /mergePlayerDirectory\(players, dynamic\)/);
  assert.match(api, /il_interseason_save_draw_draft_v1/);
  assert.match(api, /p_expected_revision: prepared\.expectedRevision/);
  assert.match(api, /error\.code === '40001'/);
  assert.doesNotMatch(api, /\.rpc\('il_interseason_publish_draw_v1'/);
});
test('draft API respects 4 independent production write switches', () => {
  for (const name of ['NODE_ENV','VERCEL_ENV','IRON_LEAGUE_INTERSEASON_WRITE_ENABLED','IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED']) {
    assert.ok(gate.includes(name), name);
  }
});
