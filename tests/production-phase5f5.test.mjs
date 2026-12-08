import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
const read=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const sql=read('sql/REVIEW-ONLY-production-phase5f4-f5-interseason-migration.sql');
const schema=read('sql/REVIEW-ONLY-production-phase5f4-interseason-schema.sql');
const post=read('sql/READ_ONLY-production-phase5f5-postflight.sql');
const funcs=[...sql.matchAll(/^CREATE FUNCTION public\.(\w+)\(([\s\S]*?)\)\s*RETURNS\s+(\w+)([\s\S]*?)AS (\$\w+\$)([\s\S]*?)\5;/gm)];
const contracts={publish_draw:'p_payload jsonb',snapshot:'p_slug text',approve_result:'p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_actor_user_id uuid, p_actor_discord_id text',revert_result:'p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text',replace_player:'p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text'};
const body=n=>funcs.find(f=>f[1]===`il_interseason_${n}_v1`)[6];
test('5F5 one blocked transaction preserves all 5F4 DDL and table checks before RPC',()=>{
  assert.match(sql,/BEGIN;\s*DO \$review_only\$ BEGIN\s*RAISE EXCEPTION/);
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/^\s*COMMIT;/mi);
  const from=schema.indexOf('CREATE TABLE public.il_interseason_tournaments');
  assert.ok(sql.includes(schema.slice(from,schema.lastIndexOf('ROLLBACK;')).trimEnd()));
  assert.equal((sql.match(/^CREATE TABLE /gm)||[]).length,6);
  assert.doesNotMatch(sql,/ADD COLUMN revision|CREATE OR REPLACE FUNCTION|^CREATE POLICY|^DROP /mi);
  assert.ok(sql.indexOf('END\n$postflight$;')<sql.indexOf('CREATE FUNCTION public.'));
  for(const m of sql.matchAll(/\b(?:INSERT INTO|UPDATE|DELETE FROM) public\.(\w+)/g)) assert.ok(m[1].startsWith('il_interseason_'),m[0]);
});
test('5F5 exact five RPC signatures, API arguments and unchanged snapshot body',()=>{
  assert.equal(funcs.length,5);
  assert.deepEqual(funcs.map(f=>f[1]),Object.keys(contracts).map(n=>`il_interseason_${n}_v1`));
  const returns=['uuid','jsonb','integer','integer','integer'];
  const routes={publish_draw:'publish',snapshot:'results',approve_result:'results',revert_result:'revert',replace_player:'replace'};
  for(const [i,[n,args]] of Object.entries(contracts).entries()){
    const f=funcs[i];assert.equal(f[2].trim().replace(/\s+/g,' '),args);assert.equal(f[3],returns[i]);
    assert.match(f[4],/SECURITY INVOKER\s+SET search_path = pg_catalog, pg_temp/);
    const route=read(`app/api/admin/interseason-${routes[n]}/route.ts`);
    const call=route.match(new RegExp(`\\.rpc\\('il_interseason_${n}_v1',\\s*\\{([\\s\\S]*?)\\}\\)`));assert.ok(call,n);
    assert.deepEqual([...call[1].matchAll(/\b(p_\w+)\s*:/g)].map(m=>m[1]),args.split(', ').map(a=>a.split(' ')[0]));
  }
  const original=read('sql/REVIEW-ONLY-interseason-phase4b2-results.sql').split('AS $snapshot$')[1].split('$snapshot$;')[0];
  assert.equal(body('snapshot'),original);assert.match(funcs[1][4],/STABLE.*SET timezone = 'UTC'/);
});
test('5F5 catalog checks reject unknown or ambiguous IDs before publication or replacement writes',()=>{
  for(const n of ['publish_draw','replace_player']){
    const b=body(n);assert.match(b,/CASE WHEN EXISTS \(SELECT 1 FROM public\.il_legacy_players/);assert.match(b,/\+ CASE WHEN EXISTS \(SELECT 1 FROM public\.player_profiles/);assert.match(b,/END\) <> 1/);
    assert.ok(b.indexOf('Unknown or ambiguous')<b.indexOf('INSERT INTO public.il_interseason_'));
  }
  assert.match(body('publish_draw'),/l.id=x.player_id/);assert.match(body('replace_player'),/l.id=v_new/);
  assert.match(body('publish_draw'),/p.initial_slot IS DISTINCT FROM seeded.expected_slot/);
  assert.match(body('publish_draw'),/NOT \(t.bracket='U' AND t.round_no=1\)/);
  // The seed order and no-late-seed checks match the canonical engine in both formats.
  for(const format of [48,64]){
    let i=0;const pairs=Array.from({length:32},(_,j)=>[`p-${++i}`,format===48&&j%2===0?null:`p-${++i}`]);
    const graph=buildInterseasonBracket({participantCount:format,firstRoundPairs:pairs});
    assert.deepEqual(graph.nodes.filter(n=>n.bracket==='U'&&n.round===1).flatMap(n=>[n.sourceA,n.sourceB]).filter(s=>s.kind==='seed').map(s=>s.playerId),graph.participantIds);
    for(const n of graph.nodes.filter(n=>!(n.bracket==='U'&&n.round===1))) assert.ok([n.sourceA,n.sourceB].every(s=>['winner','loser'].includes(s.kind)));
  }
});
test('5F5 preserves atomic mutation and golden-goal/partial-series boundaries',()=>{
  for(const n of ['approve_result','revert_result','replace_player']){
    const b=body(n);assert.ok(b.indexOf('FOR UPDATE;')<b.indexOf('public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_expected_snapshot'));
    assert.match(b,/revision\s*=\s*v_revision\s*\+\s*1/);assert.match(b,/INSERT INTO public\.il_interseason_audit_events/);
  }
  const a=body('approve_result');assert.match(a,/v_approved = v_legs AND v_diff = 0/);assert.match(a,/v_approved < v_legs AND \(jsonb_array_length\(p_plan->'newGames'\) <> 0/);
  assert.match(a,/\(v_game->>'leg_number'\)::smallint > v_legs/);assert.ok(a.indexOf('Incomplete series cannot advance')<a.indexOf('INSERT INTO public.il_interseason_games'));
  assert.match(a,/VALUES \(v_id, 'champion', v_champion\), \(v_id, 'finalist', v_finalist\)/);
  assert.match(body('revert_result'),/DELETE FROM public\.il_interseason_games[\s\S]*?status='scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL/);
  assert.match(body('replace_player'),/event_kind='game_reverted'/);assert.match(body('replace_player'),/IS DISTINCT FROM p_plan->'afterSnapshot'/);
});
test('5F5 exact ACL, body hashes and embedded read-only pre/postflight',()=>{
  for(const f of funcs){
    const sig=`public.${f[1]}(${f[2].trim().split(/,\s*/).map(a=>a.trim().split(/\s+/)[1]).join(',')})`;
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;`));
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`));
    assert.ok(post.includes(sig));assert.ok(post.includes(createHash('md5').update(f[6]).digest('hex')));
  }
  assert.equal((sql.match(/^GRANT EXECUTE ON FUNCTION/gm)||[]).length,5);
  for(const stage of ['preflight','postflight']){
    const q=read(`sql/READ_ONLY-production-phase5f5-${stage}.sql`).split('\n').slice(2).join('\n').trim().replace(/;$/,'');
    assert.ok(sql.includes(q.split('\n').map(l=>'    '+l).join('\n')));
    assert.doesNotMatch(q,/^\s*(ALTER|CREATE|DROP|UPDATE|DELETE|INSERT|GRANT|REVOKE|DO)\b/mi);
    assert.match(q,/has_column_privilege\('service_role','public\.il_legacy_players','id','SELECT'\)/);
  }
  assert.match(post,/aclexplode\(p.proacl\)/);assert.match(post,/p.proargnames=e.args/);assert.match(post,/left\(p.proname,15\)='il_interseason_'\)=5/);
});
