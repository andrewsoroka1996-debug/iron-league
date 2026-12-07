import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interseasonResultsEnabled, parseInterseasonResultRequest } from '../lib/interseason-result-contract.mjs';
const src = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const enabled = {NODE_ENV:'production', VERCEL_ENV:'production', IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true', IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true', IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true'};
const request = () => ({slug:'winter-cup', expectedRevision:0, password:'secret', command:{kind:'approve-game',tieKey:'U1-2',legNumber:2,playerA:'p2',playerB:'p1',goalsA:0,goalsB:99}});
test('result writes need all five production switches, independent opt-in',()=>{
  assert.equal(interseasonResultsEnabled(enabled),true);
  for(const key of Object.keys(enabled)) {
    const absent={...enabled};delete absent[key];assert.equal(interseasonResultsEnabled(absent),false);
    assert.equal(interseasonResultsEnabled({...enabled,[key]:'TRUE'}),false);
  }
  assert.equal(interseasonResultsEnabled({...enabled,VERCEL_ENV:'preview'}),false);
  assert.equal(interseasonResultsEnabled({...enabled,NODE_ENV:'development'}),false);
});
test('request strips forged mutation, graph, actor and password fields',()=>{
  const r=request();r.plan={};r.actorUserId='fake';r.command.champion='fake';r.command.newGames=[];
  const {password,...clean}=request();assert.deepEqual(parseInterseasonResultRequest(r),clean);
});
test('strict revision and slug, scores, leg and participants',()=>{
  for(const patch of [{expectedRevision:-1},{expectedRevision:1.5},{expectedRevision:'0'},{expectedRevision:2147483647},{slug:'../bad'},{slug:'ab'},{slug:'WINTER'}]) assert.throws(()=>parseInterseasonResultRequest({...request(),...patch}));
  for(const patch of [{goalsA:-1},{goalsB:100},{goalsA:'2'},{goalsB:1.5},{legNumber:3},{legNumber:'2'},{playerA:' p2'},{playerB:'p2'},{playerA:''},{tieKey:'U0-1'},{kind:'resolve-tie'}]) {const r=request();assert.throws(()=>parseInterseasonResultRequest({...r,command:{...r.command,...patch}}));}
  assert.throws(()=>parseInterseasonResultRequest(null));
});
test('new API verifies gate, Discord and password before snapshot; only server plan and identity used',()=>{
  const route=src('app/api/admin/interseason-results/route.ts');
  assert.match(route,/export async function POST[\s\S]*?if \(!interseasonResultsEnabled\(process.env\)\)[\s\S]*?withPlayerAccountAdminDiscordGuard/);
  assert.ok(route.indexOf('passwordMatches((body') < route.indexOf("rpc('il_interseason_snapshot_v1'"));
  assert.match(route,/planOfficialInterseasonResult\(data as InterseasonResultSnapshot, input.command\)/);
  assert.match(route,/p_expected_snapshot: data, p_plan: plan/);
  assert.match(route,/p_actor_user_id: actor.userId, p_actor_discord_id: actor.discordId/);
  assert.match(route,/data.tournament\?\.revision !== input.expectedRevision/);
  assert.match(route,/result.error.code === '40001'/);
  assert.match(route,/bytes > MAX_BYTES/);
  assert.doesNotMatch(route,/\.insert\(|\.update\(|\.delete\(|export async function GET/);
});
test('shared Discord guard uses verified Auth identity and retains existing callback contract',()=>{
  const guard=src('lib/player-account-admin-access-server.ts');
  assert.match(guard,/client.auth.getUser\(\)/);
  assert.match(guard,/adminDiscordIdentityAllowed\(discordId, allowedIds\)/);
  assert.match(guard,/continueWithPasswordCheck\(\{ userId: data.user.id, discordId \}\)/);
  assert.match(guard,/applyAuthCookies\(result\)/);
  assert.match(src('lib/player-session-server.ts'),/bridge\.apply/);
});
test('review SQL is blocked unconditionally and confines changes to interseason schema',()=>{
  const sql=src('sql/REVIEW-ONLY-interseason-phase4b2-results.sql');
  assert.match(sql,/BEGIN;\s*DO \$review_guard\$\s*BEGIN\s*RAISE EXCEPTION/);
  assert.match(sql,/COMMIT;\s*$/);
  for(const m of sql.matchAll(/(?:ALTER TABLE|UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g)) assert.match(m[1],/^il_interseason_/);
  assert.doesNotMatch(sql,/CREATE TABLE|DROP TABLE|SECURITY DEFINER|DISABLE ROW LEVEL SECURITY|ON CONFLICT DO NOTHING\s*;/i);
});
test('snapshot projects ordered rows with stable read-only function and private audit excluded',()=>{
  const sql=src('sql/REVIEW-ONLY-interseason-phase4b2-results.sql');
  const body=sql.split('AS $snapshot$')[1].split('$snapshot$;')[0];
  assert.match(sql,/LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog/);
  assert.match(body,/ORDER BY g.tie_key, g.leg_number/);
  assert.match(body,/ORDER BY b.tie_key/);
  assert.match(body,/ORDER BY p.initial_slot, p.player_id/);
  assert.match(body,/'revision', t.revision/);
  assert.doesNotMatch(body,/\b(?:INSERT|UPDATE|DELETE|audit_events|actor_user_id)\b/i);
});
test('atomic RPC checks lock, revision, exact snapshot before any game write',()=>{
  const sql=src('sql/REVIEW-ONLY-interseason-phase4b2-results.sql');
  const body=sql.split('AS $approve$')[1].split('$approve$;')[0];
  const lock=body.indexOf('FOR UPDATE;'), compare=body.indexOf('IS DISTINCT FROM p_expected_snapshot'), write=body.indexOf('UPDATE public.il_interseason_games');
  assert.ok(lock>0 && compare>lock && write>compare);
  assert.match(body,/v_revision IS DISTINCT FROM p_expected_revision/);
  assert.match(body,/g.status = 'scheduled'/);
  assert.match(body,/v_count <> 1/);
  assert.match(body,/revision = v_revision \+ 1/);
  assert.match(body,/INSERT INTO public.il_interseason_audit_events/);
  assert.match(body,/p_plan->'tieUpdate' IS DISTINCT FROM 'null'::jsonb/);
  assert.match(body,/status = 'completed'/);
  assert.doesNotMatch(body,/\bON CONFLICT\b[^\n]*\bDO NOTHING\s*;/);
  assert.doesNotMatch(body,/EXCEPTION\s+WHEN/);
});
test('both RPCs revoked from browser roles; service role only and preflight read-only',()=>{
  const sql=src('sql/REVIEW-ONLY-interseason-phase4b2-results.sql');
  for(const name of ['snapshot','approve_result']) {
    assert.match(sql,new RegExp(`REVOKE ALL ON FUNCTION public.il_interseason_${name}_v1\\([^)]*\\) FROM PUBLIC, anon, authenticated;`));
    assert.match(sql,new RegExp(`GRANT EXECUTE ON FUNCTION public.il_interseason_${name}_v1\\([^)]*\\) TO service_role;`));
  }
  const pre=src('sql/READ_ONLY-interseason-phase4b2-preflight.sql').replace(/^--.*$/gm,'');
  assert.doesNotMatch(pre,/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|GRANT|REVOKE)\b/i);
  assert.equal((pre.match(/\bSELECT\b/g)||[]).length,2);
});
