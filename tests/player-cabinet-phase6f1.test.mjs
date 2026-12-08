import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const sql=read('sql/REVIEW-ONLY-player-images-phase6f1.sql');
const post=read('sql/READ_ONLY-player-images-phase6f1-postflight.sql');
const doc=read('docs/PLAYER_CABINET_PHASE6F1_UK.md');
const fn=name=>{const match=sql.match(new RegExp(`CREATE FUNCTION public\\.il_player_image_${name}_v1\\([\\s\\S]*?\\n\\$\\$;`));assert.ok(match,name);return match[0];};
const names=['il_player_profile_images','il_player_image_operations','il_player_image_cleanup'];
test('6F1 review-only blocker precedes every write, ends rollback; postflight read-only',()=>{
 assert.match(sql,/^BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION/m);
 assert.ok(sql.indexOf('RAISE EXCEPTION')<sql.indexOf('LOCK TABLE'));
 assert.match(sql,/ROLLBACK;\s*$/); assert.doesNotMatch(sql,/^\s*COMMIT\s*;/mi);
 assert.match(post,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);assert.match(post,/ROLLBACK;\s*$/);
 assert.doesNotMatch(post,/^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE|COMMIT|LOCK|DO)\b/mi);
});
test('6F1 exactly three tables, no quota or daily counters, two optional screenshot slots',()=>{
 assert.deepEqual([...sql.matchAll(/^CREATE TABLE public\.(\w+)/gm)].map(m=>m[1]),names);
 assert.match(sql,/slot IN \('game_profile','main_squad'\)/);assert.match(sql,/PRIMARY KEY \(player_id,slot\)/);
 assert.doesNotMatch(sql,/daily_limit|quota|used_today|Europe\/Kyiv/i);
 assert.doesNotMatch(sql,/ALTER TABLE public\.player_emblems/);
 assert.doesNotMatch(sql,/(?:INSERT INTO|UPDATE|DELETE FROM|ALTER TABLE|DROP TABLE) storage\./i);
});
test('6F1 ACL cutover blocks legacy direct writer while preserving existing emblem reader',()=>{
 for(const name of names){assert.ok(sql.includes(`ALTER TABLE public.${name} ENABLE ROW LEVEL SECURITY;`));assert.ok(sql.includes(`ALTER TABLE public.${name} FORCE ROW LEVEL SECURITY;`));}
 assert.match(sql,/REVOKE ALL ON public\.il_player_profile_images, public\.il_player_image_operations, public\.il_player_image_cleanup FROM PUBLIC, anon, authenticated, service_role;/);
 assert.match(sql,/GRANT SELECT ON public\.il_player_profile_images, public\.il_player_image_operations, public\.il_player_image_cleanup TO service_role;/);
 assert.match(sql,/REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON public\.player_emblems FROM service_role;/);
 assert.match(read('lib/player-emblem-urls.ts'),/\.from\("player_emblems"\)\s*\.select/);
 assert.match(read('app/api/admin/player-emblems/route.ts'),/\.from\(TABLE\)\.upsert/);
 assert.match(doc,/Не робити fallback до legacy DML/);assert.match(doc,/maintenance усіх старих адмінських записів/);
});
test('6F1 both owner and admin must have canonical identity, exact owner link checked at begin and resolve',()=>{
 const actor=fn('actor');assert.match(actor,/il_verified_request_discord_v53\(p_user,p_discord\)/);
 assert.match(actor,/auth_user_id=p_user AND player_id=p_player AND discord_user_id=p_discord FOR SHARE/);
 assert.match(actor,/il_legacy_players/);assert.match(actor,/player_profiles/);
 for(const name of ['begin','resolve']){const f=fn(name);assert.match(f,/PERFORM public\.il_player_image_actor_v1/);assert.match(f,/SECURITY DEFINER SET search_path = pg_catalog, pg_temp/);}
 assert.match(sql,/il_player_image_actor_v1\(text,text,uuid,text\) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin/);
});
test('6F1 reservation is per slot and replay cannot authorize another upload',()=>{
 const begin=fn('begin');assert.match(sql,/UNIQUE INDEX il_player_image_one_pending_slot .*\(player_id,slot\) WHERE state='pending'/);
 for(const name of ['begin','resolve'])assert.match(fn(name),/pg_advisory_xact_lock\(hashtextextended\('il_player_image:'/);
 assert.match(begin,/created',false,'operation',to_jsonb\(v_op\)/);assert.match(begin,/Operation ID conflict/);
 assert.match(begin,/Image slot busy/);assert.match(begin,/committed',clock_timestamp\(\)/);assert.match(begin,/noop',true/);
 assert.match(doc,/не дозволяє повторно запускати upload/);
});
test('6F1 immutable unique paths, path reuse and metadata-only deletion forbidden',()=>{
 const begin=fn('begin');assert.match(sql,/new_path text UNIQUE/);assert.match(begin,/p_id::text \|\| '\.webp'/);
 for(const table of ['storage.objects','public.il_player_image_cleanup','public.player_emblems','public.il_player_profile_images'])assert.ok(begin.includes(table));
 assert.match(begin,/Image path already used/);assert.match(doc,/upsert:false/);
 assert.match(doc,/лише Storage API remove/);
});
test('6F1 atomic resolution retains old pointer until verified object, handles terminal replay and abort',()=>{
 const f=fn('resolve');assert.match(f,/IF v_op.state<>'pending' THEN RETURN to_jsonb\(v_op\)/);
 assert.match(f,/IF v_current IS DISTINCT FROM v_op.old_path/);assert.match(f,/Uploaded object not visible/);
 assert.ok(f.indexOf('Uploaded object not visible')<f.indexOf('INSERT INTO public.player_emblems'));
 assert.match(f,/IF p_resolution='abort' THEN\s*v_cleanup:=v_op.new_path/);assert.match(f,/v_cleanup:=v_op.old_path/);
 assert.match(f,/UPDATE public.il_player_image_operations SET state=/);assert.match(f,/INSERT INTO public.il_player_image_cleanup/);
 assert.match(doc,/Невідомий результат upload, timeout або crash залишає pending/);assert.match(doc,/Не робити автоматичний abort за віком/);
});
test('6F1 cleanup only retired operation paths, excludes live/pending, verifies absent metadata before ack',()=>{
 const c=fn('cleanup_candidates');const a=fn('cleanup_ack');
 for(const f of [c,a]){for(const table of ['public.player_emblems','public.il_player_profile_images','public.il_player_image_operations'])assert.ok(f.includes(table));assert.match(f,/state='pending'/);assert.match(f,/o.state='committed'.*o.old_path.*o.state='aborted'.*o.new_path/);}
 assert.match(c,/LIMIT 10/);assert.match(a,/storage\.objects/);assert.ok(a.indexOf('storage.objects')<a.indexOf('UPDATE public.il_player_image_cleanup'));
});
test('6F1 audited baseline and staged rollout, no runtime activation or Phase5F rewrites',()=>{
 assert.match(sql,/file_size_limit=3145728/);assert.match(sql,/Emblem inventory drift/);assert.match(sql,/Required Phase 5F3 baseline\/owner missing/);
 assert.match(sql,/Storage baseline\/bucket missing or policy drift/);assert.match(sql,/Image RPC ACL mismatch/);
 assert.match(doc,/контрольні 5F7 postflight ДО нової схеми/);assert.match(doc,/Reverse SQL ще не створений/);assert.match(doc,/НЕ перевірка синтаксису\/транзакцій PostgreSQL/);
 assert.match(post,/legacy_emblem_write_fence/);assert.match(post,/new_empty/);
});
