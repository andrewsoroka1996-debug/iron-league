import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const f=read('sql/REVIEW-ONLY-player-images-phase6f4c2a-forward.sql');
const r=read('sql/REVIEW-ONLY-player-images-phase6f4c2a-reverse.sql');
const base=read('sql/REVIEW-ONLY-player-images-phase6f1.sql');
const doc=read('docs/PLAYER_CABINET_PHASE6F4C2A_UK.md');
const funcs=sql=>[...sql.matchAll(/CREATE FUNCTION public\.(\w+)\(([^\n]*)\)\nRETURNS (\w+) LANGUAGE (\w+) SECURITY (\w+) SET search_path = pg_catalog, pg_temp AS \$\$([\s\S]*?)\$\$;/g)].map(m=>({name:m[1],sig:`public.${m[1]}(${m[2].split(',').filter(Boolean).map(s=>s.trim().split(/\s+/).at(-1)).join(',')})`,args:m[2].split(',').filter(Boolean).map(s=>s.trim().split(/\s+/)[0]),body:m[6],hash:createHash('md5').update(m[6]).digest('hex')}));
const old=funcs(base),fresh=funcs(f);const [begin,resolve]=fresh.map(x=>x.body);
const section=(sql,tag)=>sql.split(`DO $${tag}$`)[1].split(`$${tag}$;`)[0];
const oldExternal=old.filter(x=>!x.name.includes('_actor_')).map(x=>x.sig);
const closed='FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;';
test('6F4C2A forward and reverse unconditionally blocked before lock/DDL and end rollback',()=>{
 for(const s of [f,r]){assert.match(s,/^BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION 'REVIEW ONLY:/m);assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('LOCK TABLE'));assert.match(s,/ROLLBACK;\s*$/);assert.doesNotMatch(s,/^\s*COMMIT\s*;/mi);assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);assert.match(s,/current_user <> 'postgres'/);}
});
test('6F4C2A actual routine hashes and exact signatures pinned on both sides of forward and reverse',()=>{
 assert.equal(old.length,5);assert.equal(fresh.length,2);
 for(const [s,tag,items,enabled] of [[f,'before_rpc',old,true],[f,'after_rpc',[...old,...fresh],false],[r,'before_rpc',[...old,...fresh],false],[r,'after_rpc',old,true]]){
  const b=section(s,tag);for(const x of items){const line=b.split('\n').find(l=>l.includes(`'${x.sig}','${x.hash}'`));assert.ok(line,x.sig);assert.ok(line.includes(`,${enabled&&oldExternal.includes(x.sig)},ARRAY[${x.args.map(a=>`'${a}'`).join(',')}]::text[]`),line);}
  const helper=read('sql/REVIEW-ONLY-production-phase5f2-f3-account-migration.sql').split('CREATE FUNCTION public.il_verified_request_discord_v53')[1].split('AS $$')[1].split('$$;')[0];assert.ok(b.includes(`'public.il_verified_request_discord_v53(uuid,text)','${createHash('md5').update(helper).digest('hex')}'`));assert.match(b,/md5\(p.prosrc\)=w.body_md5/);assert.match(b,/p.proargnames/);assert.match(b,/p.pronargdefaults=0/);assert.match(b,/unexpected image routine inventory/);assert.match(b,/aclexplode/);
 }
});
test('6F4C2A one restricted resolver table, no historical actor rewrite or storage DML',()=>{
 assert.deepEqual([...f.matchAll(/^CREATE TABLE public\.(\w+)/gm)].map(m=>m[1]),['il_player_image_resolutions']);assert.match(f,/operation_id uuid PRIMARY KEY REFERENCES public\.il_player_image_operations\(id\) ON DELETE RESTRICT/);assert.match(f,/resolver_kind text NOT NULL/);assert.match(f,/resolver_user_id uuid NOT NULL/);assert.match(f,/resolver_discord_id text NOT NULL/);assert.match(f,/source IN \('begin_noop','resolve'\)/);assert.match(f,/ENABLE ROW LEVEL SECURITY/);assert.match(f,/FORCE ROW LEVEL SECURITY/);assert.ok(f.includes('REVOKE ALL ON public.il_player_image_resolutions '+closed));assert.match(f,/GRANT SELECT ON public\.il_player_image_resolutions TO service_role;/);
 for(const s of [f,r])assert.doesNotMatch(s,/(?:INSERT INTO|UPDATE|DELETE FROM|ALTER TABLE|DROP TABLE)\s+(?:storage\.|auth\.|public\.player_emblems\b|public\.il_player_image_operations\b)/i);
});
test('6F4C2A committed delete noop is audited once, terminal replay and pending fail closed on audit drift',()=>{
 assert.match(begin,/v_result:=public\.il_player_image_begin_v1\(p_id,p_player,p_slot,p_action,p_kind,p_user,p_discord\)/);assert.match(begin,/FOR UPDATE/);assert.ok(begin.indexOf('il_player_image_begin_v1(')<begin.indexOf('INSERT INTO'));assert.match(begin,/\(v_result->>'created'\)::boolean IS TRUE/);assert.match(begin,/\(v_result->>'noop'\)::boolean IS DISTINCT FROM true/);assert.match(begin,/v_op.action<>'delete' OR v_op.state<>'committed'/);assert.match(begin,/VALUES\(v_op.id,p_kind,p_user,p_discord,v_op.state,'begin_noop',v_op.resolved_at\)/);assert.match(begin,/Terminal audit missing or inconsistent/);assert.match(begin,/Pending operation has terminal audit/);assert.equal((begin.match(/INSERT INTO/g)||[]).length,1);assert.doesNotMatch(begin,/ON CONFLICT|UPDATE public\./);
});
test('6F4C2A resolve uses identical transaction slot lock and inserts actual resolver only for first transition',()=>{
 const lock="pg_advisory_xact_lock(hashtextextended('il_player_image:' || v_op.player_id || ':' || v_op.slot,0))";assert.ok(base.includes(lock));assert.ok(resolve.includes(lock));assert.ok(resolve.indexOf('il_player_image_actor_v1(')<resolve.indexOf(lock));assert.ok(resolve.indexOf(lock)<resolve.indexOf('FOR UPDATE'));assert.ok(resolve.indexOf('v_before:=v_op.state')<resolve.indexOf('il_player_image_resolve_v1('));assert.ok(resolve.indexOf('il_player_image_resolve_v1(')<resolve.indexOf('INSERT INTO'));assert.match(resolve,/IF v_before='pending' THEN\s*INSERT INTO/);assert.match(resolve,/VALUES\(v_op.id,p_kind,p_user,p_discord,v_op.state,'resolve',v_op.resolved_at\)/);assert.match(resolve,/ELSIF NOT EXISTS/);assert.match(resolve,/Terminal audit missing or inconsistent/);assert.doesNotMatch(resolve,/ON CONFLICT|UPDATE public\.|EXCEPTION WHEN/);
});
test('6F4C2A intermediate cutover freezes v1 and v2, reverse restores only old RPC grants not legacy DML',()=>{
 assert.ok(f.includes('REVOKE ALL ON FUNCTION '+oldExternal.join(', ' )+' '+closed));assert.ok(f.includes('REVOKE ALL ON FUNCTION '+fresh.map(x=>x.sig).join(', ')+' '+closed));assert.doesNotMatch(f,/GRANT EXECUTE/i);assert.deepEqual([...r.matchAll(/^GRANT EXECUTE ON FUNCTION (.*?) TO service_role;/gm)].map(m=>m[1]),[oldExternal.join(', ')]);for(const s of [f,r]){assert.match(s,/has_any_column_privilege\('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES'\)/);assert.doesNotMatch(s,/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*public\.player_emblems/i);}
});
test('6F4C2A reverse is empty-only under lock, exact shape and restricted drop without data deletion',()=>{
 const lock=r.indexOf('LOCK TABLE');const pre=r.indexOf('DO $before_tables$');const drop=r.indexOf('DROP FUNCTION');assert.ok(lock<pre&&pre<drop);assert.match(r,/public\.il_player_image_resolutions IN ACCESS EXCLUSIVE MODE/);for(const name of ['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions'])assert.ok(section(r,'before_tables').includes(`EXISTS (SELECT 1 FROM public.${name})`));assert.match(section(r,'before_tables'),/EXISTS \(SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images'\)/);assert.match(section(r,'before_shape'),/confdeltype='r'/);assert.deepEqual([...r.matchAll(/^DROP FUNCTION (.*?) RESTRICT;/gm)].map(m=>m[1]),fresh.map(x=>x.sig).reverse());assert.deepEqual([...r.matchAll(/^DROP TABLE (.*?) RESTRICT;/gm)].map(m=>m[1]),['public.il_player_image_resolutions']);assert.doesNotMatch(r,/\bCASCADE\b|^\s*(?:DELETE FROM|TRUNCATE TABLE)\b/mi);
});
test('6F4C2A no direct v2 caller; Phase 9D writer fences only; unresolved cleanup and intent explicitly block activation',()=>{
 for(const dir of ['app','lib'])for(const file of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p)))assert.doesNotMatch(read(`${dir}/${file}`),/il_player_image_(?:begin_audited_v2|resolve_audited_v2)/);
 for(const dir of ['app','lib'])for(const file of readdirSync(new URL(`../${dir}/`,import.meta.url),{recursive:true}).filter(p=>/\.(ts|tsx|mjs)$/.test(p)&&!(dir==='lib'&&p==='player-image-maintenance.mjs')))assert.doesNotMatch(read(`${dir}/${file}`),/il_player_image_resolutions/);
 assert.match(read('lib/player-image-maintenance.mjs'),/il_player_image_resolutions/);
 for(const [p,n] of [['player-image-adapters.mjs','ADMIN_CUTOVER'],['player-image-admin-policy.mjs','ADMIN_IMAGE_API'],['player-image-recovery-server.ts','RECOVERY_CUTOVER'],['player-image-audit-server.ts','IMAGE_AUDIT']])assert.match(read('lib/'+p),new RegExp(n+'_IMPLEMENTED='+(['ADMIN_CUTOVER','ADMIN_IMAGE_API'].includes(n)?'true':'false')));
 assert.match(doc,/C2B: audited cleanup/);assert.match(doc,/C2C: durable request intent та CAS/);assert.match(doc,/ABA/);assert.match(doc,/Не стверджуємо перевірку синтаксису\/транзакцій PostgreSQL/);
});
