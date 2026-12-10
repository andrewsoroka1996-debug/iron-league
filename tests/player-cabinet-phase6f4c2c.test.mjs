import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const f=read('sql/REVIEW-ONLY-player-images-phase6f4c2c-forward.sql');
const r=read('sql/REVIEW-ONLY-player-images-phase6f4c2c-reverse.sql');
const b=read('sql/REVIEW-ONLY-player-images-phase6f4c2b-forward.sql');
const base=read('sql/REVIEW-ONLY-player-images-phase6f1.sql');
const doc=read('docs/PLAYER_CABINET_PHASE6F4C2C_UK.md');
const section=(s,tag)=>s.split(`DO $${tag}$`)[1].split(`$${tag}$;`)[0];
const funcs=[...f.matchAll(/CREATE FUNCTION public\.(\w+)\(([^\n]*)\)\nRETURNS ([\w.]+) LANGUAGE (\w+) SECURITY (\w+) SET search_path = pg_catalog, pg_temp AS \$\$([\s\S]*?)\$\$;/g)].map(m=>({sig:`public.${m[1]}(${m[2].split(',').map(s=>s.trim().split(/\s+/).at(-1)).join(',')})`,body:m[6],hash:createHash('md5').update(m[6]).digest('hex'),definer:m[5]==='DEFINER'}));
const [linked,snapshot,inspect,issue,consume,resolve]=funcs.map(x=>x.body);
test('6F4C2C review-only migration blockers before lock and DDL; rollback only',()=>{
 for(const s of [f,r]){assert.match(s,/^BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION 'REVIEW ONLY:/m);assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('LOCK TABLE'));assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/^\s*COMMIT\s*;/mi);assert.match(s,/current_user <> 'postgres'/);}
});
test('6F4C2C all previous closed routines pinned and six new exact body hashes/ACLs',()=>{
 const pinned=section(b,'after_rpc').split('\n').filter(l=>l.includes("('public.")).map(l=>l.trim().replace(/,$/,''));assert.equal(pinned.length,11);assert.equal(funcs.length,6);
 for(const [s,tag,newer] of [[f,'before_rpc',false],[f,'after_rpc',true],[r,'before_rpc',true],[r,'after_rpc',false]]){const block=section(s,tag);for(const line of pinned)assert.ok(block.includes(line),line);for(const x of funcs)assert.equal(block.includes(`'${x.sig}','${x.hash}',${x.definer}`),newer,x.sig);assert.match(block,/md5\(p.prosrc\)=w.body_md5/);assert.ok(block.includes(`<> ${newer?16:10} THEN`));}
 assert.ok(f.includes('REVOKE ALL ON FUNCTION '+funcs.map(x=>x.sig).join(', ')+' FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;'));for(const s of [f,r])assert.doesNotMatch(s,/GRANT EXECUTE/i);
});
test('6F4C2C one intent journal, exact linked operation, durable closure, generation uniqueness and no direct DML grants',()=>{
 assert.deepEqual([...f.matchAll(/^CREATE TABLE public\.(\w+)/gm)].map(m=>m[1]),['il_player_image_intents']);assert.match(f,/operation_id uuid UNIQUE REFERENCES public\.il_player_image_operations\(id\) ON DELETE RESTRICT/);assert.match(f,/operation_id=id AND generation=expected_generation\+1/);assert.match(f,/CHECK \(\(closed_at IS NULL\)=\(closed_reason IS NULL\)\)/);assert.match(f,/CHECK \(generation IS NULL OR closed_at IS NULL\)/);assert.match(f,/CREATE UNIQUE INDEX il_player_image_intent_generation .*\(player_id,slot,generation\) WHERE generation IS NOT NULL/);assert.match(f,/ENABLE ROW LEVEL SECURITY/);assert.match(f,/FORCE ROW LEVEL SECURITY/);assert.match(f,/GRANT SELECT ON public\.il_player_image_intents TO service_role;/);
});
test('6F4C2C linked operation exact target/actor/action and terminal versus pending audit',()=>{
 assert.match(linked,/v_intent\.operation_id IS DISTINCT FROM p_id/);assert.match(linked,/\(v_op\.player_id,v_op\.slot,v_op\.action,v_op\.actor_kind,v_op\.actor_user_id,v_op\.actor_discord_id\)\s*IS DISTINCT FROM \(v_intent\.player_id,v_intent\.slot,v_intent\.action,v_intent\.actor_kind,v_intent\.actor_user_id,v_intent\.actor_discord_id\)/);assert.match(linked,/Pending audit drift/);assert.match(linked,/a.resolution=v_op.state AND a.resolved_at=v_op.resolved_at/);
});
test('6F4C2C snapshot checks actor then same lock before reading pointer and latest generation, pending hides revision',()=>{
 const lock="pg_advisory_xact_lock(hashtextextended('il_player_image:' || p_player || ':' || p_slot,0))";assert.ok(base.includes(lock));assert.ok(snapshot.includes(lock));assert.ok(snapshot.indexOf('il_player_image_actor_v1')<snapshot.indexOf(lock));assert.ok(snapshot.indexOf(lock)<snapshot.indexOf('SELECT image_path'));assert.match(snapshot,/current_setting\('transaction_isolation'\) <> 'read committed'/);assert.match(snapshot,/generation IS NOT NULL ORDER BY generation DESC LIMIT 1/);assert.match(snapshot,/v_current IS DISTINCT FROM \(CASE WHEN v_op.state='committed' THEN v_op.new_path ELSE v_op.old_path END\)/);assert.match(snapshot,/Operation without intent history/);assert.match(snapshot,/Untracked pending operation/);assert.match(snapshot,/'version',CASE WHEN v_pending THEN NULL ELSE v_generation::text END/);
});
test('6F4C2C issue is actor-bound, CAS checked before creation, no reservation/upload, replay does not extend expiry',()=>{
 assert.match(issue,/p_expected !~ '\^\(0\|\[1-9\]\[0-9\]\{0,18\}\)\$'/);assert.match(issue,/v_i.expected_generation::text\)\s*IS DISTINCT FROM \(p_player,p_slot,p_action,p_kind,p_user,p_discord,p_expected\)/);assert.ok(issue.indexOf('Stale or busy image slot')<issue.indexOf('INSERT INTO'));assert.match(issue,/v_now\+interval '15 minutes'/);assert.match(issue,/p_expected::bigint>=9223372036854775807/);assert.doesNotMatch(issue,/begin_audited_v2|UPDATE public\.il_player_image_intents/);
});
test('6F4C2C only unused ticket can be cancelled or expired; pending status never closes operation',()=>{
 assert.match(inspect,/INTO STRICT v_i FROM public\.il_player_image_intents WHERE id=p_id/);assert.match(inspect,/Intent actor mismatch/);assert.ok(inspect.indexOf('intent_snapshot_v4')<inspect.indexOf('FOR UPDATE'));assert.ok(inspect.indexOf('IF v_i.generation IS NOT NULL')<inspect.indexOf('UPDATE public.il_player_image_intents'));assert.match(inspect,/IF p_cancel OR v_i.expires_at<=v_now THEN/);assert.match(inspect,/IF v_i.closed_at IS NULL THEN/);assert.match(inspect,/coalesce\(v_i.closed_reason,'issued'\)/);assert.doesNotMatch(inspect,/begin_audited_v2|resolve_audited_v2|new_path/);
});
test('6F4C2C consume derives identity/slot/action from stored ticket, rejects stale/expired, never grants replay path',()=>{
 assert.match(consume,/Intent actor mismatch/);assert.ok(consume.indexOf('intent_snapshot_v4')<consume.indexOf('FOR UPDATE'));assert.match(consume,/IF \(v_status->>'state'\) IS DISTINCT FROM 'issued' THEN RETURN v_status\|\|jsonb_build_object\('created',false\)/);assert.match(consume,/v_snapshot->>'version'\) IS DISTINCT FROM v_i.expected_generation::text/);assert.match(consume,/closed_reason=CASE WHEN v_i.expires_at<=v_now THEN 'expired' ELSE 'stale' END/);assert.match(consume,/Unbound operation exists/);assert.match(consume,/begin_audited_v2\(p_id,v_i.player_id,v_i.slot,v_i.action,p_kind,p_user,p_discord\)/);assert.doesNotMatch(inspect,/'path',|'bucket',/);
});
test('6F4C2C generation advances atomically at every new reservation including noops; never on replay or resolve',()=>{
 assert.ok(consume.indexOf('begin_audited_v2')<consume.indexOf('SET generation=expected_generation+1'));assert.match(consume,/\(v_result->>'created'\)::boolean IS DISTINCT FROM true/);assert.match(consume,/SET generation=expected_generation\+1,operation_id=p_id,consumed_at=v_now WHERE id=p_id AND generation IS NULL AND closed_at IS NULL/);assert.match(consume,/IF NOT FOUND THEN RAISE EXCEPTION 'Intent consumption lost'/);assert.match(consume,/v_op.state NOT IN \('pending','committed'\)/);assert.doesNotMatch(consume,/EXCEPTION WHEN|\bCOMMIT\b/);assert.doesNotMatch(resolve,/UPDATE public\.il_player_image_intents|SET generation/);
});
test('6F4C2C resolve requires linked consumed ticket and existing audited authorization, same slot, no auto expiry',()=>{
 assert.ok(resolve.indexOf('intent_snapshot_v4')<resolve.indexOf('FOR UPDATE'));assert.ok(resolve.indexOf('intent_linked_v4')<resolve.indexOf('resolve_audited_v2'));assert.match(resolve,/Pending generation drift/);assert.match(resolve,/resolve_audited_v2\(p_id,p_resolution,p_kind,p_user,p_discord\)/);assert.doesNotMatch(resolve,/expires_at|begin_audited_v2|DELETE FROM/);
});
test('6F4C2C reverse empty-only under lock, exact drops, no Storage DML or legacy grants',()=>{
 assert.ok(r.indexOf('LOCK TABLE')<r.indexOf('DO $before_tables$'));assert.ok(r.indexOf('DO $before_tables$')<r.indexOf('DROP FUNCTION'));for(const name of ['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions','il_player_image_cleanup_attempts','il_player_image_intents'])assert.ok(section(r,'before_tables').includes(`EXISTS (SELECT 1 FROM public.${name})`));assert.deepEqual([...r.matchAll(/^DROP FUNCTION (.*?) RESTRICT;/gm)].map(m=>m[1]),funcs.map(x=>x.sig).reverse());assert.deepEqual([...r.matchAll(/^DROP TABLE (.*?) RESTRICT;/gm)].map(m=>m[1]),['public.il_player_image_intents']);for(const s of [f,r]){assert.doesNotMatch(s,/(?:INSERT INTO|UPDATE|DELETE FROM|ALTER TABLE|DROP TABLE)\s+(?:storage\.|auth\.|public\.player_emblems\b|public\.il_player_image_operations\b)/i);assert.doesNotMatch(s,/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*public\.player_emblems/i);}assert.doesNotMatch(r,/\bCASCADE\b|^\s*(?:DELETE FROM|TRUNCATE TABLE)\b/mi);
});
test('6F4C2C only exact v4 server callers, Phase 9D writer fences only and integration/ABA/lost replies explicit',()=>{
 for(const dir of ['app','lib','components'])for(const p of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p))){
  if(dir==='lib'&&['player-image-intent-v4.mjs','player-image-server.ts','player-image-maintenance.mjs'].includes(p))continue; // Exact v4 runtime modules, gates remain closed.
  assert.doesNotMatch(read(`${dir}/${p}`),/il_player_image_intent_(?:linked|snapshot|inspect|issue|consume|resolve)_v4|il_player_image_intents|player-image-intent-v4/);
 }
 for(const [p,n] of [['player-image-adapters.mjs','ADMIN_CUTOVER'],['player-image-admin-policy.mjs','ADMIN_IMAGE_API'],['player-image-recovery-server.ts','RECOVERY_CUTOVER'],['player-image-audit-server.ts','IMAGE_AUDIT']])assert.match(read('lib/'+p),new RegExp(n+'_IMPLEMENTED='+(['ADMIN_CUTOVER','ADMIN_IMAGE_API'].includes(n)?'true':'false')));
 assert.match(doc,/ABA/);assert.match(doc,/не пароль, файл, session token/);assert.match(doc,/заборонити старий auto cleanup/);assert.match(doc,/пряме внесення матчевих результатів/i);assert.match(doc,/не перевіряють реальний PostgreSQL 17/);
});
