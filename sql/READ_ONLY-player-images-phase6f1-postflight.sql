-- Phase 9 only: inspect after approved cutover, before any new image writes.
-- Never execute the review-only migration. This query is independent and read only.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='15s';
WITH wanted(table_name) AS (VALUES ('il_player_profile_images'),('il_player_image_operations'),('il_player_image_cleanup')),
roles(role_name) AS (VALUES ('anon'),('authenticated'),('service_role')),
relation_inventory AS (
 SELECT w.table_name,c.oid,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner) AS owner
 FROM wanted w LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||w.table_name)
), acl AS (
 SELECT i.table_name,r.role_name,has_any_column_privilege(r.role_name,i.oid,'SELECT') AS readable,
 (has_any_column_privilege(r.role_name,i.oid,'INSERT,UPDATE,REFERENCES') OR
 has_table_privilege(r.role_name,i.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')) AS writable
 FROM relation_inventory i CROSS JOIN roles r
), wanted_rpc(signature,service_execute,definer) AS (VALUES
 ('public.il_player_image_actor_v1(text,text,uuid,text)',false,false),
 ('public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text)',true,true),
 ('public.il_player_image_resolve_v1(uuid,text,text,uuid,text)',true,true),
 ('public.il_player_image_cleanup_candidates_v1()',true,true),
 ('public.il_player_image_cleanup_ack_v1(text,text)',true,true)
), rpc AS (
 SELECT w.signature,coalesce(p.proowner='postgres'::regrole AND p.prosecdef=w.definer
 AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']
 AND has_function_privilege('service_role',p.oid,'EXECUTE')=w.service_execute
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
 AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'),false) AS ok
 FROM wanted_rpc w LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.signature)
), checks AS (
 SELECT 'new_relations' AS check_name,coalesce(bool_and(oid IS NOT NULL AND relrowsecurity AND relforcerowsecurity AND owner='postgres'),false) AS ok FROM relation_inventory
 UNION ALL SELECT 'new_acl',coalesce(bool_and(NOT writable AND readable=(role_name='service_role')),false) FROM acl
 UNION ALL SELECT 'new_no_policies',NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN (SELECT table_name FROM wanted))
 UNION ALL SELECT 'rpc_acl',bool_and(ok) FROM rpc
 UNION ALL SELECT 'legacy_emblem_write_fence',has_table_privilege('service_role','public.player_emblems','SELECT') AND NOT has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') AND NOT has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN')
 UNION ALL SELECT 'new_empty',NOT EXISTS(SELECT 1 FROM public.il_player_profile_images) AND NOT EXISTS(SELECT 1 FROM public.il_player_image_operations) AND NOT EXISTS(SELECT 1 FROM public.il_player_image_cleanup)
 UNION ALL SELECT 'new_bucket',EXISTS(SELECT 1 FROM storage.buckets b WHERE b.id='player-profile-images' AND b.public AND b.file_size_limit=3145728 AND b.allowed_mime_types=ARRAY['image/webp']::text[]) AND NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images')
 UNION ALL SELECT 'old_emblem_metadata',NOT EXISTS(SELECT 1 FROM public.player_emblems e WHERE split_part(e.image_path,'/',1)<>e.player_id OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) AND NOT EXISTS(SELECT 1 FROM public.player_emblems GROUP BY image_path HAVING count(*)>1) AND NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS(SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name))
)
SELECT check_name,coalesce(ok,false) AS ok FROM checks ORDER BY check_name;
ROLLBACK;
