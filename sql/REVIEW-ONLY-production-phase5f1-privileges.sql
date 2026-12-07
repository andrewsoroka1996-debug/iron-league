-- REVIEW ONLY. NOT AN EXECUTION FILE. Phase 5F1, baseline 7b62d25.
-- Do not remove the blocker or run selections of this file. Phase 9 requires
-- fresh audit, separate approved execution SQL, backup and recovery plan.
BEGIN;
DO $review_only$
BEGIN
    RAISE EXCEPTION 'REVIEW ONLY: Phase 5F1 is not approved for execution';
END;
$review_only$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, pg_temp;

DO $check_preflight$
DECLARE
    v_result jsonb;
BEGIN
    SELECT q.phase5f1_preflight INTO v_result
    FROM (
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
        RAISE EXCEPTION 'Phase 5F1 preflight failed: %', v_result;
    END IF;
END;
$check_preflight$;

REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.association_seed_ranks FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.coop_teams FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.featured_matches FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.match_result_revert_log FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.matches FROM anon, authenticated;
REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE public.news FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLES FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.close_superseded_match_result_snapshot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_superseded_match_result_snapshot() TO service_role, supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.protect_association_league_finalization() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.protect_association_league_finalization() TO service_role, supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO service_role, supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.sync_division_cup_winner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_division_cup_winner() TO service_role, supabase_auth_admin;

ALTER FUNCTION public.replace_player_in_division(integer, integer, text, text) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.replace_player_in_season(integer, integer, text, text) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.revert_player_replacement(uuid) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.set_weekly_featured_match(integer, integer, text, date, time without time zone) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.set_weekly_featured_pair(integer, integer, text, text, date, time without time zone, date, time without time zone) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.sync_division_cup_winner() SET search_path TO pg_catalog, pg_temp;

DO $check_postflight$
DECLARE
    v_result jsonb;
BEGIN
    SELECT q.phase5f1_postflight INTO v_result
    FROM (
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
        RAISE EXCEPTION 'Phase 5F1 postflight failed: %', v_result;
    END IF;
END;
$check_postflight$;

-- Review rehearsal ends in rollback even if the mandatory blocker were removed.
ROLLBACK;
