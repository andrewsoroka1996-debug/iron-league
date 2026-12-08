-- READ ONLY | Phase 5F3 | No private IDs in output.
-- Use alongside the corresponding Phase 5F2 read-only checks.
WITH expected(name, signature, body_md5, config, definer, service_exec) AS (VALUES
    ('admin_approve_new_player_profile', 'public.admin_approve_new_player_profile(uuid,text,text[],text[])', '90def8d7e585b1ff5e44e8539fa1e2e0', 'search_path=""', true, false),
    ('admin_decide_player_discord_link', 'public.admin_decide_player_discord_link(uuid,text,text)', 'c0d36385a85f794b3e2e69dbf76557ef', 'search_path=""', true, false),
    ('il_guard_pending_player_request_slot', 'public.il_guard_pending_player_request_slot()', '3c370001fab165260e2e0e8dc975670f', 'search_path=pg_catalog, pg_temp', true, false),
    ('il_reject_legacy_profile_collision', 'public.il_reject_legacy_profile_collision()', '7ad2f09aebe753b17b132992f1f64c6e', 'search_path=""', true, false),
    ('il_validate_discord_link_target', 'public.il_validate_discord_link_target()', '0b991fef9950ba2c2efdd344c59953ad', 'search_path=""', true, false),
    ('il_verified_request_discord_v53', 'public.il_verified_request_discord_v53(uuid,text)', '952d41380c7a9a241979d1c695bfac08', 'search_path=pg_catalog, pg_temp', false, false),
    ('admin_approve_new_player_profile_v53', 'public.admin_approve_new_player_profile_v53(uuid,text,text[],text[])', '7b084656989e17e75a464d61a15a4d50', 'search_path=pg_catalog, pg_temp', true, true),
    ('admin_decide_player_discord_link_v53', 'public.admin_decide_player_discord_link_v53(uuid,text,text,text,text)', '15ef4ad9eeed477a0a8779e39577f666', 'search_path=pg_catalog, pg_temp', true, true)
), checked AS (
  SELECT e.name, COALESCE(p.oid IS NOT NULL AND pg_get_userbyid(p.proowner)='postgres'
    AND p.prokind='f' AND p.provolatile='v' AND p.prosecdef=e.definer
    AND p.proconfig=ARRAY[e.config]
    AND md5(replace(p.prosrc,chr(13)||chr(10),chr(10)))=e.body_md5
    AND p.proacl IS NOT NULL
    AND has_function_privilege('service_role',p.oid,'EXECUTE')=e.service_exec
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
    AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
    AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner AND
      (NOT e.service_exec OR a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable OR a.privilege_type<>'EXECUTE'))
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'),false) AS ok
  FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), inventory AS (
  SELECT count(*)=(SELECT count(*) FROM expected) AS ok FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname IN ('admin_approve_new_player_profile', 'admin_decide_player_discord_link', 'il_guard_pending_player_request_slot', 'il_reject_legacy_profile_collision', 'il_validate_discord_link_target', 'il_verified_request_discord_v53', 'admin_approve_new_player_profile_v53', 'admin_decide_player_discord_link_v53')
), guards AS (
  SELECT count(*)=4 AND COALESCE(bool_and(t.tgenabled='O' AND t.tgfoid=to_regprocedure(e.signature) AND t.tgtype=e.trigger_type),false) AS ok
  FROM (VALUES
    ('public.player_discord_link_requests','il_guard_link_request_slot','public.il_guard_pending_player_request_slot()',31),
    ('public.player_profile_creation_requests','il_guard_profile_request_slot','public.il_guard_pending_player_request_slot()',31),
    ('public.player_profiles','il_no_legacy_profile_collision','public.il_reject_legacy_profile_collision()',23),
    ('public.player_discord_links','il_discord_link_target_exists','public.il_validate_discord_link_target()',23)
  ) e(table_name,trigger_name,signature,trigger_type) JOIN pg_trigger t ON t.tgrelid=to_regclass(e.table_name) AND t.tgname=e.trigger_name AND NOT t.tgisinternal
), profile AS (
  SELECT (SELECT count(*) FROM public.player_profiles)=0 AND
    (SELECT count(*) FROM pg_constraint WHERE conrelid='public.player_profiles'::regclass AND conname='il_player_profile_no_double_spaces')=1 AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.player_profiles'::regclass AND conname='il_player_profile_no_double_spaces' AND contype='c' AND convalidated AND pg_get_constraintdef(oid) LIKE '%nickname%  %')
    AS ok
)
SELECT jsonb_build_object('routine_checks',(SELECT jsonb_object_agg(name,ok) FROM checked),
  'inventory_ok',(SELECT ok FROM inventory),'triggers_ok',(SELECT ok FROM guards),'profile_ok',(SELECT ok FROM profile),
  'all_ok',COALESCE((SELECT bool_and(ok) FROM checked) AND (SELECT ok FROM inventory) AND (SELECT ok FROM guards) AND (SELECT ok FROM profile),false)) AS phase5f3_postflight;
