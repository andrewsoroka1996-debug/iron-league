-- READ ONLY | Phase 5F7 | expected state AFTER all three 5F1-5F5 blocks,
-- before activation and before any later schema changes or new data.
-- Phase 9 only, after explicit approval. Never use as an execution migration.
-- Run as a whole via a SQL file, with ON_ERROR_STOP. A false/null/error means STOP.
-- This checks the historical 08.12.2026 baseline, not an arbitrary future state.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle TO 'ISO, MDY';
SET LOCAL IntervalStyle TO 'postgres';
SET LOCAL extra_float_digits TO 0;

WITH security_remaining AS (
WITH expected_functions(signature, definition_md5, body_md5, security_definer,
    anon_execute, authenticated_execute, service_execute, auth_admin_execute, path_setting) AS (
    VALUES
        ('public.admin_close_match_unplayed(uuid)', 'acf459b53b21a139a52a83e6588ed728', '234991dcc5a401d23aab6612eb0b1a01', true, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_result_atomic(uuid)', '2fe1a4e8a0dfa571fe7d74f30777f464', '6831b5cf57217d11b31ae27a645db03d', false, false, false, true, false, 'search_path=""'),
        ('public.admin_restore_match_unplayed(uuid)', 'ba359e6e6dbea0bcb3f0434efdb9ff9d', 'ab448fc4781434333878d7cf6a3102ff', true, false, false, true, false, 'search_path=""'),
        ('public.close_superseded_match_result_snapshot()', '791549571605b1cc0eadcb066074e4c2', '126141d3f7cf4c67f6e7b523322d7947', false, false, false, true, true, 'search_path=""'),
        ('public.finalize_unplayed_close_on_result()', '34de03056c6612805daf366270a0a558', 'fbccf58d86493c3a5b4e18a5d7824751', true, false, false, false, false, 'search_path=""'),
        ('public.guard_closed_unplayed_late_result()', '8974ec0417b3f53e8526bc0d710feb5a', 'a541054733648227739e3020740a5457', true, false, false, false, false, 'search_path=""'),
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
), account_schema AS (
WITH expected(table_name, columns, constraints, indexes) AS (VALUES
    ('player_discord_link_requests', '[{"type": "uuid", "column": "id", "default": "gen_random_uuid()", "not_null": true}, {"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "player_id", "default": null, "not_null": true}, {"type": "text", "column": "status", "default": "''pending''::text", "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}, {"type": "timestamp with time zone", "column": "decided_at", "default": null, "not_null": false}, {"type": "text", "column": "decision_reason", "default": null, "not_null": false}, {"type": "text", "column": "discord_user_id", "default": null, "not_null": true}]'::jsonb, ARRAY['link_decision_consistency', 'player_discord_link_requests_auth_user_id_fkey', 'player_discord_link_requests_discord_user_id_check', 'player_discord_link_requests_pkey', 'player_discord_link_requests_player_id_check', 'player_discord_link_requests_status_check'], ARRAY['il_link_request_user_created', 'link_requests_admin_queue', 'one_pending_link_request_per_auth_user', 'player_discord_link_requests_pkey']),
    ('player_profile_creation_requests', '[{"type": "uuid", "column": "id", "default": "gen_random_uuid()", "not_null": true}, {"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "desired_nickname", "default": null, "not_null": true}, {"type": "text", "column": "note", "default": "''''::text", "not_null": true}, {"type": "text", "column": "status", "default": "''pending''::text", "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}, {"type": "timestamp with time zone", "column": "decided_at", "default": null, "not_null": false}, {"type": "text", "column": "decision_reason", "default": null, "not_null": false}, {"type": "text", "column": "approved_player_id", "default": null, "not_null": false}, {"type": "text", "column": "discord_user_id", "default": null, "not_null": true}]'::jsonb, ARRAY['il_profile_request_no_double_spaces', 'player_profile_creation_requests_approved_player_id_fkey', 'player_profile_creation_requests_approved_player_id_key', 'player_profile_creation_requests_auth_user_id_fkey', 'player_profile_creation_requests_desired_nickname_check', 'player_profile_creation_requests_discord_user_id_check', 'player_profile_creation_requests_note_check', 'player_profile_creation_requests_pkey', 'player_profile_creation_requests_status_check', 'profile_request_decision_consistency'], ARRAY['il_profile_request_user_created', 'one_pending_profile_request_per_auth_user', 'player_profile_creation_requests_approved_player_id_key', 'player_profile_creation_requests_pkey', 'profile_requests_admin_queue']),
    ('player_discord_links', '[{"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "player_id", "default": null, "not_null": true}, {"type": "text", "column": "discord_user_id", "default": null, "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}]'::jsonb, ARRAY['player_discord_links_auth_user_id_fkey', 'player_discord_links_discord_user_id_check', 'player_discord_links_discord_user_id_key', 'player_discord_links_pkey', 'player_discord_links_player_id_key'], ARRAY['player_discord_links_discord_user_id_key', 'player_discord_links_pkey', 'player_discord_links_player_id_key'])
), expected_checks(table_name, constraint_name, definition) AS (VALUES
    ('player_discord_link_requests', 'player_discord_link_requests_player_id_check', 'CHECK (((char_length(player_id) >= 1) AND (char_length(player_id) <= 128)))'),
    ('player_discord_link_requests', 'player_discord_link_requests_status_check', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text])))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_desired_nickname_check', 'CHECK ((((char_length(desired_nickname) >= 3) AND (char_length(desired_nickname) <= 32)) AND (desired_nickname = btrim(desired_nickname)) AND (desired_nickname = NORMALIZE(desired_nickname, NFC)) AND (desired_nickname ~ ''^[[:alnum:]_. -]+$''::text)))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_note_check', 'CHECK ((char_length(note) <= 500))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_status_check', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text])))')
), structural AS (
  SELECT e.table_name, COALESCE(c.relkind = 'r' AND c.relrowsecurity AND NOT c.relforcerowsecurity
    AND pg_get_userbyid(c.relowner) = 'postgres'
    AND (SELECT jsonb_agg(jsonb_build_object('column',a.attname,'type',format_type(a.atttypid,a.atttypmod),
       'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
       WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) = e.columns
    AND (SELECT array_agg(k.conname::text ORDER BY k.conname::text COLLATE "C") FROM pg_constraint k WHERE k.conrelid=c.oid) = e.constraints
    AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND NOT k.convalidated)
    AND (SELECT array_agg(i.relname::text ORDER BY i.relname::text COLLATE "C") FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid WHERE x.indrelid=c.oid) = e.indexes
    AND NOT EXISTS (SELECT 1 FROM pg_index x WHERE x.indrelid=c.oid AND (NOT x.indisvalid OR NOT x.indisready))
    AND NOT EXISTS (SELECT 1 FROM expected_checks x WHERE x.table_name=e.table_name AND NOT EXISTS (
      SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.conname=x.constraint_name AND pg_get_constraintdef(k.oid)=x.definition))
    AND has_table_privilege('authenticated',c.oid,'SELECT') AND NOT has_table_privilege('anon',c.oid,'SELECT')
    AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated')) r(role_name)
      CROSS JOIN (VALUES ('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('TRIGGER'),('REFERENCES'),('MAINTAIN')) v(priv)
      WHERE has_table_privilege(r.role_name,c.oid,v.priv))
    AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated')) r(role_name)
      CROSS JOIN (VALUES ('INSERT'),('UPDATE'),('REFERENCES')) v(priv)
      WHERE has_any_column_privilege(r.role_name,c.oid,v.priv))
    AND NOT has_any_column_privilege('anon',c.oid,'SELECT')
    AND NOT EXISTS (SELECT 1 FROM (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) v(priv)
      WHERE NOT has_table_privilege('service_role',c.oid,v.priv))
    ,false) AS ok
  FROM expected e LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||e.table_name)
), guard_checks AS (
  SELECT count(*) = 2 AND COALESCE(bool_and(t.tgenabled='O' AND t.tgtype=31
    AND t.tgfoid=to_regprocedure('public.il_guard_pending_player_request_slot()')),false) AS ok
  FROM pg_trigger t WHERE NOT t.tgisinternal AND
  ((t.tgrelid='public.player_discord_link_requests'::regclass AND t.tgname='il_guard_link_request_slot') OR
   (t.tgrelid='public.player_profile_creation_requests'::regclass AND t.tgname='il_guard_profile_request_slot'))
), baseline AS (
 SELECT current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
    AND (SELECT count(*) FROM auth.users)=1 AND (SELECT count(*) FROM auth.identities)=1
    AND (SELECT count(*) FROM public.player_discord_links)=1
    AND (SELECT count(*) FROM public.player_discord_link_requests)=1
    AND (SELECT count(*) FROM public.player_profile_creation_requests)=0
    AND (SELECT count(*) FROM public.player_profiles)=0
    AND (SELECT count(*) FROM public.il_pending_player_request_slots)=0
    AND (SELECT count(*) FROM public.il_legacy_players)=105
    AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
    AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players WHERE nickname_key IS DISTINCT FROM lower(normalize(btrim(nickname),NFC)))
    AND (SELECT count(*) FROM public.il_prod_discord_allowlist_v1)=1
    AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
    AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
    AND (SELECT count(*) FROM public.player_discord_link_requests r
      JOIN public.player_discord_links l ON l.auth_user_id=r.auth_user_id AND l.player_id=r.player_id
      JOIN public.il_legacy_players p ON p.id=l.player_id
      JOIN auth.users u ON u.id=l.auth_user_id
      JOIN auth.identities i ON i.user_id=u.id AND i.provider='discord' AND i.provider_id=l.discord_user_id
      JOIN public.il_prod_discord_allowlist_v1 a ON a.discord_user_id=l.discord_user_id
      WHERE p.id='andrew-sm' AND p.nickname='Andrew_SM' AND r.status='approved'
      AND r.decided_at IS NOT NULL AND r.decision_reason IS NULL
      AND l.discord_user_id ~ '^[0-9]{17,20}$'
      AND (i.identity_data IS NULL OR jsonb_typeof(i.identity_data) IN ('object','null'))
      AND (NOT COALESCE(i.identity_data ? 'provider_id',false) OR i.identity_data->'provider_id'=to_jsonb(l.discord_user_id))
      AND (NOT COALESCE(i.identity_data ? 'sub',false) OR i.identity_data->'sub'=to_jsonb(l.discord_user_id))
      AND r.discord_user_id=l.discord_user_id
    )=1 AS ok
), additional AS (
 SELECT (SELECT count(*) FROM pg_constraint WHERE conrelid IN ('public.player_discord_link_requests'::regclass,'public.player_profile_creation_requests'::regclass,'public.player_discord_links'::regclass) AND contype='c' AND convalidated AND pg_get_constraintdef(oid) LIKE '%^[0-9]{17,20}$%')=3
 AND (SELECT count(*) FROM pg_constraint WHERE conname IN ('link_decision_consistency','profile_request_decision_consistency') AND conrelid IN ('public.player_discord_link_requests'::regclass,'public.player_profile_creation_requests'::regclass) AND pg_get_constraintdef(oid) LIKE '%decision_reason IS NOT NULL%')=2
 AND (SELECT count(*) FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid WHERE i.relname IN ('il_link_request_user_created','il_profile_request_user_created') AND x.indrelid IN ('public.player_discord_link_requests'::regclass,'public.player_profile_creation_requests'::regclass) AND pg_get_indexdef(x.indexrelid) LIKE '%USING btree (auth_user_id, created_at)')=2 AS ok
)
SELECT jsonb_build_object('schema_checks',(SELECT jsonb_object_agg(table_name,ok) FROM structural),
 'guard_ok',(SELECT ok FROM guard_checks),'baseline_ok',(SELECT ok FROM baseline),'additional_ok',(SELECT ok FROM additional),
 'all_ok',COALESCE((SELECT bool_and(ok) FROM structural) AND (SELECT ok FROM guard_checks) AND (SELECT ok FROM baseline) AND (SELECT ok FROM additional),false)) AS phase5f2_postflight
), account_routines AS (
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
  'all_ok',COALESCE((SELECT bool_and(ok) FROM checked) AND (SELECT ok FROM inventory) AND (SELECT ok FROM guards) AND (SELECT ok FROM profile),false)) AS phase5f3_postflight
), interseason AS (
WITH schema_check AS (
WITH expected(table_name,columns,privileges,fk_count,named_checks) AS (VALUES
    ('il_interseason_tournaments',ARRAY['id','slug','title','kind','participant_count','status','schema_version','revision','champion_player_id','finalist_player_id','source_url','original_format','details','created_at','updated_at','completed_at'],ARRAY['SELECT','INSERT','UPDATE']::text[],2,ARRAY['il_interseason_tournaments_slug_check','il_interseason_tournaments_title_check','il_interseason_tournaments_format_check','il_interseason_tournaments_distinct_finalists_check','il_interseason_tournaments_completed_check']::text[]),
    ('il_interseason_participants',ARRAY['tournament_id','player_id','initial_slot','display_name_snapshot','created_at'],ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[],1,ARRAY['il_interseason_participants_player_check','il_interseason_participants_slot_check','il_interseason_participants_name_check']::text[]),
    ('il_interseason_ties',ARRAY['tournament_id','tie_key','bracket','round_no','position_no','legs_required','source_a_kind','source_a_player_id','source_a_tie_key','source_b_kind','source_b_player_id','source_b_tie_key','special','tie_break_winner_player_id','created_at'],ARRAY['SELECT','INSERT','UPDATE']::text[],6,ARRAY['il_interseason_ties_key_check','il_interseason_ties_source_a_shape','il_interseason_ties_source_b_shape','il_interseason_ties_distinct_seeds_check','il_interseason_ties_not_self_a_check','il_interseason_ties_not_self_b_check']::text[]),
    ('il_interseason_games',ARRAY['tournament_id','tie_key','leg_number','player_a_id','player_b_id','goals_a','goals_b','status','approved_at','created_at','updated_at'],ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[],3,ARRAY['il_interseason_games_distinct_players_check','il_interseason_games_score_range_check','il_interseason_games_approval_check']::text[]),
    ('il_interseason_awards',ARRAY['tournament_id','award','player_id','awarded_at'],ARRAY['SELECT','INSERT']::text[],1,ARRAY[]::text[]),
    ('il_interseason_audit_events',ARRAY['id','tournament_id','event_kind','actor_user_id','details','created_at'],ARRAY['SELECT','INSERT']::text[],1,ARRAY[]::text[])
), table_checks AS (
 SELECT e.table_name, COALESCE(c.relkind='r' AND pg_get_userbyid(c.relowner)='postgres'
    AND c.relrowsecurity AND c.relforcerowsecurity
    AND (SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=e.columns
    AND (SELECT count(*) FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='f')=e.fk_count
    AND NOT EXISTS (SELECT 1 FROM unnest(e.named_checks) x(name) WHERE NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='c' AND k.conname=x.name))
    AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='p')
    AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND NOT k.convalidated)
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND (NOT i.indisvalid OR NOT i.indisready))
    AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid)
    AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
    AND c.relacl IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee<>c.relowner AND
      (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable OR NOT a.privilege_type=ANY(e.privileges)))
    AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated'),('supabase_auth_admin'),('service_role')) r(role_name)
      CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('TRIGGER'),('REFERENCES'),('MAINTAIN')) v(priv)
      WHERE has_table_privilege(r.role_name,c.oid,v.priv) IS DISTINCT FROM (r.role_name='service_role' AND v.priv=ANY(e.privileges)))
    AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated'),('supabase_auth_admin'),('service_role')) r(role_name)
      CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) v(priv)
      WHERE has_any_column_privilege(r.role_name,c.oid,v.priv) IS DISTINCT FROM (r.role_name='service_role' AND v.priv=ANY(e.privileges)))
    AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND a.attacl IS NOT NULL)
    ,false) AS ok
 FROM expected e LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||e.table_name)
), checks AS (
 SELECT (current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
    AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','supabase_auth_admin'))=5
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolsuper)
    AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','supabase_auth_admin') AND (rolbypassrls OR rolsuper))
    AND has_schema_privilege('service_role','public','USAGE')) AS roles_ok,
    ((SELECT count(*) FROM public.il_legacy_players)=105
    AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
    AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
    AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
    AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p ON p.id=l.id)
    AND NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players p WHERE p.id=l.player_id) AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=l.player_id))) AS catalog_ok,
    ((SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_' AND c.relkind NOT IN ('i','I'))=6
    AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')=5) AS inventory_ok,
    (EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.il_interseason_tournaments'::regclass AND a.attname='revision' AND a.attnotnull AND a.atttypid='integer'::regtype AND pg_get_expr(d.adbin,d.adrelid)='0')
    AND NOT EXISTS (SELECT 1 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum WHERE d.adrelid='public.il_interseason_tournaments'::regclass AND a.attname='status')
    AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid='public.il_interseason_tournaments'::regclass AND k.conname='il_interseason_tournaments_status_check' AND pg_get_constraintdef(k.oid) LIKE '%active%' AND pg_get_constraintdef(k.oid) LIKE '%completed%' AND pg_get_constraintdef(k.oid) NOT LIKE '%draft%')) AS tournament_shape_ok,
    (NOT EXISTS (SELECT 1 FROM public.il_interseason_tournaments) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_participants) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_ties) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_games) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_awards) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_audit_events)) AS empty_ok
)
SELECT jsonb_build_object('tables',(SELECT jsonb_object_agg(table_name,ok) FROM table_checks),'roles_ok',roles_ok,'catalog_ok',catalog_ok,'inventory_ok',inventory_ok,'tournament_shape_ok',tournament_shape_ok,'empty_ok',empty_ok,
 'all_ok',COALESCE((SELECT bool_and(ok) FROM table_checks) AND roles_ok AND catalog_ok AND inventory_ok AND tournament_shape_ok AND empty_ok,false)) AS phase5f4_postflight FROM checks
), expected(name,signature,args,result_type,volatility,language_name,body_md5,config) AS (VALUES
    ('il_interseason_publish_draw_v1','public.il_interseason_publish_draw_v1(jsonb)',ARRAY['p_payload']::text[],'uuid','v','plpgsql','19f3d881df8e919caa39822c0409fe28',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
    ('il_interseason_snapshot_v1','public.il_interseason_snapshot_v1(text)',ARRAY['p_slug']::text[],'jsonb','s','sql','db22f1fb7a2e12ae87d4e516840e48ad',ARRAY['search_path=pg_catalog, pg_temp','timezone=UTC']::text[]),
    ('il_interseason_approve_result_v1','public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','bddcef53c745e528f810fdbc6f107a72',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
    ('il_interseason_revert_result_v1','public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_reason','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','51e547d386ac92a0124a8ea1e782f94e',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
    ('il_interseason_replace_player_v1','public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_reason','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','82775c1d85982968be12b78f56537e1c',ARRAY['search_path=pg_catalog, pg_temp']::text[])
), checked AS (
 SELECT e.name, COALESCE(p.oid IS NOT NULL AND pg_get_userbyid(p.proowner)='postgres'
   AND p.prokind='f' AND NOT p.prosecdef AND NOT p.proretset AND NOT p.proleakproof AND NOT p.proisstrict
   AND p.pronargdefaults=0 AND p.provariadic=0 AND p.proargmodes IS NULL AND p.proargnames=e.args
   AND p.prorettype=to_regtype(e.result_type) AND p.provolatile::text=e.volatility
   AND (SELECT lanname FROM pg_language WHERE oid=p.prolang)=e.language_name
   AND ARRAY(SELECT lower(split_part(c,'=',1))||'='||substring(c from position('=' in c)+1) FROM unnest(p.proconfig) WITH ORDINALITY x(c,i) ORDER BY i)=e.config
   AND md5(replace(p.prosrc,chr(13)||chr(10),chr(10)))=e.body_md5
   AND p.proacl IS NOT NULL
   AND has_function_privilege('service_role',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
   AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner AND
      (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable OR a.privilege_type<>'EXECUTE'))
   AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'),false) AS ok
 FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), checks AS (
 SELECT phase5f4_postflight AS schema_postflight, (has_column_privilege('service_role','public.il_legacy_players','id','SELECT')
    AND has_column_privilege('service_role','public.player_profiles','id','SELECT')
    AND has_schema_privilege('service_role','public','USAGE')) AS catalog_read_ok FROM schema_check
)
SELECT jsonb_build_object('schema_postflight',schema_postflight,'catalog_read_ok',catalog_read_ok,
 'functions',(SELECT jsonb_object_agg(name,ok) FROM checked),
 'all_ok',COALESCE((schema_postflight->>'all_ok')::boolean AND catalog_read_ok AND (SELECT bool_and(ok) FROM checked),false)) AS phase5f5_postflight FROM checks
), baseline_actual AS (
WITH targets(dataset) AS (VALUES
  ('public.association_league_finalizations'),
  ('public.association_seed_ranks'),
  ('public.coefficient_adjustment_events'),
  ('public.coop_teams'),
  ('public.featured_matches'),
  ('public.il_legacy_players'),
  ('public.il_pending_player_request_slots'),
  ('public.il_prod_discord_allowlist_v1'),
  ('public.il_prod_discord_signup_control_v2'),
  ('public.match_result_revert_log'),
  ('public.match_unplayed_close_log'),
  ('public.matches'),
  ('public.news'),
  ('public.player_discord_link_requests'),
  ('public.player_discord_links'),
  ('public.player_emblems'),
  ('public.player_profile_creation_requests'),
  ('public.player_profiles'),
  ('public.player_replacements'),
  ('public.weekly_featured_matches'),
  ('public.coefficient_adjustments_current'),
  ('auth.users:ids'),
  ('auth.identities:binding'),
  ('storage.buckets:config'),
  ('storage.objects:stable_metadata')
), row_payload AS (
  SELECT 'public.association_league_finalizations'::text AS dataset, to_jsonb(t) AS payload FROM public.association_league_finalizations t
  UNION ALL
  SELECT 'public.association_seed_ranks'::text AS dataset, to_jsonb(t) AS payload FROM public.association_seed_ranks t
  UNION ALL
  SELECT 'public.coefficient_adjustment_events'::text AS dataset, to_jsonb(t) AS payload FROM public.coefficient_adjustment_events t
  UNION ALL
  SELECT 'public.coop_teams'::text AS dataset, to_jsonb(t) AS payload FROM public.coop_teams t
  UNION ALL
  SELECT 'public.featured_matches'::text AS dataset, to_jsonb(t) AS payload FROM public.featured_matches t
  UNION ALL
  SELECT 'public.il_legacy_players'::text AS dataset, to_jsonb(t) AS payload FROM public.il_legacy_players t
  UNION ALL
  SELECT 'public.il_pending_player_request_slots'::text AS dataset, to_jsonb(t) AS payload FROM public.il_pending_player_request_slots t
  UNION ALL
  SELECT 'public.il_prod_discord_allowlist_v1'::text AS dataset, to_jsonb(t) AS payload FROM public.il_prod_discord_allowlist_v1 t
  UNION ALL
  SELECT 'public.il_prod_discord_signup_control_v2'::text AS dataset, to_jsonb(t) AS payload FROM public.il_prod_discord_signup_control_v2 t
  UNION ALL
  SELECT 'public.match_result_revert_log'::text AS dataset, to_jsonb(t) AS payload FROM public.match_result_revert_log t
  UNION ALL
  SELECT 'public.match_unplayed_close_log'::text AS dataset, to_jsonb(t) AS payload FROM public.match_unplayed_close_log t
  UNION ALL
  SELECT 'public.matches'::text AS dataset, to_jsonb(t) AS payload FROM public.matches t
  UNION ALL
  SELECT 'public.news'::text AS dataset, to_jsonb(t) AS payload FROM public.news t
  UNION ALL
  SELECT 'public.player_discord_link_requests'::text AS dataset, to_jsonb(t) - 'discord_user_id' AS payload FROM public.player_discord_link_requests t
  UNION ALL
  SELECT 'public.player_discord_links'::text AS dataset, to_jsonb(t) AS payload FROM public.player_discord_links t
  UNION ALL
  SELECT 'public.player_emblems'::text AS dataset, to_jsonb(t) AS payload FROM public.player_emblems t
  UNION ALL
  SELECT 'public.player_profile_creation_requests'::text AS dataset, to_jsonb(t) - 'discord_user_id' AS payload FROM public.player_profile_creation_requests t
  UNION ALL
  SELECT 'public.player_profiles'::text AS dataset, to_jsonb(t) AS payload FROM public.player_profiles t
  UNION ALL
  SELECT 'public.player_replacements'::text AS dataset, to_jsonb(t) AS payload FROM public.player_replacements t
  UNION ALL
  SELECT 'public.weekly_featured_matches'::text AS dataset, to_jsonb(t) AS payload FROM public.weekly_featured_matches t
  UNION ALL
  SELECT 'public.coefficient_adjustments_current'::text AS dataset, to_jsonb(t) AS payload FROM public.coefficient_adjustments_current t
  UNION ALL
  SELECT 'auth.users:ids'::text AS dataset, jsonb_build_array(t.id) AS payload FROM auth.users t
  UNION ALL
  SELECT 'auth.identities:binding'::text AS dataset, jsonb_build_array(t.user_id,t.provider,t.provider_id) AS payload FROM auth.identities t
  UNION ALL
  SELECT 'storage.buckets:config'::text AS dataset, to_jsonb(t) - 'updated_at' AS payload FROM storage.buckets t
  UNION ALL
  SELECT 'storage.objects:stable_metadata'::text AS dataset, jsonb_build_object('id',t.id,'bucket_id',t.bucket_id,'name',t.name,'version',to_jsonb(t)->'version','metadata',to_jsonb(t)->'metadata','user_metadata',to_jsonb(t)->'user_metadata','created_at',t.created_at,'updated_at',t.updated_at) AS payload FROM storage.objects t
), digests AS (
  SELECT d.dataset, count(r.payload) AS row_count,
    encode(sha256(convert_to(COALESCE(jsonb_agg(r.payload ORDER BY r.payload::text COLLATE "C")
      FILTER (WHERE r.payload IS NOT NULL),'[]'::jsonb)::text,'UTF8')),'hex') AS sha256
  FROM targets d LEFT JOIN row_payload r USING(dataset) GROUP BY d.dataset
), match_seasons AS (
  SELECT season, count(*) AS row_count,
    encode(sha256(convert_to(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C")::text,'UTF8')),'hex') AS sha256
  FROM public.matches t GROUP BY season
), legacy AS (
  SELECT count(*) AS row_count, count(DISTINCT id) AS unique_ids,
    md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) AS registry_md5,
    count(*) FILTER (WHERE nickname_key IS DISTINCT FROM lower(normalize(btrim(nickname),NFC))) AS invalid_nickname_keys
  FROM public.il_legacy_players
), account_baseline AS (
  SELECT
    (SELECT count(*) FROM auth.users) AS auth_users,
    (SELECT count(*) FROM auth.identities) AS auth_identities,
    (SELECT count(*) FROM public.player_discord_links) AS links,
    (SELECT count(*) FROM public.player_discord_link_requests) AS link_requests,
    (SELECT count(*) FROM public.player_profile_creation_requests) AS profile_requests,
    (SELECT count(*) FROM public.player_profiles) AS dynamic_profiles,
    (SELECT count(*) FROM public.il_pending_player_request_slots) AS pending_slots,
    (SELECT count(*) FROM public.il_prod_discord_allowlist_v1) AS allowlist_rows,
    (SELECT count(*) FROM public.il_prod_discord_signup_control_v2) AS signup_control_rows,
    (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) AS public_signup_enabled,
    (SELECT count(*) FROM public.player_discord_link_requests r
      JOIN public.player_discord_links l ON l.auth_user_id=r.auth_user_id AND l.player_id=r.player_id
      JOIN public.il_legacy_players p ON p.id=l.player_id
      JOIN auth.users u ON u.id=l.auth_user_id
      JOIN auth.identities i ON i.user_id=u.id AND i.provider='discord' AND i.provider_id=l.discord_user_id
      JOIN public.il_prod_discord_allowlist_v1 a ON a.discord_user_id=l.discord_user_id
      WHERE p.id='andrew-sm' AND p.nickname='Andrew_SM' AND r.status='approved'
        AND r.decided_at IS NOT NULL AND r.decision_reason IS NULL
        AND l.discord_user_id ~ '^[0-9]{17,20}$'
        AND (i.identity_data IS NULL OR jsonb_typeof(i.identity_data) IN ('object','null'))
        AND (NOT COALESCE(i.identity_data ? 'provider_id',false) OR i.identity_data->'provider_id'=to_jsonb(l.discord_user_id))
        AND (NOT COALESCE(i.identity_data ? 'sub',false) OR i.identity_data->'sub'=to_jsonb(l.discord_user_id))
    ) AS verified_existing_binding
), sequence_state AS (
  SELECT 'public.association_seed_ranks_id_seq'::text AS name,last_value::text,is_called FROM public.association_seed_ranks_id_seq
  UNION ALL SELECT 'public.coefficient_adjustment_events_id_seq',last_value::text,is_called FROM public.coefficient_adjustment_events_id_seq
  UNION ALL SELECT 'public.weekly_featured_matches_id_seq',last_value::text,is_called FROM public.weekly_featured_matches_id_seq
), sections AS (
  SELECT '00_environment'::text AS section,'environment'::text AS object_key,
    jsonb_build_object('captured_at',statement_timestamp(),'database',current_database(),
      'current_user',current_user,'server_version',current_setting('server_version'),
      'expected_environment',current_user='postgres' AND current_setting('server_version_num')::int/10000=17,
      'timezone',current_setting('TimeZone'),'datestyle',current_setting('DateStyle'),
      'intervalstyle',current_setting('IntervalStyle'),'extra_float_digits',current_setting('extra_float_digits'),
      'server_encoding',current_setting('server_encoding'),'hash_version','sha256-jsonb-array-c-v1',
      'datasets',(SELECT count(*) FROM targets)) AS evidence
  UNION ALL SELECT '01_data_digest',d.dataset,jsonb_build_object('row_count',d.row_count,'sha256',d.sha256) FROM digests d
  UNION ALL SELECT '02_matches_by_season',m.season::text,jsonb_build_object('row_count',m.row_count,'sha256',m.sha256) FROM match_seasons m
  UNION ALL SELECT '03_legacy_check','legacy_registry',to_jsonb(l)||jsonb_build_object('expected_md5','1878d40a25fa21a10055cb7fb4ac0aea','exact_match',COALESCE(l.row_count=105 AND l.unique_ids=105 AND l.invalid_nickname_keys=0 AND l.registry_md5='1878d40a25fa21a10055cb7fb4ac0aea',false)) FROM legacy l
  UNION ALL SELECT '04_account_check','account_baseline',to_jsonb(a)||jsonb_build_object('exact_match',COALESCE(a.auth_users=1 AND a.auth_identities=1 AND a.links=1 AND a.link_requests=1 AND a.profile_requests=0 AND a.dynamic_profiles=0 AND a.pending_slots=0 AND a.allowlist_rows=1 AND a.signup_control_rows=1 AND a.public_signup_enabled IS FALSE AND a.verified_existing_binding=1,false)) FROM account_baseline a
  UNION ALL SELECT '05_storage_counts',b.id,jsonb_build_object('object_count',count(o.id),'public',b.public) FROM storage.buckets b LEFT JOIN storage.objects o ON o.bucket_id=b.id GROUP BY b.id,b.public
  UNION ALL SELECT '06_sequences',s.name,jsonb_build_object('last_value',s.last_value,'is_called',s.is_called,'max',p.seqmax::text,'min',p.seqmin::text,'increment',p.seqincrement::text,'start',p.seqstart::text,'cache',p.seqcache::text,'cycle',p.seqcycle) FROM sequence_state s JOIN pg_catalog.pg_sequence p ON p.seqrelid=to_regclass(s.name)
)
SELECT section,object_key,evidence,count(*) OVER () AS total_result_rows
FROM sections ORDER BY section,object_key COLLATE "C"
), baseline_expected(section, object_key, evidence) AS (VALUES
    ('01_data_digest', 'auth.identities:binding', '{"sha256":"3ba4d1bbfcf699567a97c10a46e005df981ab3c18462191adb24294d364e5c29","row_count":1}'::jsonb),
    ('01_data_digest', 'auth.users:ids', '{"sha256":"981a0eb001c277c8a6e216b9d498406fe6b33f047cbc21920a22a5101c895c72","row_count":1}'::jsonb),
    ('01_data_digest', 'public.association_league_finalizations', '{"sha256":"8fdd04400213a82757c6f3051b3319db9038f3747fe7fe9014f5b9fb59c03fef","row_count":1}'::jsonb),
    ('01_data_digest', 'public.association_seed_ranks', '{"sha256":"2a239a58740a3e16479658a0c17e537c984c95c2badf95ddb03235ba94a11290","row_count":48}'::jsonb),
    ('01_data_digest', 'public.coefficient_adjustment_events', '{"sha256":"60e411b70b26395b9e68de182a9fac908b2c8c57ee144c1bebf55b12f826c21e","row_count":10}'::jsonb),
    ('01_data_digest', 'public.coefficient_adjustments_current', '{"sha256":"4640a661ad6c79036d603440151b13ebd79a96e80cfea78e183174bdca7afc09","row_count":9}'::jsonb),
    ('01_data_digest', 'public.coop_teams', '{"sha256":"d0408a7c95fbbd689db7237d5195a8a2efa12a5f26a56289e722dd740e8a7240","row_count":16}'::jsonb),
    ('01_data_digest', 'public.featured_matches', '{"sha256":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","row_count":0}'::jsonb),
    ('01_data_digest', 'public.il_legacy_players', '{"sha256":"330efb18747b0cb60ae98fe513ad17d6d6b5e3b9bc441beae501cd39ec6cfe90","row_count":105}'::jsonb),
    ('01_data_digest', 'public.il_pending_player_request_slots', '{"sha256":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","row_count":0}'::jsonb),
    ('01_data_digest', 'public.il_prod_discord_allowlist_v1', '{"sha256":"d3263122ac6ae7008de1fe08c1405a98980157e33f661941bbd3f5e05d94763d","row_count":1}'::jsonb),
    ('01_data_digest', 'public.il_prod_discord_signup_control_v2', '{"sha256":"9b933ce168b2aced5b75ccee6e6caee4647aee6aad73c923a3e6f1fa69114bb9","row_count":1}'::jsonb),
    ('01_data_digest', 'public.match_result_revert_log', '{"sha256":"3318271e14b67041b15373f9e6b6cd77bfce04a3a8b225985e4281857738011e","row_count":17}'::jsonb),
    ('01_data_digest', 'public.match_unplayed_close_log', '{"sha256":"47b4ce83e64ab0ab24e750d3323b1bf74c363baba2f2a50d1df83ad887dccd37","row_count":34}'::jsonb),
    ('01_data_digest', 'public.matches', '{"sha256":"4337f914d27535b4e4770bb3b5af734b8e0a1fa70193d927a66e28aac51ffbcb","row_count":4301}'::jsonb),
    ('01_data_digest', 'public.news', '{"sha256":"765085d92dcc484b91090e2d3a65b19ed4bc38c6cfc3f16708c2f7a78813a3ca","row_count":3}'::jsonb),
    ('01_data_digest', 'public.player_discord_link_requests', '{"sha256":"e9e50965fc252c9c95335487f47ff0b89552d699f50f037a312c1e7eb4c5ef2d","row_count":1}'::jsonb),
    ('01_data_digest', 'public.player_discord_links', '{"sha256":"66f552659c9a58eddbdd8dc387658dfea901fe853de8e68d56f2cddadea70836","row_count":1}'::jsonb),
    ('01_data_digest', 'public.player_emblems', '{"sha256":"3d4110c7b18c067e4789a75ac7e9da946a4fcd570c7db8f165088914d5b2f77c","row_count":43}'::jsonb),
    ('01_data_digest', 'public.player_profile_creation_requests', '{"sha256":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","row_count":0}'::jsonb),
    ('01_data_digest', 'public.player_profiles', '{"sha256":"4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945","row_count":0}'::jsonb),
    ('01_data_digest', 'public.player_replacements', '{"sha256":"60ff99fa833e4da44e9aadae975d266913ae1fce62dd44464eeb9aae9090cde9","row_count":3}'::jsonb),
    ('01_data_digest', 'public.weekly_featured_matches', '{"sha256":"b42005992afe50371830279f53712ed4c0b25105210830c0049fa1059ad8afd4","row_count":5}'::jsonb),
    ('01_data_digest', 'storage.buckets:config', '{"sha256":"f48b47eed1925aa3bc954f3263153b68a11981a7f419ca8d0ef20611c5ff0231","row_count":2}'::jsonb),
    ('01_data_digest', 'storage.objects:stable_metadata', '{"sha256":"36ce6810b867fb6f6e88d9c23a093e99ab992c77485c46f0e4df863e0d2fca94","row_count":49}'::jsonb),
    ('02_matches_by_season', '1', '{"sha256":"794d4d17c85082bb9279dfc346f5c98910e660080207c69a3eec0e3e8ac3e62e","row_count":1220}'::jsonb),
    ('02_matches_by_season', '2', '{"sha256":"35fc6952a4ce062267e9c58f6c1455ea9d6a0249b6c6ff3b39f1e8ea50a92243","row_count":1618}'::jsonb),
    ('02_matches_by_season', '3', '{"sha256":"8bc69aae2cf707f653962620b23cc138d71f2671b96e8c36d648bdf49b009508","row_count":1463}'::jsonb),
    ('03_legacy_check', 'legacy_registry', '{"row_count":105,"unique_ids":105,"exact_match":true,"expected_md5":"1878d40a25fa21a10055cb7fb4ac0aea","registry_md5":"1878d40a25fa21a10055cb7fb4ac0aea","invalid_nickname_keys":0}'::jsonb),
    ('04_account_check', 'account_baseline', '{"links":1,"auth_users":1,"exact_match":true,"link_requests":1,"pending_slots":0,"allowlist_rows":1,"auth_identities":1,"dynamic_profiles":0,"profile_requests":0,"signup_control_rows":1,"public_signup_enabled":false,"verified_existing_binding":1}'::jsonb),
    ('05_storage_counts', 'news-images', '{"public":true,"object_count":6}'::jsonb),
    ('05_storage_counts', 'player-emblems', '{"public":true,"object_count":43}'::jsonb),
    ('06_sequences', 'public.association_seed_ranks_id_seq', '{"max":"9223372036854775807","min":"1","cache":"1","cycle":false,"start":"1","increment":"1","is_called":true,"last_value":"48"}'::jsonb),
    ('06_sequences', 'public.coefficient_adjustment_events_id_seq', '{"max":"9223372036854775807","min":"1","cache":"1","cycle":false,"start":"1","increment":"1","is_called":true,"last_value":"10"}'::jsonb),
    ('06_sequences', 'public.weekly_featured_matches_id_seq', '{"max":"9223372036854775807","min":"1","cache":"1","cycle":false,"start":"1","increment":"1","is_called":true,"last_value":"38"}'::jsonb)
), baseline_diff AS (
    SELECT COALESCE(e.section,a.section) AS section, COALESCE(e.object_key,a.object_key) AS object_key
    FROM baseline_expected e FULL JOIN (SELECT * FROM baseline_actual WHERE section <> '00_environment') a
      ON e.section=a.section AND e.object_key=a.object_key
    WHERE e.evidence IS DISTINCT FROM a.evidence OR e.section IS NULL OR a.section IS NULL
), baseline_status AS (
    SELECT (SELECT count(*) FROM baseline_actual)=36
        AND (SELECT count(*) FROM baseline_expected)=35
        AND NOT EXISTS (SELECT 1 FROM baseline_diff)
        AND EXISTS (SELECT 1 FROM baseline_actual WHERE section='00_environment' AND object_key='environment'
          AND evidence @> '{"database":"postgres","expected_environment":true,"hash_version":"sha256-jsonb-array-c-v1","timezone":"UTC","datestyle":"ISO, MDY","intervalstyle":"postgres","extra_float_digits":"0","server_encoding":"UTF8","datasets":25}'::jsonb)
        AS ok
), account_contract_expected(signature,args,result_type) AS (VALUES
    ('public.il_verified_request_discord_v53(uuid,text)', ARRAY['p_user','p_expected']::text[], 'text'),
    ('public.il_guard_pending_player_request_slot()', ARRAY[]::text[], 'trigger'),
    ('public.admin_approve_new_player_profile_v53(uuid,text,text[],text[])', ARRAY['p_request_id','p_expected_discord_id','p_legacy_ids','p_legacy_nicknames']::text[], 'text'),
    ('public.admin_decide_player_discord_link_v53(uuid,text,text,text,text)', ARRAY['p_request_id','p_action','p_reason','p_expected_discord_id','p_expected_player_id']::text[], 'text')
), account_contracts AS (
    SELECT count(*)=4 AND COALESCE(bool_and(COALESCE(p.oid IS NOT NULL
        AND p.prokind='f' AND NOT p.proretset AND p.pronargdefaults=0 AND p.provariadic=0 AND p.proargmodes IS NULL
        AND COALESCE(p.proargnames,ARRAY[]::text[])=e.args AND p.prorettype=to_regtype(e.result_type),false)),false) AS ok
    FROM account_contract_expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
), inventory AS (
    SELECT COALESCE(
        (SELECT array_agg(c.relname::text ORDER BY c.relname::text COLLATE "C") FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f'))
        = ARRAY['association_league_finalizations', 'association_seed_ranks', 'association_seed_ranks_id_seq', 'coefficient_adjustment_events', 'coefficient_adjustment_events_id_seq', 'coefficient_adjustments_current', 'coop_teams', 'featured_matches', 'il_interseason_audit_events', 'il_interseason_awards', 'il_interseason_games', 'il_interseason_participants', 'il_interseason_ties', 'il_interseason_tournaments', 'il_legacy_players', 'il_pending_player_request_slots', 'il_prod_discord_allowlist_v1', 'il_prod_discord_signup_control_v2', 'match_result_revert_log', 'match_unplayed_close_log', 'matches', 'news', 'player_discord_link_requests', 'player_discord_links', 'player_emblems', 'player_profile_creation_requests', 'player_profiles', 'player_replacements', 'weekly_featured_matches', 'weekly_featured_matches_id_seq']::text[]
        AND (SELECT array_agg(p.proname::text ORDER BY p.proname::text COLLATE "C") FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')
        = ARRAY['admin_approve_new_player_profile', 'admin_approve_new_player_profile_v53', 'admin_close_match_unplayed', 'admin_decide_player_discord_link', 'admin_decide_player_discord_link_v53', 'admin_restore_match_result_atomic', 'admin_restore_match_unplayed', 'close_superseded_match_result_snapshot', 'finalize_unplayed_close_on_result', 'guard_closed_unplayed_late_result', 'il_guard_pending_player_request_slot', 'il_interseason_approve_result_v1', 'il_interseason_publish_draw_v1', 'il_interseason_replace_player_v1', 'il_interseason_revert_result_v1', 'il_interseason_snapshot_v1', 'il_prod_before_user_created_allowlist_v1', 'il_prod_before_user_created_discord_v2', 'il_reject_legacy_profile_collision', 'il_validate_discord_link_target', 'il_verified_request_discord_v53', 'protect_association_league_finalization', 'replace_player_in_division', 'replace_player_in_season', 'revert_player_replacement', 'rls_auto_enable', 'set_weekly_featured_match', 'set_weekly_featured_pair', 'sync_division_cup_winner']::text[]
        AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND (NOT c.relrowsecurity OR c.relforcerowsecurity IS DISTINCT FROM (left(c.relname,15)='il_interseason_')))
        AND (SELECT count(*) FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')=9
        AND NOT EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND p.polcmd<>'r')
        AND EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass('public.coefficient_adjustments_current') AND relkind='v' AND 'security_invoker=true'=ANY(reloptions))
        AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN (VALUES ('anon'),('authenticated')) r(role_name) CROSS JOIN (VALUES ('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('TRIGGER'),('REFERENCES'),('MAINTAIN')) v(priv) WHERE n.nspname='public' AND c.relkind='r' AND has_table_privilege(r.role_name,c.oid,v.priv))
        AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN (VALUES ('anon'),('authenticated')) r(role_name) CROSS JOIN (VALUES ('INSERT'),('UPDATE'),('REFERENCES')) v(priv) WHERE n.nspname='public' AND c.relkind='r' AND has_any_column_privilege(r.role_name,c.oid,v.priv))
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='EXECUTE')
        ,false) AS ok
)
SELECT jsonb_build_object(
    'stage','5F1-5F5 installed, before activation',
    'read_only',current_setting('transaction_read_only'),
    'security_remaining',security_remaining.phase5f1_postflight,
    'account_schema',account_schema.phase5f2_postflight,
    'account_routines',account_routines.phase5f3_postflight,
    'interseason',interseason.phase5f5_postflight,
    'account_contract_ok',account_contracts.ok,
    'inventory_ok',inventory.ok,
    'baseline_ok',baseline_status.ok,
    'baseline_mismatch_keys',COALESCE((SELECT jsonb_agg(jsonb_build_array(section,object_key) ORDER BY section,object_key COLLATE "C") FROM baseline_diff),'[]'::jsonb),
    'all_ok',COALESCE(current_setting('transaction_read_only')='on'
        AND (security_remaining.phase5f1_postflight->>'all_ok')::boolean
        AND (account_schema.phase5f2_postflight->>'all_ok')::boolean
        AND (account_routines.phase5f3_postflight->>'all_ok')::boolean
        AND (interseason.phase5f5_postflight->>'all_ok')::boolean
        AND account_contracts.ok AND inventory.ok AND baseline_status.ok,false)
) AS phase5f7_final_postflight
FROM security_remaining,account_schema,account_routines,interseason,account_contracts,inventory,baseline_status;
ROLLBACK;
