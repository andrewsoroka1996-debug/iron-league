import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const f=read('sql/REVIEW-ONLY-player-images-phase6f4c2b-forward.sql');
const r=read('sql/REVIEW-ONLY-player-images-phase6f4c2b-reverse.sql');
const a=read('sql/REVIEW-ONLY-player-images-phase6f4c2a-forward.sql');
const base=read('sql/REVIEW-ONLY-player-images-phase6f1.sql');
const doc=read('docs/PLAYER_CABINET_PHASE6F4C2B_UK.md');
const section=(s,tag)=>s.split(`DO $${tag}$`)[1].split(`$${tag}$;`)[0];
const funcs=[...f.matchAll(/CREATE FUNCTION public\.(\w+)\(([^\n]*)\)\nRETURNS ([\w.]+) LANGUAGE (\w+) SECURITY (\w+) SET search_path = pg_catalog, pg_temp AS \$\$([\s\S]*?)\$\$;/g)].map(m=>({sig:`public.${m[1]}(${m[2].split(',').map(s=>s.trim().split(/\s+/).at(-1)).join(',')})`,body:m[6],hash:createHash('md5').update(m[6]).digest('hex'),args:m[2].split(',').map(s=>s.trim().split(/\s+/)[0])}));
const [target,claim,finish]=funcs.map(x=>x.body);
test('6F4C2B unconditional forward/reverse blockers before lock and DDL; rollback only',()=>{
 for(const s of [f,r]){assert.match(s,/^BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION 'REVIEW ONLY:/m);assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('LOCK TABLE'));assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/^\s*COMMIT\s*;/mi);assert.match(s,/current_user <> 'postgres'/);}
});
test('6F4C2B exact C2A closed routine checkpoint and v3 body hashes in both directions',()=>{
 const pinned=section(a,'after_rpc').split('\n').filter(l=>l.includes("('public." )).map(l=>l.trim().replace(/,$/,''));assert.equal(pinned.length,8);assert.equal(funcs.length,3);
 for(const [s,tag,newer] of [[f,'before_rpc',false],[f,'after_rpc',true],[r,'before_rpc',true],[r,'after_rpc',false]]){const b=section(s,tag);for(const line of pinned)assert.ok(b.includes(line),line);for(const x of funcs)assert.equal(b.includes(`'${x.sig}','${x.hash}'`),newer,x.sig);assert.match(b,/md5\(p.prosrc\)=w.body_md5/);assert.match(b,/has_function_privilege\('service_role',p.oid,'EXECUTE'\)=w.service_execute/);assert.ok(b.includes(`<> ${newer?10:7} THEN`));}
 assert.ok(f.includes('REVOKE ALL ON FUNCTION '+funcs.map(x=>x.sig).join(', ')+' FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;'));for(const s of [f,r])assert.doesNotMatch(s,/GRANT EXECUTE/i);
});
test('6F4C2B one journal with durable actor, foreign keys, one unreleased attempt and no direct writes',()=>{
 assert.deepEqual([...f.matchAll(/^CREATE TABLE public\.(\w+)/gm)].map(m=>m[1]),['il_player_image_cleanup_attempts']);assert.match(f,/operation_id uuid NOT NULL REFERENCES public\.il_player_image_operations\(id\) ON DELETE RESTRICT/);assert.match(f,/FOREIGN KEY \(bucket,image_path\) REFERENCES public\.il_player_image_cleanup\(bucket,image_path\) ON DELETE RESTRICT/);assert.match(f,/CREATE UNIQUE INDEX il_player_image_cleanup_one_unreleased .*\(bucket,image_path\) WHERE state<>'present_after_drain'/);assert.match(f,/started_user_id uuid NOT NULL/);assert.match(f,/resolved_user_id uuid/);assert.match(f,/uncertain_at timestamptz/);assert.match(f,/ENABLE ROW LEVEL SECURITY/);assert.match(f,/FORCE ROW LEVEL SECURITY/);assert.match(f,/GRANT SELECT ON public\.il_player_image_cleanup_attempts TO service_role;/);
});
test('6F4C2B exact target derives from terminal operation, audited resolution and queue under shared slot lock',()=>{
 const lock="pg_advisory_xact_lock(hashtextextended('il_player_image:' || v_op.player_id || ':' || v_op.slot,0))";assert.ok(base.includes(lock));assert.ok(target.includes(lock));assert.ok(target.indexOf('il_player_image_actor_v1')<target.indexOf(lock));assert.ok(target.indexOf(lock)<target.indexOf('FOR UPDATE'));assert.match(target,/INTO STRICT v_queue FROM public\.il_player_image_cleanup WHERE operation_id=p_operation FOR UPDATE/);assert.match(target,/v_op.state='committed' AND v_queue.image_path=v_op.old_path/);assert.match(target,/v_op.state='aborted' AND v_queue.image_path=v_op.new_path/);assert.match(target,/a.resolution=v_op.state AND a.resolved_at=v_op.resolved_at/);assert.match(target,/public\.player_emblems e/);assert.match(target,/public\.il_player_profile_images i/);assert.match(target,/p.state='pending' AND v_queue.image_path IN \(p.old_path,p.new_path\)/);assert.match(target,/length\(v_queue.image_path\)>512/);
});
test('6F4C2B only newly created claim grants remove path, replay and conflict cannot grant a second remove',()=>{
 assert.match(claim,/p_attestation IS DISTINCT FROM 'writers-drained-and-storage-settled'/);assert.ok(claim.indexOf('cleanup_target_v3')<claim.indexOf('FOR UPDATE'));assert.match(claim,/v_attempt.started_user_id,v_attempt.started_discord_id/);assert.match(claim,/Cleanup attempt ID conflict/);const replay=claim.split('IF FOUND THEN')[1].split('END IF;\n  IF v_queue')[0];assert.match(replay,/'created',false/);assert.doesNotMatch(replay,/'path',|'bucket',/);assert.match(claim,/v_queue.cleaned_at IS NOT NULL OR EXISTS/);assert.match(claim,/a.state<>'present_after_drain'/);assert.ok(claim.indexOf('INSERT INTO')<claim.indexOf("'created',true"));assert.match(claim,/'path',v_queue.image_path/);
});
test('6F4C2B uncertainty never acknowledges queue; normal success requires original actor and started',()=>{
 assert.match(finish,/p_outcome IN \('uncertain','api_removed'\) AND \(v_attempt.started_user_id,v_attempt.started_discord_id\) IS DISTINCT FROM \(p_user,p_discord\)/);const u=finish.split("IF p_outcome='uncertain' THEN")[1].split("IF p_outcome='api_removed'")[0];assert.match(u,/state='uncertain',uncertain_at=clock_timestamp\(\)/);assert.match(u,/RETURN jsonb_build_object/);assert.doesNotMatch(u,/cleaned_at|storage\.objects/);assert.match(finish,/p_outcome='api_removed' AND v_attempt.state<>'started'/);
});
test('6F4C2B reconciliation explicitly separates present and absent; queue ack atomic with resolver',()=>{
 assert.match(finish,/p_attestation IS DISTINCT FROM 'writers-drained-and-storage-settled'/);assert.match(finish,/IF p_outcome='reconciled_present' THEN\s*IF NOT EXISTS \(SELECT 1 FROM storage.objects/);assert.match(finish,/v_state:='present_after_drain'/);assert.match(finish,/IF EXISTS \(SELECT 1 FROM storage.objects/);assert.match(finish,/IF v_state='acknowledged' THEN\s*UPDATE public.il_player_image_cleanup SET cleaned_at=v_now/);assert.match(finish,/AND cleaned_at IS NULL/);assert.match(finish,/resolved_at=v_now,\s*resolved_user_id=p_user,resolved_discord_id=p_discord/);assert.doesNotMatch(finish,/EXCEPTION WHEN|\bCOMMIT\b/);assert.ok(finish.indexOf('cleaned_at=v_now')<finish.indexOf('resolved_at=v_now'));
});
test('6F4C2B terminal replay does not overwrite attribution or claim the requested outcome succeeded',()=>{
 const terminal=finish.split("IF v_attempt.state IN ('acknowledged','present_after_drain') THEN")[1].split('END IF;')[0];assert.match(terminal,/'changed',false/);assert.match(terminal,/'outcome',v_attempt.outcome/);assert.doesNotMatch(terminal,/UPDATE|INSERT/);assert.match(finish,/Cleanup attempt target drift/);assert.match(f,/outcome IS DISTINCT FROM 'api_removed' OR \(uncertain_at IS NULL AND resolved_user_id=started_user_id AND resolved_discord_id=started_discord_id\)/);
});
test('6F4C2B empty-only restricted reverse, no Storage DML or legacy grants',()=>{
 for(const s of [f,r]){assert.doesNotMatch(s,/(?:INSERT INTO|UPDATE|DELETE FROM|ALTER TABLE|DROP TABLE)\s+(?:storage\.|auth\.|public\.player_emblems\b|public\.il_player_image_operations\b)/i);assert.doesNotMatch(s,/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*public\.player_emblems/i);}
 assert.ok(r.indexOf('LOCK TABLE')<r.indexOf('DO $before_tables$'));assert.ok(r.indexOf('DO $before_tables$')<r.indexOf('DROP FUNCTION'));for(const name of ['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions','il_player_image_cleanup_attempts'])assert.ok(section(r,'before_tables').includes(`EXISTS (SELECT 1 FROM public.${name})`));assert.deepEqual([...r.matchAll(/^DROP FUNCTION (.*?) RESTRICT;/gm)].map(m=>m[1]),funcs.map(x=>x.sig).reverse());assert.deepEqual([...r.matchAll(/^DROP TABLE (.*?) RESTRICT;/gm)].map(m=>m[1]),['public.il_player_image_cleanup_attempts']);assert.doesNotMatch(r,/\bCASCADE\b|^\s*(?:DELETE FROM|TRUNCATE TABLE)\b/mi);
});
test('6F4C2B only new maintenance adapter wiring; external drain, physical evidence, versioning and old cleanup remain blockers',()=>{
 for(const dir of ['app','lib'])for(const p of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p)&&!(dir==='lib'&&p==='player-image-maintenance.mjs')))assert.doesNotMatch(read(`${dir}/${p}`),/il_player_image_cleanup_(?:target_v3|claim_v3|finish_v3|attempts)/);
 for(const [p,n] of [['player-image-adapters.mjs','ADMIN_CUTOVER'],['player-image-admin-policy.mjs','ADMIN_IMAGE_API'],['player-image-recovery-server.ts','RECOVERY_CUTOVER'],['player-image-audit-server.ts','IMAGE_AUDIT']])assert.match(read('lib/'+p),new RegExp(n+'_IMPLEMENTED='+(['ADMIN_CUTOVER','ADMIN_IMAGE_API'].includes(n)?'true':'false')));
 assert.match(doc,/Відсутність metadata сама по собі не є доказом/);assert.match(doc,/Bucket versioning/);assert.match(doc,/відключити старий автоматичний cleanup/);assert.match(doc,/не DB integration/);assert.match(doc,/пряме внесення матчевих результатів/);
});
