-- REVIEW ONLY | Phase 5F6C | reverse 5F1 security changes
-- Never execute this file or selected statements. No approval to remove blockers.
-- Phase 9: fresh backup, exact live catalog diff, closed write gates, isolated rehearsal,
-- compatible deployed code, no new dependencies, and separate owner approval required.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'STOP: REVIEW ONLY reverse migration; execution not approved';
END; $review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle TO 'ISO, MDY';
SET LOCAL IntervalStyle TO 'postgres';
SET LOCAL extra_float_digits TO 0;
-- Deliberate second blocker: SQL cannot verify external Vercel/Auth gates or fresh backup.
DO $phase9_external_gate$ BEGIN
  RAISE EXCEPTION 'STOP: Phase 9 must create a separately approved execution candidate';
END; $phase9_external_gate$;
-- Reverse 5F2+5F3 and 5F4+5F5 first if installed. Prefer forward fix; no automatic weakening.
LOCK TABLE public.il_prod_discord_signup_control_v2, public.association_seed_ranks, public.coop_teams, public.featured_matches, public.match_result_revert_log, public.matches, public.news IN ACCESS EXCLUSIVE MODE;
DO $closed_signup$ BEGIN
  IF (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)<>1 OR
     (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS DISTINCT FROM false OR
     (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')<>21 OR
     EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_') THEN
    RAISE EXCEPTION 'STOP: signup or later migration state';
  END IF;
END; $closed_signup$;
DO $reverse1_preflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f1_postflight INTO v_result FROM (
WITH expected_functions(signature, definition_md5, body_md5, security_definer,
    anon_execute, authenticated_execute, service_execute, auth_admin_execute, path_setting) AS (
    VALUES
        ('public.admin_approve_new_player_profile(uuid, text, text[], text[])', '934c9a40678389c52a475340656f0d15', '90def8d7e585b1ff5e44e8539fa1e2e0', true, false, false, true, false, 'search_path=""'),
        ('public.admin_close_match_unplayed(uuid)', 'acf459b53b21a139a52a83e6588ed728', '234991dcc5a401d23aab6612eb0b1a01', true, false, false, true, false, 'search_path=""'),
        ('public.admin_decide_player_discord_link(uuid, text, text)', '726bf260e87317a661b98e03defcf3c6', 'c0d36385a85f794b3e2e69dbf76557ef', true, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_result_atomic(uuid)', '2fe1a4e8a0dfa571fe7d74f30777f464', '6831b5cf57217d11b31ae27a645db03d', false, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_unplayed(uuid)', 'ba359e6e6dbea0bcb3f0434efdb9ff9d', 'ab448fc4781434333878d7cf6a3102ff', true, false, false, true, false, 'search_path=""'),
        ('public.close_superseded_match_result_snapshot()', '791549571605b1cc0eadcb066074e4c2', '126141d3f7cf4c67f6e7b523322d7947', false, false, false, true, true, 'search_path=""'),
        ('public.finalize_unplayed_close_on_result()', '34de03056c6612805daf366270a0a558', 'fbccf58d86493c3a5b4e18a5d7824751', true, false, false, false, false, 'search_path=""'),
        ('public.guard_closed_unplayed_late_result()', '8974ec0417b3f53e8526bc0d710feb5a', 'a541054733648227739e3020740a5457', true, false, false, false, false, 'search_path=""'),
        ('public.il_guard_pending_player_request_slot()', 'c605493ebac3dddf5924e13a6de37ff7', 'b3d70c83434b5e477fb93d2e8e9d1db5', true, false, false, false, false, 'search_path=""'),
        ('public.il_prod_before_user_created_allowlist_v1(jsonb)', 'de15731d6659a9b6a6567590aa3dbe07', '38c469aa9f413d9b6b3dcfacef8baf1c', false, false, false, false, true, 'search_path=""'),
        ('public.il_prod_before_user_created_discord_v2(jsonb)', 'e9c68d2af78bc2d8d5773922ca197168', '32c40df9a047ad7d2fb8c95e8bfe972a', true, false, false, false, true, 'search_path=""'),
        ('public.il_reject_legacy_profile_collision()', '1270530b0bc8f9514dc1ad3183ea1d72', '7ad2f09aebe753b17b132992f1f64c6e', true, false, false, false, false, 'search_path=""'),
        ('public.il_validate_discord_link_target()', '04967c0af71743f7a6cba2a448e6e087', '0b991fef9950ba2c2efdd344c59953ad', true, false, false, false, false, 'search_path=""'),
        ('public.protect_association_league_finalization()', 'ce00f2dab4ac7c9d4bb2c63ca27c9ca7', '338e0c233a2b0fc59f61cb8c03920692', false, false, false, true, true, 'search_path=""'),
        ('public.replace_player_in_division(integer, integer, text, text)', '11ed3d5e67d9c4d9a45e43916e4aa07b', '85783f7826d5a4bfd626a3f1ec532934', true, false, false, true, false, 'search_path=pg_catalog, pg_temp'),
        ('public.replace_player_in_season(integer, integer, text, text)', '53c29b8157d9fa0e4bb6c17ea94599ac', '562cd49e10d30056be579116ebe59b2a', true, false, false, true, false, 'search_path=pg_catalog, pg_temp'),
        ('public.revert_player_replacement(uuid)', 'af2d097bdf37871318561939c5eafac5', 'e71949e61934f008bfaeb1ed2a336ede', true, false, false, true, false, 'search_path=pg_catalog, pg_temp'),
        ('public.rls_auto_enable()', '6998ea6b4c2480f5d2e34b5dcf3f8d36', '99be20677b456ea8d3be47bdd44fb369', true, false, false, true, true, 'search_path=pg_catalog'),
        ('public.set_weekly_featured_match(integer, integer, text, date, time without time zone)', '8a2e6ee8c2bf4cd06c7a3522d3ef1c44', '92c97522643a3d32ad9ce4cb55197224', true, false, false, true, false, 'search_path=pg_catalog, pg_temp'),
        ('public.set_weekly_featured_pair(integer, integer, text, text, date, time without time zone, date, time without time zone)', 'b398604fa237aa18cb4b06537bc9c7b6', 'c3c308925be84b1f819eb25a207d695f', true, false, false, true, false, 'search_path=pg_catalog, pg_temp'),
        ('public.sync_division_cup_winner()', '405215226c19099748c62947f9dcbe94', 'c5d986dd0a12460df3332d18d8f31990', false, false, false, true, true, 'search_path=pg_catalog, pg_temp')
), expected_tables(table_name, public_read) AS (
    VALUES
        ('association_seed_ranks', false),
        ('coop_teams', true),
        ('featured_matches', true),
        ('match_result_revert_log', false),
        ('matches', true),
        ('news', true)
), function_checks AS (
    SELECT e.signature, COALESCE(
        p.oid IS NOT NULL
        AND pg_get_userbyid(p.proowner) = 'postgres'
        AND p.prosecdef = e.security_definer
        AND md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = e.body_md5
        AND p.proconfig IS NOT DISTINCT FROM
            CASE WHEN e.path_setting IS NULL THEN NULL::text[] ELSE ARRAY[e.path_setting] END
        AND has_function_privilege('anon', p.oid, 'EXECUTE') = e.anon_execute
        AND has_function_privilege('authenticated', p.oid, 'EXECUTE') = e.authenticated_execute
        AND has_function_privilege('service_role', p.oid, 'EXECUTE') = e.service_execute
        AND has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE') = e.auth_admin_execute,
        false) AS ok
    FROM expected_functions e
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
), table_checks AS (
    SELECT e.table_name, COALESCE(
        c.oid IS NOT NULL AND c.relkind = 'r' AND c.relrowsecurity
        AND pg_get_userbyid(c.relowner) = 'postgres'
        AND NOT EXISTS (
            SELECT 1 FROM (VALUES ('anon'), ('authenticated')) r(role_name)
            WHERE has_table_privilege(r.role_name, c.oid, 'SELECT') <> e.public_read
               OR has_table_privilege(r.role_name, c.oid, 'INSERT')
               OR has_table_privilege(r.role_name, c.oid, 'UPDATE')
               OR has_table_privilege(r.role_name, c.oid, 'DELETE')
               OR EXISTS (
                   SELECT 1 FROM (VALUES ('TRUNCATE'), ('TRIGGER'), ('REFERENCES'), ('MAINTAIN')) v(priv)
                   WHERE has_table_privilege(r.role_name, c.oid, v.priv) <> false
               )
        ), false) AS ok
    FROM expected_tables e
    LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || e.table_name)
), default_checks AS (
    SELECT count(*) = 0 AS ok
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole = 'postgres'::regrole
      AND d.defaclnamespace = 'public'::regnamespace
      AND d.defaclobjtype = 'r'
      AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
      AND a.privilege_type IN ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN')
), other_checks AS (
    SELECT current_setting('server_version_num')::int / 10000 = 17
       AND current_user = 'postgres'
       AND NOT EXISTS (SELECT 1 FROM pg_default_acl d
           WHERE d.defaclrole = 'postgres'::regrole
             AND d.defaclnamespace = 0 AND d.defaclobjtype IN ('r','f','S'))
       AND NOT has_schema_privilege('anon', 'public', 'CREATE')
       AND NOT has_schema_privilege('authenticated', 'public', 'CREATE') AS ok
)
SELECT jsonb_build_object(
    'function_checks', (SELECT jsonb_object_agg(signature, ok) FROM function_checks),
    'table_checks', (SELECT jsonb_object_agg(table_name, ok) FROM table_checks),
    'default_privileges_ok', (SELECT ok FROM default_checks),
    'environment_ok', (SELECT ok FROM other_checks),
    'all_ok', (SELECT bool_and(ok) FROM function_checks)
        AND (SELECT bool_and(ok) FROM table_checks)
        AND (SELECT ok FROM default_checks)
        AND (SELECT ok FROM other_checks)
) AS phase5f1_postflight
  ) q;
  IF (v_result->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: reverse1_preflight failed: %', v_result;
  END IF;
END; $reverse1_preflight$;
DO $acl_after$
DECLARE actual jsonb; expected jsonb;
BEGIN
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.association_seed_ranks')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.association_seed_ranks';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.coop_teams')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.coop_teams';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.featured_matches')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.featured_matches';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.match_result_revert_log')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.match_result_revert_log';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.matches')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.matches';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.news')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.news';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"supabase_auth_admin","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.close_superseded_match_result_snapshot()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.close_superseded_match_result_snapshot()';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"supabase_auth_admin","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.protect_association_league_finalization()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.protect_association_league_finalization()';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"supabase_auth_admin","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.rls_auto_enable()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.rls_auto_enable()';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"supabase_auth_admin","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.sync_division_cup_winner()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.sync_division_cup_winner()';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT defaclacl AS acl FROM pg_default_acl WHERE defaclrole='postgres'::regrole AND defaclnamespace='public'::regnamespace AND defaclobjtype='r') q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: postgres public default tables';
  END IF;
END; $acl_after$;
-- SECURITY REGRESSION: explicit historical ACL equivalence, NOT automatic fallback.
DO $security_regression$ BEGIN
  RAISE EXCEPTION 'STOP: separate owner decision required to restore public privileges';
END; $security_regression$;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.association_seed_ranks TO anon, authenticated;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.coop_teams TO anon, authenticated;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.featured_matches TO anon, authenticated;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.match_result_revert_log TO anon, authenticated;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.matches TO anon, authenticated;
GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.news TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLES TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.close_superseded_match_result_snapshot() FROM service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.close_superseded_match_result_snapshot() TO PUBLIC;
REVOKE EXECUTE ON FUNCTION public.protect_association_league_finalization() FROM service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.protect_association_league_finalization() TO PUBLIC;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_division_cup_winner() FROM service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.sync_division_cup_winner() TO PUBLIC;
ALTER FUNCTION public.replace_player_in_division(integer, integer, text, text) SET search_path TO public;
ALTER FUNCTION public.replace_player_in_season(integer, integer, text, text) SET search_path TO public;
ALTER FUNCTION public.revert_player_replacement(uuid) SET search_path TO public;
ALTER FUNCTION public.set_weekly_featured_match(integer, integer, text, date, time without time zone) SET search_path TO public;
ALTER FUNCTION public.set_weekly_featured_pair(integer, integer, text, text, date, time without time zone, date, time without time zone) SET search_path TO public;
ALTER FUNCTION public.sync_division_cup_winner() RESET search_path;
DO $reverse1_postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f1_preflight INTO v_result FROM (
WITH expected_functions(signature, definition_md5, body_md5, security_definer,
    anon_execute, authenticated_execute, service_execute, auth_admin_execute, path_setting) AS (
    VALUES
        ('public.admin_approve_new_player_profile(uuid, text, text[], text[])', '934c9a40678389c52a475340656f0d15', '90def8d7e585b1ff5e44e8539fa1e2e0', true, false, false, true, false, 'search_path=""'),
        ('public.admin_close_match_unplayed(uuid)', 'acf459b53b21a139a52a83e6588ed728', '234991dcc5a401d23aab6612eb0b1a01', true, false, false, true, false, 'search_path=""'),
        ('public.admin_decide_player_discord_link(uuid, text, text)', '726bf260e87317a661b98e03defcf3c6', 'c0d36385a85f794b3e2e69dbf76557ef', true, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_result_atomic(uuid)', '2fe1a4e8a0dfa571fe7d74f30777f464', '6831b5cf57217d11b31ae27a645db03d', false, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_unplayed(uuid)', 'ba359e6e6dbea0bcb3f0434efdb9ff9d', 'ab448fc4781434333878d7cf6a3102ff', true, false, false, true, false, 'search_path=""'),
        ('public.close_superseded_match_result_snapshot()', '791549571605b1cc0eadcb066074e4c2', '126141d3f7cf4c67f6e7b523322d7947', false, true, true, true, true, 'search_path=""'),
        ('public.finalize_unplayed_close_on_result()', '34de03056c6612805daf366270a0a558', 'fbccf58d86493c3a5b4e18a5d7824751', true, false, false, false, false, 'search_path=""'),
        ('public.guard_closed_unplayed_late_result()', '8974ec0417b3f53e8526bc0d710feb5a', 'a541054733648227739e3020740a5457', true, false, false, false, false, 'search_path=""'),
        ('public.il_guard_pending_player_request_slot()', 'c605493ebac3dddf5924e13a6de37ff7', 'b3d70c83434b5e477fb93d2e8e9d1db5', true, false, false, false, false, 'search_path=""'),
        ('public.il_prod_before_user_created_allowlist_v1(jsonb)', 'de15731d6659a9b6a6567590aa3dbe07', '38c469aa9f413d9b6b3dcfacef8baf1c', false, false, false, false, true, 'search_path=""'),
        ('public.il_prod_before_user_created_discord_v2(jsonb)', 'e9c68d2af78bc2d8d5773922ca197168', '32c40df9a047ad7d2fb8c95e8bfe972a', true, false, false, false, true, 'search_path=""'),
        ('public.il_reject_legacy_profile_collision()', '1270530b0bc8f9514dc1ad3183ea1d72', '7ad2f09aebe753b17b132992f1f64c6e', true, false, false, false, false, 'search_path=""'),
        ('public.il_validate_discord_link_target()', '04967c0af71743f7a6cba2a448e6e087', '0b991fef9950ba2c2efdd344c59953ad', true, false, false, false, false, 'search_path=""'),
        ('public.protect_association_league_finalization()', 'ce00f2dab4ac7c9d4bb2c63ca27c9ca7', '338e0c233a2b0fc59f61cb8c03920692', false, true, true, true, true, 'search_path=""'),
        ('public.replace_player_in_division(integer, integer, text, text)', '11ed3d5e67d9c4d9a45e43916e4aa07b', '85783f7826d5a4bfd626a3f1ec532934', true, false, false, true, false, 'search_path=public'),
        ('public.replace_player_in_season(integer, integer, text, text)', '53c29b8157d9fa0e4bb6c17ea94599ac', '562cd49e10d30056be579116ebe59b2a', true, false, false, true, false, 'search_path=public'),
        ('public.revert_player_replacement(uuid)', 'af2d097bdf37871318561939c5eafac5', 'e71949e61934f008bfaeb1ed2a336ede', true, false, false, true, false, 'search_path=public'),
        ('public.rls_auto_enable()', '6998ea6b4c2480f5d2e34b5dcf3f8d36', '99be20677b456ea8d3be47bdd44fb369', true, true, true, true, true, 'search_path=pg_catalog'),
        ('public.set_weekly_featured_match(integer, integer, text, date, time without time zone)', '8a2e6ee8c2bf4cd06c7a3522d3ef1c44', '92c97522643a3d32ad9ce4cb55197224', true, false, false, true, false, 'search_path=public'),
        ('public.set_weekly_featured_pair(integer, integer, text, text, date, time without time zone, date, time without time zone)', 'b398604fa237aa18cb4b06537bc9c7b6', 'c3c308925be84b1f819eb25a207d695f', true, false, false, true, false, 'search_path=public'),
        ('public.sync_division_cup_winner()', '405215226c19099748c62947f9dcbe94', 'c5d986dd0a12460df3332d18d8f31990', false, true, true, true, true, NULL)
), expected_tables(table_name, public_read) AS (
    VALUES
        ('association_seed_ranks', false),
        ('coop_teams', true),
        ('featured_matches', true),
        ('match_result_revert_log', false),
        ('matches', true),
        ('news', true)
), function_checks AS (
    SELECT e.signature, COALESCE(
        p.oid IS NOT NULL
        AND pg_get_userbyid(p.proowner) = 'postgres'
        AND p.prosecdef = e.security_definer
        AND md5(replace(pg_get_functiondef(p.oid), chr(13) || chr(10), chr(10))) = e.definition_md5
        AND p.proconfig IS NOT DISTINCT FROM
            CASE WHEN e.path_setting IS NULL THEN NULL::text[] ELSE ARRAY[e.path_setting] END
        AND has_function_privilege('anon', p.oid, 'EXECUTE') = e.anon_execute
        AND has_function_privilege('authenticated', p.oid, 'EXECUTE') = e.authenticated_execute
        AND has_function_privilege('service_role', p.oid, 'EXECUTE') = e.service_execute
        AND has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE') = e.auth_admin_execute,
        false) AS ok
    FROM expected_functions e
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
), table_checks AS (
    SELECT e.table_name, COALESCE(
        c.oid IS NOT NULL AND c.relkind = 'r' AND c.relrowsecurity
        AND pg_get_userbyid(c.relowner) = 'postgres'
        AND NOT EXISTS (
            SELECT 1 FROM (VALUES ('anon'), ('authenticated')) r(role_name)
            WHERE has_table_privilege(r.role_name, c.oid, 'SELECT') <> e.public_read
               OR has_table_privilege(r.role_name, c.oid, 'INSERT')
               OR has_table_privilege(r.role_name, c.oid, 'UPDATE')
               OR has_table_privilege(r.role_name, c.oid, 'DELETE')
               OR EXISTS (
                   SELECT 1 FROM (VALUES ('TRUNCATE'), ('TRIGGER'), ('REFERENCES'), ('MAINTAIN')) v(priv)
                   WHERE has_table_privilege(r.role_name, c.oid, v.priv) <> true
               )
        ), false) AS ok
    FROM expected_tables e
    LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || e.table_name)
), default_checks AS (
    SELECT count(*) = 8 AS ok
    FROM pg_default_acl d
    CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole = 'postgres'::regrole
      AND d.defaclnamespace = 'public'::regnamespace
      AND d.defaclobjtype = 'r'
      AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
      AND a.privilege_type IN ('TRUNCATE','TRIGGER','REFERENCES','MAINTAIN')
), other_checks AS (
    SELECT current_setting('server_version_num')::int / 10000 = 17
       AND current_user = 'postgres'
       AND NOT EXISTS (SELECT 1 FROM pg_default_acl d
           WHERE d.defaclrole = 'postgres'::regrole
             AND d.defaclnamespace = 0 AND d.defaclobjtype IN ('r','f','S'))
       AND NOT has_schema_privilege('anon', 'public', 'CREATE')
       AND NOT has_schema_privilege('authenticated', 'public', 'CREATE') AS ok
)
SELECT jsonb_build_object(
    'function_checks', (SELECT jsonb_object_agg(signature, ok) FROM function_checks),
    'table_checks', (SELECT jsonb_object_agg(table_name, ok) FROM table_checks),
    'default_privileges_ok', (SELECT ok FROM default_checks),
    'environment_ok', (SELECT ok FROM other_checks),
    'all_ok', (SELECT bool_and(ok) FROM function_checks)
        AND (SELECT bool_and(ok) FROM table_checks)
        AND (SELECT ok FROM default_checks)
        AND (SELECT ok FROM other_checks)
) AS phase5f1_preflight
  ) q;
  IF (v_result->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: reverse1_postflight failed: %', v_result;
  END IF;
END; $reverse1_postflight$;
DO $acl_before$
DECLARE actual jsonb; expected jsonb;
BEGIN
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.association_seed_ranks')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.association_seed_ranks';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.coop_teams')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.coop_teams';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.featured_matches')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.featured_matches';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.match_result_revert_log')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.match_result_revert_log';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.matches')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.matches';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"UPDATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT relacl AS acl FROM pg_class WHERE oid=to_regclass('public.news')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.news';
  END IF;
  expected := '[{"grantee":"PUBLIC","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.close_superseded_match_result_snapshot()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.close_superseded_match_result_snapshot()';
  END IF;
  expected := '[{"grantee":"PUBLIC","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.protect_association_league_finalization()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.protect_association_league_finalization()';
  END IF;
  expected := '[{"grantee":"PUBLIC","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.rls_auto_enable()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.rls_auto_enable()';
  END IF;
  expected := '[{"grantee":"PUBLIC","grantor":"postgres","grantable":false,"privilege":"EXECUTE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"EXECUTE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT COALESCE(proacl,acldefault('f',proowner)) AS acl FROM pg_proc WHERE oid=to_regprocedure('public.sync_division_cup_winner()')) q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: public.sync_division_cup_winner()';
  END IF;
  expected := '[{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"DELETE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"INSERT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"SELECT"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"postgres","grantor":"postgres","grantable":false,"privilege":"UPDATE"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"anon","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"authenticated","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"MAINTAIN"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"REFERENCES"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRIGGER"},{"grantee":"service_role","grantor":"postgres","grantable":false,"privilege":"TRUNCATE"}]'::jsonb;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('grantee',CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee) END,'grantor',pg_get_userbyid(x.grantor),'grantable',x.is_grantable,'privilege',x.privilege_type)),'[]'::jsonb)
    INTO actual FROM (SELECT defaclacl AS acl FROM pg_default_acl WHERE defaclrole='postgres'::regrole AND defaclnamespace='public'::regnamespace AND defaclobjtype='r') q CROSS JOIN LATERAL aclexplode(q.acl) x;
  IF NOT (actual @> expected AND expected @> actual AND jsonb_array_length(actual)=jsonb_array_length(expected)) THEN
    RAISE EXCEPTION 'STOP: ACL mismatch: postgres public default tables';
  END IF;
END; $acl_before$;
-- Effective ACL equivalence only: originally NULL proacl may now be explicit.
ROLLBACK;
