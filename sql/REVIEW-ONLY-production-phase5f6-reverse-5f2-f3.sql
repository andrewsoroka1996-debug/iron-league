-- REVIEW ONLY | Phase 5F6C | reverse 5F2+5F3 account migration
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
-- Reverse 5F4+5F5 first if installed. Auth and application write gates must be closed externally.
-- Managed auth lock permission failure is STOP, never change privileges to bypass it.
LOCK TABLE auth.users, auth.identities IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.il_legacy_players, public.il_pending_player_request_slots, public.il_prod_discord_allowlist_v1, public.il_prod_discord_signup_control_v2, public.player_discord_link_requests, public.player_discord_links, public.player_profile_creation_requests, public.player_profiles IN ACCESS EXCLUSIVE MODE;
DO $later_state$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_') OR
     EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_') THEN
    RAISE EXCEPTION 'STOP: later migration exists';
  END IF;
END; $later_state$;
DO $reverse23_schema_preflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f2_postflight INTO v_result FROM (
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
  ) q;
  IF (v_result->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: reverse23_schema_preflight failed: %', v_result;
  END IF;
END; $reverse23_schema_preflight$;
DO $phase5f3_postflight$
DECLARE v_check jsonb;
BEGIN
  SELECT q.phase5f3_postflight INTO v_check FROM (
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
  ) q;
  IF (v_check->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Phase 5F3 postflight failed: %', v_check;
  END IF;
END; $phase5f3_postflight$;

DO $account_hash_before$
DECLARE actual text;
BEGIN
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_legacy_players t) q;
  IF actual IS DISTINCT FROM '330efb18747b0cb60ae98fe513ad17d6d6b5e3b9bc441beae501cd39ec6cfe90' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_legacy_players'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_pending_player_request_slots t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_pending_player_request_slots'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_prod_discord_allowlist_v1 t) q;
  IF actual IS DISTINCT FROM 'd3263122ac6ae7008de1fe08c1405a98980157e33f661941bbd3f5e05d94763d' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_prod_discord_allowlist_v1'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_prod_discord_signup_control_v2 t) q;
  IF actual IS DISTINCT FROM '9b933ce168b2aced5b75ccee6e6caee4647aee6aad73c923a3e6f1fa69114bb9' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_prod_discord_signup_control_v2'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) - 'discord_user_id' AS p FROM public.player_discord_link_requests t) q;
  IF actual IS DISTINCT FROM 'e9e50965fc252c9c95335487f47ff0b89552d699f50f037a312c1e7eb4c5ef2d' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_discord_link_requests'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.player_discord_links t) q;
  IF actual IS DISTINCT FROM '66f552659c9a58eddbdd8dc387658dfea901fe853de8e68d56f2cddadea70836' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_discord_links'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) - 'discord_user_id' AS p FROM public.player_profile_creation_requests t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_profile_creation_requests'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.player_profiles t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_profiles'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT jsonb_build_array(t.id) AS p FROM auth.users t) q;
  IF actual IS DISTINCT FROM '981a0eb001c277c8a6e216b9d498406fe6b33f047cbc21920a22a5101c895c72' THEN RAISE EXCEPTION 'STOP: account baseline drift: auth.users:ids'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT jsonb_build_array(t.user_id,t.provider,t.provider_id) AS p FROM auth.identities t) q;
  IF actual IS DISTINCT FROM '3ba4d1bbfcf699567a97c10a46e005df981ab3c18462191adb24294d364e5c29' THEN RAISE EXCEPTION 'STOP: account baseline drift: auth.identities:binding'; END IF;
END; $account_hash_before$;
-- Original guard restored in-place; existing trigger OIDs remain. No request data deleted.
-- Re-enabling old RPCs and removing provenance columns requires explicit security approval.
DO $security_regression$ BEGIN
  RAISE EXCEPTION 'STOP: separate owner decision required for old RPCs and constraints';
END; $security_regression$;
CREATE OR REPLACE FUNCTION public.il_guard_pending_player_request_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_kind text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' THEN
    RAISE EXCEPTION 'Unexpected request schema';
  END IF;
  IF TG_TABLE_NAME = 'player_discord_link_requests' THEN
    v_kind := 'link';
  ELSIF TG_TABLE_NAME = 'player_profile_creation_requests' THEN
    v_kind := 'profile';
  ELSE
    RAISE EXCEPTION 'Unexpected request table';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      INSERT INTO public.il_pending_player_request_slots(auth_user_id,request_kind,request_id)
        VALUES (NEW.auth_user_id,v_kind,NEW.id);
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Applicant and request ID are immutable';
    END IF;
    IF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
      DELETE FROM public.il_pending_player_request_slots s
        WHERE s.auth_user_id=OLD.auth_user_id
          AND s.request_kind=v_kind AND s.request_id=OLD.id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Pending request slot missing';
      END IF;
    ELSIF OLD.status <> 'pending' AND NEW.status = 'pending' THEN
      RAISE EXCEPTION 'Decided request cannot be reopened';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 'pending' THEN
      DELETE FROM public.il_pending_player_request_slots s
        WHERE s.auth_user_id=OLD.auth_user_id
          AND s.request_kind=v_kind AND s.request_id=OLD.id;
    END IF;
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Unsupported request operation';
END;
$function$;
DROP FUNCTION public.admin_approve_new_player_profile_v53(uuid,text,text[],text[]) RESTRICT;
DROP FUNCTION public.admin_decide_player_discord_link_v53(uuid,text,text,text,text) RESTRICT;
DROP FUNCTION public.il_verified_request_discord_v53(uuid,text) RESTRICT;
DROP INDEX public.il_link_request_user_created RESTRICT;
DROP INDEX public.il_profile_request_user_created RESTRICT;
ALTER TABLE public.player_profiles DROP CONSTRAINT il_player_profile_no_double_spaces RESTRICT;
ALTER TABLE public.player_profile_creation_requests DROP CONSTRAINT il_profile_request_no_double_spaces RESTRICT;
ALTER TABLE public.player_discord_link_requests DROP CONSTRAINT player_discord_link_requests_discord_user_id_check RESTRICT;
ALTER TABLE public.player_profile_creation_requests DROP CONSTRAINT player_profile_creation_requests_discord_user_id_check RESTRICT;
ALTER TABLE public.player_discord_link_requests DROP CONSTRAINT link_decision_consistency RESTRICT,
  ADD CONSTRAINT link_decision_consistency CHECK ((((status = 'pending'::text) AND (decided_at IS NULL) AND (decision_reason IS NULL)) OR ((status = 'approved'::text) AND (decided_at IS NOT NULL) AND (decision_reason IS NULL)) OR ((status = 'rejected'::text) AND (decided_at IS NOT NULL) AND ((char_length(decision_reason) >= 5) AND (char_length(decision_reason) <= 500)))));
ALTER TABLE public.player_profile_creation_requests DROP CONSTRAINT profile_request_decision_consistency RESTRICT,
  ADD CONSTRAINT profile_request_decision_consistency CHECK ((((status = 'pending'::text) AND (decided_at IS NULL) AND (decision_reason IS NULL) AND (approved_player_id IS NULL)) OR ((status = 'approved'::text) AND (decided_at IS NOT NULL) AND (decision_reason IS NULL) AND (approved_player_id IS NOT NULL)) OR ((status = 'rejected'::text) AND (decided_at IS NOT NULL) AND ((char_length(decision_reason) >= 5) AND (char_length(decision_reason) <= 500)) AND (approved_player_id IS NULL))));
ALTER TABLE public.player_discord_links DROP CONSTRAINT player_discord_links_discord_user_id_check RESTRICT,
  ADD CONSTRAINT player_discord_links_discord_user_id_check CHECK ((discord_user_id ~ '^[0-9]{15,22}$'::text));
ALTER TABLE public.player_discord_link_requests DROP COLUMN discord_user_id RESTRICT;
ALTER TABLE public.player_profile_creation_requests DROP COLUMN discord_user_id RESTRICT;
GRANT EXECUTE ON FUNCTION public.admin_approve_new_player_profile(uuid,text,text[],text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_decide_player_discord_link(uuid,text,text) TO service_role;
DO $reverse23_schema_postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f2_preflight INTO v_result FROM (
WITH expected(table_name, columns, constraints, indexes) AS (VALUES
    ('player_discord_link_requests', '[{"type": "uuid", "column": "id", "default": "gen_random_uuid()", "not_null": true}, {"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "player_id", "default": null, "not_null": true}, {"type": "text", "column": "status", "default": "''pending''::text", "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}, {"type": "timestamp with time zone", "column": "decided_at", "default": null, "not_null": false}, {"type": "text", "column": "decision_reason", "default": null, "not_null": false}]'::jsonb, ARRAY['link_decision_consistency', 'player_discord_link_requests_auth_user_id_fkey', 'player_discord_link_requests_pkey', 'player_discord_link_requests_player_id_check', 'player_discord_link_requests_status_check'], ARRAY['link_requests_admin_queue', 'one_pending_link_request_per_auth_user', 'player_discord_link_requests_pkey']),
    ('player_profile_creation_requests', '[{"type": "uuid", "column": "id", "default": "gen_random_uuid()", "not_null": true}, {"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "desired_nickname", "default": null, "not_null": true}, {"type": "text", "column": "note", "default": "''''::text", "not_null": true}, {"type": "text", "column": "status", "default": "''pending''::text", "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}, {"type": "timestamp with time zone", "column": "decided_at", "default": null, "not_null": false}, {"type": "text", "column": "decision_reason", "default": null, "not_null": false}, {"type": "text", "column": "approved_player_id", "default": null, "not_null": false}]'::jsonb, ARRAY['player_profile_creation_requests_approved_player_id_fkey', 'player_profile_creation_requests_approved_player_id_key', 'player_profile_creation_requests_auth_user_id_fkey', 'player_profile_creation_requests_desired_nickname_check', 'player_profile_creation_requests_note_check', 'player_profile_creation_requests_pkey', 'player_profile_creation_requests_status_check', 'profile_request_decision_consistency'], ARRAY['one_pending_profile_request_per_auth_user', 'player_profile_creation_requests_approved_player_id_key', 'player_profile_creation_requests_pkey', 'profile_requests_admin_queue']),
    ('player_discord_links', '[{"type": "uuid", "column": "auth_user_id", "default": null, "not_null": true}, {"type": "text", "column": "player_id", "default": null, "not_null": true}, {"type": "text", "column": "discord_user_id", "default": null, "not_null": true}, {"type": "timestamp with time zone", "column": "created_at", "default": "now()", "not_null": true}]'::jsonb, ARRAY['player_discord_links_auth_user_id_fkey', 'player_discord_links_discord_user_id_check', 'player_discord_links_discord_user_id_key', 'player_discord_links_pkey', 'player_discord_links_player_id_key'], ARRAY['player_discord_links_discord_user_id_key', 'player_discord_links_pkey', 'player_discord_links_player_id_key'])
), expected_checks(table_name, constraint_name, definition) AS (VALUES
    ('player_discord_link_requests', 'link_decision_consistency', 'CHECK ((((status = ''pending''::text) AND (decided_at IS NULL) AND (decision_reason IS NULL)) OR ((status = ''approved''::text) AND (decided_at IS NOT NULL) AND (decision_reason IS NULL)) OR ((status = ''rejected''::text) AND (decided_at IS NOT NULL) AND ((char_length(decision_reason) >= 5) AND (char_length(decision_reason) <= 500)))))'),
    ('player_discord_link_requests', 'player_discord_link_requests_player_id_check', 'CHECK (((char_length(player_id) >= 1) AND (char_length(player_id) <= 128)))'),
    ('player_discord_link_requests', 'player_discord_link_requests_status_check', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text])))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_desired_nickname_check', 'CHECK ((((char_length(desired_nickname) >= 3) AND (char_length(desired_nickname) <= 32)) AND (desired_nickname = btrim(desired_nickname)) AND (desired_nickname = NORMALIZE(desired_nickname, NFC)) AND (desired_nickname ~ ''^[[:alnum:]_. -]+$''::text)))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_note_check', 'CHECK ((char_length(note) <= 500))'),
    ('player_profile_creation_requests', 'player_profile_creation_requests_status_check', 'CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text])))'),
    ('player_profile_creation_requests', 'profile_request_decision_consistency', 'CHECK ((((status = ''pending''::text) AND (decided_at IS NULL) AND (decision_reason IS NULL) AND (approved_player_id IS NULL)) OR ((status = ''approved''::text) AND (decided_at IS NOT NULL) AND (decision_reason IS NULL) AND (approved_player_id IS NOT NULL)) OR ((status = ''rejected''::text) AND (decided_at IS NOT NULL) AND ((char_length(decision_reason) >= 5) AND (char_length(decision_reason) <= 500)) AND (approved_player_id IS NULL))))'),
    ('player_discord_links', 'player_discord_links_discord_user_id_check', 'CHECK ((discord_user_id ~ ''^[0-9]{15,22}$''::text))')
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
    )=1 AS ok
), additional AS (
 SELECT (SELECT md5(replace(prosrc,chr(13)||chr(10),chr(10))) FROM pg_proc WHERE oid=to_regprocedure('public.il_guard_pending_player_request_slot()'))='b3d70c83434b5e477fb93d2e8e9d1db5'
 AND to_regclass('public.il_link_request_user_created') IS NULL AND to_regclass('public.il_profile_request_user_created') IS NULL
 AND to_regprocedure('public.il_verified_request_discord_v53(uuid,text)') IS NULL AS ok
)
SELECT jsonb_build_object('schema_checks',(SELECT jsonb_object_agg(table_name,ok) FROM structural),
 'guard_ok',(SELECT ok FROM guard_checks),'baseline_ok',(SELECT ok FROM baseline),'additional_ok',(SELECT ok FROM additional),
 'all_ok',COALESCE((SELECT bool_and(ok) FROM structural) AND (SELECT ok FROM guard_checks) AND (SELECT ok FROM baseline) AND (SELECT ok FROM additional),false)) AS phase5f2_preflight
  ) q;
  IF (v_result->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: reverse23_schema_postflight failed: %', v_result;
  END IF;
END; $reverse23_schema_postflight$;
DO $phase5f3_preflight$
DECLARE v_check jsonb;
BEGIN
  SELECT q.phase5f3_preflight INTO v_check FROM (
    WITH expected(name, signature, body_md5, config, definer, service_exec) AS (VALUES
        ('admin_approve_new_player_profile', 'public.admin_approve_new_player_profile(uuid,text,text[],text[])', '90def8d7e585b1ff5e44e8539fa1e2e0', 'search_path=""', true, true),
        ('admin_decide_player_discord_link', 'public.admin_decide_player_discord_link(uuid,text,text)', 'c0d36385a85f794b3e2e69dbf76557ef', 'search_path=""', true, true),
        ('il_guard_pending_player_request_slot', 'public.il_guard_pending_player_request_slot()', 'b3d70c83434b5e477fb93d2e8e9d1db5', 'search_path=""', true, false),
        ('il_reject_legacy_profile_collision', 'public.il_reject_legacy_profile_collision()', '7ad2f09aebe753b17b132992f1f64c6e', 'search_path=""', true, false),
        ('il_validate_discord_link_target', 'public.il_validate_discord_link_target()', '0b991fef9950ba2c2efdd344c59953ad', 'search_path=""', true, false)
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
        (SELECT count(*) FROM pg_constraint WHERE conrelid='public.player_profiles'::regclass AND conname='il_player_profile_no_double_spaces')=0
        AS ok
    )
    SELECT jsonb_build_object('routine_checks',(SELECT jsonb_object_agg(name,ok) FROM checked),
      'inventory_ok',(SELECT ok FROM inventory),'triggers_ok',(SELECT ok FROM guards),'profile_ok',(SELECT ok FROM profile),
      'all_ok',COALESCE((SELECT bool_and(ok) FROM checked) AND (SELECT ok FROM inventory) AND (SELECT ok FROM guards) AND (SELECT ok FROM profile),false)) AS phase5f3_preflight
  ) q;
  IF (v_check->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Phase 5F3 preflight failed: %', v_check;
  END IF;
END; $phase5f3_preflight$;

DO $account_hash_after$
DECLARE actual text;
BEGIN
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_legacy_players t) q;
  IF actual IS DISTINCT FROM '330efb18747b0cb60ae98fe513ad17d6d6b5e3b9bc441beae501cd39ec6cfe90' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_legacy_players'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_pending_player_request_slots t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_pending_player_request_slots'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_prod_discord_allowlist_v1 t) q;
  IF actual IS DISTINCT FROM 'd3263122ac6ae7008de1fe08c1405a98980157e33f661941bbd3f5e05d94763d' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_prod_discord_allowlist_v1'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.il_prod_discord_signup_control_v2 t) q;
  IF actual IS DISTINCT FROM '9b933ce168b2aced5b75ccee6e6caee4647aee6aad73c923a3e6f1fa69114bb9' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.il_prod_discord_signup_control_v2'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) - 'discord_user_id' AS p FROM public.player_discord_link_requests t) q;
  IF actual IS DISTINCT FROM 'e9e50965fc252c9c95335487f47ff0b89552d699f50f037a312c1e7eb4c5ef2d' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_discord_link_requests'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.player_discord_links t) q;
  IF actual IS DISTINCT FROM '66f552659c9a58eddbdd8dc387658dfea901fe853de8e68d56f2cddadea70836' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_discord_links'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) - 'discord_user_id' AS p FROM public.player_profile_creation_requests t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_profile_creation_requests'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT to_jsonb(t) AS p FROM public.player_profiles t) q;
  IF actual IS DISTINCT FROM '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' THEN RAISE EXCEPTION 'STOP: account baseline drift: public.player_profiles'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT jsonb_build_array(t.id) AS p FROM auth.users t) q;
  IF actual IS DISTINCT FROM '981a0eb001c277c8a6e216b9d498406fe6b33f047cbc21920a22a5101c895c72' THEN RAISE EXCEPTION 'STOP: account baseline drift: auth.users:ids'; END IF;
  SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(p ORDER BY p::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') INTO actual
  FROM (SELECT jsonb_build_array(t.user_id,t.provider,t.provider_id) AS p FROM auth.identities t) q;
  IF actual IS DISTINCT FROM '3ba4d1bbfcf699567a97c10a46e005df981ab3c18462191adb24294d364e5c29' THEN RAISE EXCEPTION 'STOP: account baseline drift: auth.identities:binding'; END IF;
END; $account_hash_after$;
ROLLBACK;
