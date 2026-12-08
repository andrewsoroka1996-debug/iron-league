-- REVIEW ONLY. Combined Phase 5F2 + 5F3; no execution before Phase 9.
-- Do not remove blocker, execute selections, or run against Production.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: combined Phase 5F2 + 5F3 not authorized for execution';
END; $review_only$;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, pg_temp;
-- Hold relevant public tables stable through backfill and the later 5F3 RPC upgrade.
LOCK TABLE public.il_legacy_players, public.il_pending_player_request_slots,
  public.il_prod_discord_allowlist_v1, public.il_prod_discord_signup_control_v2,
  public.player_profiles IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.player_discord_link_requests, public.player_profile_creation_requests,
  public.player_discord_links IN ACCESS EXCLUSIVE MODE;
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

DO $migration$
DECLARE
  v_check jsonb;
  v_before jsonb;
  v_after jsonb;
  v_rows bigint;
BEGIN
  SELECT q.phase5f2_preflight INTO v_check FROM (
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
  IF (v_check->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Phase 5F2 preflight failed: %',v_check;
  END IF;
  v_before := jsonb_build_object(
    'il_legacy_players', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_legacy_players t),
    'il_pending_player_request_slots', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_pending_player_request_slots t),
    'il_prod_discord_allowlist_v1', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_prod_discord_allowlist_v1 t),
    'il_prod_discord_signup_control_v2', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_prod_discord_signup_control_v2 t),
    'player_discord_link_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_discord_link_requests t),
    'player_discord_links', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_discord_links t),
    'player_profile_creation_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_profile_creation_requests t),
    'player_profiles', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_profiles t),
    'auth_users', (SELECT jsonb_agg(id ORDER BY id) FROM auth.users),
    'auth_identities', (SELECT jsonb_agg(jsonb_build_array(user_id,provider,provider_id) ORDER BY user_id,provider,provider_id) FROM auth.identities)
  );
  ALTER TABLE public.player_discord_link_requests ADD COLUMN discord_user_id text;
  ALTER TABLE public.player_profile_creation_requests ADD COLUMN discord_user_id text;
  -- Historical provenance: verified current binding, not original submission metadata.
  UPDATE public.player_discord_link_requests r SET discord_user_id=l.discord_user_id
  FROM public.player_discord_links l JOIN auth.identities i
    ON i.user_id=l.auth_user_id AND i.provider='discord' AND i.provider_id=l.discord_user_id
  WHERE r.auth_user_id=l.auth_user_id AND r.player_id=l.player_id AND r.status='approved'
    AND l.player_id='andrew-sm' AND r.discord_user_id IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'Expected exactly one historical backfill'; END IF;
  ALTER TABLE public.player_discord_link_requests
    ALTER COLUMN discord_user_id SET NOT NULL,
    ADD CONSTRAINT player_discord_link_requests_discord_user_id_check CHECK (discord_user_id ~ '^[0-9]{17,20}$'),
    DROP CONSTRAINT link_decision_consistency,
    ADD CONSTRAINT link_decision_consistency CHECK (
      (status='pending' AND decided_at IS NULL AND decision_reason IS NULL) OR
      (status='approved' AND decided_at IS NOT NULL AND decision_reason IS NULL) OR
      (status='rejected' AND decided_at IS NOT NULL AND decision_reason IS NOT NULL AND char_length(decision_reason) BETWEEN 5 AND 500));
  ALTER TABLE public.player_profile_creation_requests
    ALTER COLUMN discord_user_id SET NOT NULL,
    ADD CONSTRAINT player_profile_creation_requests_discord_user_id_check CHECK (discord_user_id ~ '^[0-9]{17,20}$'),
    ADD CONSTRAINT il_profile_request_no_double_spaces CHECK (desired_nickname NOT LIKE '%  %'),
    DROP CONSTRAINT profile_request_decision_consistency,
    ADD CONSTRAINT profile_request_decision_consistency CHECK (
      (status='pending' AND decided_at IS NULL AND decision_reason IS NULL AND approved_player_id IS NULL) OR
      (status='approved' AND decided_at IS NOT NULL AND decision_reason IS NULL AND approved_player_id IS NOT NULL) OR
      (status='rejected' AND decided_at IS NOT NULL AND decision_reason IS NOT NULL AND char_length(decision_reason) BETWEEN 5 AND 500 AND approved_player_id IS NULL));
  ALTER TABLE public.player_discord_links
    DROP CONSTRAINT player_discord_links_discord_user_id_check,
    ADD CONSTRAINT player_discord_links_discord_user_id_check CHECK (discord_user_id ~ '^[0-9]{17,20}$');
  CREATE INDEX il_link_request_user_created ON public.player_discord_link_requests(auth_user_id,created_at);
  CREATE INDEX il_profile_request_user_created ON public.player_profile_creation_requests(auth_user_id,created_at);
  SELECT q.phase5f2_postflight INTO v_check FROM (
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
  IF (v_check->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Phase 5F2 postflight failed: %',v_check;
  END IF;
  v_after := jsonb_build_object(
    'il_legacy_players', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_legacy_players t),
    'il_pending_player_request_slots', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_pending_player_request_slots t),
    'il_prod_discord_allowlist_v1', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_prod_discord_allowlist_v1 t),
    'il_prod_discord_signup_control_v2', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.il_prod_discord_signup_control_v2 t),
    'player_discord_link_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'discord_user_id' ORDER BY (to_jsonb(t) - 'discord_user_id')::text COLLATE "C"),'[]'::jsonb) FROM public.player_discord_link_requests t),
    'player_discord_links', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_discord_links t),
    'player_profile_creation_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'discord_user_id' ORDER BY (to_jsonb(t) - 'discord_user_id')::text COLLATE "C"),'[]'::jsonb) FROM public.player_profile_creation_requests t),
    'player_profiles', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY (to_jsonb(t))::text COLLATE "C"),'[]'::jsonb) FROM public.player_profiles t),
    'auth_users', (SELECT jsonb_agg(id ORDER BY id) FROM auth.users),
    'auth_identities', (SELECT jsonb_agg(jsonb_build_array(user_id,provider,provider_id) ORDER BY user_id,provider,provider_id) FROM auth.identities)
  );
  IF v_before IS DISTINCT FROM v_after THEN
    RAISE EXCEPTION 'Phase 5F2 original rows changed; rollback required';
  END IF;
END; $migration$;

-- Phase 5F3: exact audited routine upgrade, same transaction.
CREATE FUNCTION public.il_verified_request_discord_v53(p_user uuid, p_expected text)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_id text;
  v_metadata jsonb;
BEGIN
  IF p_expected IS NULL OR p_expected !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Invalid Discord identity';
  END IF;
  SELECT i.provider_id, i.identity_data INTO STRICT v_id, v_metadata
    FROM auth.identities i WHERE i.user_id = p_user AND i.provider = 'discord'
    FOR SHARE;
  IF v_id IS DISTINCT FROM p_expected OR
     (v_metadata IS NOT NULL AND jsonb_typeof(v_metadata) NOT IN ('object','null')) OR
     (v_metadata ? 'provider_id' AND v_metadata->'provider_id' IS DISTINCT FROM to_jsonb(v_id)) OR
     (v_metadata ? 'sub' AND v_metadata->'sub' IS DISTINCT FROM to_jsonb(v_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Discord identity changed';
  END IF;
  RETURN v_id;
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Discord identity unavailable';
END;
$$;

CREATE OR REPLACE FUNCTION public.il_guard_pending_player_request_slot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
    IF current_setting('transaction_isolation') <> 'read committed' THEN
      RAISE EXCEPTION 'Request intake requires READ COMMITTED isolation';
    END IF;
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'New request must be pending';
    END IF;
    -- Acquire the cross-type unique slot FIRST. An approval holds its slot
    -- until the ownership link is inserted and the same transaction commits.
    -- The following fresh reads (volatile trigger, READ COMMITTED) recheck
    -- links and quota after a conflicting slot insertion has finished waiting.
    INSERT INTO public.il_pending_player_request_slots(auth_user_id,request_kind,request_id)
      VALUES (NEW.auth_user_id,v_kind,NEW.id);
    PERFORM public.il_verified_request_discord_v53(NEW.auth_user_id, NEW.discord_user_id);
    IF EXISTS (SELECT 1 FROM public.player_discord_links l
      WHERE l.auth_user_id = NEW.auth_user_id OR l.discord_user_id = NEW.discord_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Already linked';
    END IF;
    NEW.created_at := clock_timestamp();
    IF ((SELECT count(*) FROM public.player_discord_link_requests r
           WHERE r.auth_user_id = NEW.auth_user_id AND r.created_at > NEW.created_at - interval '24 hours') +
        (SELECT count(*) FROM public.player_profile_creation_requests r
           WHERE r.auth_user_id = NEW.auth_user_id AND r.created_at > NEW.created_at - interval '24 hours')) >= 3 THEN
      RAISE EXCEPTION USING ERRCODE = 'PIL01', MESSAGE = 'Application quota exceeded';
    END IF;
    IF v_kind = 'link' THEN
      IF NOT EXISTS (SELECT 1 FROM public.il_legacy_players l WHERE l.id = NEW.player_id)
         OR EXISTS (SELECT 1 FROM public.player_discord_links l WHERE l.player_id = NEW.player_id) THEN
        RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Target unavailable';
      END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.il_legacy_players l WHERE l.nickname_key = lower(normalize(NEW.desired_nickname,NFC)))
         OR EXISTS (SELECT 1 FROM public.player_profiles p WHERE lower(normalize(p.nickname,NFC)) = lower(normalize(NEW.desired_nickname,NFC))) THEN
        RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Nickname unavailable';
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.discord_user_id IS DISTINCT FROM OLD.discord_user_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Applicant and request ID are immutable';
    END IF;
    IF v_kind = 'link' THEN
      IF NEW.player_id IS DISTINCT FROM OLD.player_id THEN RAISE EXCEPTION 'Request target immutable'; END IF;
    ELSE
      IF NEW.desired_nickname IS DISTINCT FROM OLD.desired_nickname OR NEW.note IS DISTINCT FROM OLD.note THEN
        RAISE EXCEPTION 'Request payload immutable';
      END IF;
    END IF;
    IF OLD.status <> 'pending' AND NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Decided request is immutable';
    END IF;
    IF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
      IF NEW.status = 'approved' THEN
        PERFORM public.il_verified_request_discord_v53(NEW.auth_user_id, NEW.discord_user_id);
        IF v_kind = 'link' THEN
          IF NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE l.auth_user_id=NEW.auth_user_id AND l.discord_user_id=NEW.discord_user_id AND l.player_id=NEW.player_id) THEN
            RAISE EXCEPTION 'Approved request lacks matching link';
          END IF;
        ELSE
          IF NOT EXISTS (SELECT 1 FROM public.player_discord_links l JOIN public.player_profiles p ON p.id=l.player_id WHERE l.auth_user_id=NEW.auth_user_id AND l.discord_user_id=NEW.discord_user_id AND l.player_id=NEW.approved_player_id AND p.nickname=NEW.desired_nickname) THEN
            RAISE EXCEPTION 'Approved request lacks matching profile and link';
          END IF;
        END IF;
      END IF;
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
$$;

CREATE FUNCTION public.admin_approve_new_player_profile_v53(
  p_request_id uuid,
  p_expected_discord_id text,
  p_legacy_ids text[],
  p_legacy_nicknames text[]
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_request public.player_profile_creation_requests%ROWTYPE;
  v_discord_id text;
  v_player_id text;
BEGIN
  IF p_legacy_ids IS NULL OR p_legacy_nicknames IS NULL OR
     p_expected_discord_id IS NULL OR p_expected_discord_id !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION 'Invalid approval input';
  END IF;
  -- Fail closed unless the server sends a one-to-one, exhaustive list
  -- of the database legacy snapshot. A repeated valid ID must not conceal
  -- another omitted ID (count and per-row joins alone are insufficient).
  IF cardinality(p_legacy_ids) = 0
     OR cardinality(p_legacy_ids) <> cardinality(p_legacy_nicknames)
     OR cardinality(p_legacy_ids) <> (SELECT count(*) FROM public.il_legacy_players)
     OR (SELECT count(DISTINCT x.id) FROM unnest(p_legacy_ids) AS x(id))
         <> (SELECT count(*) FROM public.il_legacy_players)
     OR EXISTS (
        SELECT 1
        FROM unnest(p_legacy_ids, p_legacy_nicknames) AS src(id, nickname_key)
        LEFT JOIN public.il_legacy_players l ON l.id = src.id
          AND l.nickname_key = lower(normalize(btrim(src.nickname_key), NFC))
        WHERE l.id IS NULL
     ) THEN
    RAISE EXCEPTION 'Legacy registry mismatch: review data/players.ts snapshot';
  END IF;
  SELECT * INTO v_request
    FROM public.player_profile_creation_requests
    WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'Request not pending';
  END IF;
  IF btrim(v_request.desired_nickname) <> v_request.desired_nickname OR
     char_length(v_request.desired_nickname) NOT BETWEEN 3 AND 32 THEN
    RAISE EXCEPTION 'Invalid nickname';
  END IF;

  IF v_request.discord_user_id IS DISTINCT FROM p_expected_discord_id THEN
    RAISE EXCEPTION 'Submitted Discord identity differs';
  END IF;
  v_discord_id := public.il_verified_request_discord_v53(v_request.auth_user_id, p_expected_discord_id);
  v_player_id := 'il-' || replace(v_request.id::text, '-', '');
  IF EXISTS (
    SELECT 1 FROM public.il_legacy_players l
    WHERE lower(l.id) = lower(v_player_id)
      OR l.nickname_key = lower(normalize(v_request.desired_nickname, NFC))
  ) THEN
    RAISE EXCEPTION 'Legacy player ID or nickname collision';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.player_discord_links l
    WHERE l.auth_user_id = v_request.auth_user_id OR l.discord_user_id = v_discord_id
      OR l.player_id = v_player_id
  ) THEN
    RAISE EXCEPTION 'Discord identity already linked';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.player_discord_link_requests r
    WHERE r.auth_user_id = v_request.auth_user_id AND r.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Existing pending link request';
  END IF;

  INSERT INTO public.player_profiles(id, nickname)
    VALUES (v_player_id, v_request.desired_nickname);
  INSERT INTO public.player_discord_links(auth_user_id, player_id, discord_user_id)
    VALUES (v_request.auth_user_id, v_player_id, v_discord_id);
  UPDATE public.player_profile_creation_requests SET
    status = 'approved', approved_player_id = v_player_id, decided_at = now()
    WHERE id = v_request.id;
  RETURN v_player_id;
END;
$$;

CREATE FUNCTION public.admin_decide_player_discord_link_v53(
  p_request_id uuid,
  p_action text,
  p_reason text,
  p_expected_discord_id text,
  p_expected_player_id text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_request public.player_discord_link_requests%ROWTYPE;
  v_discord_id text;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('approve','reject') THEN
    RAISE EXCEPTION 'Unknown action';
  END IF;
  SELECT * INTO v_request FROM public.player_discord_link_requests
    WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'Link request not pending';
  END IF;
  IF p_action = 'reject' THEN
    IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Rejection reason required';
    END IF;
    UPDATE public.player_discord_link_requests
      SET status = 'rejected', decided_at = now(), decision_reason = btrim(p_reason)
      WHERE id = v_request.id;
    RETURN 'rejected';
  END IF;
  IF v_request.discord_user_id IS DISTINCT FROM p_expected_discord_id OR
     v_request.player_id IS DISTINCT FROM p_expected_player_id THEN
    RAISE EXCEPTION 'Submitted Discord identity or target differs';
  END IF;
  v_discord_id := public.il_verified_request_discord_v53(v_request.auth_user_id, p_expected_discord_id);
  -- Explicit DB-layer trust requirement for existing players. A forged
  -- pending request with arbitrary player_id must never grant ownership.
  IF NOT EXISTS (
    SELECT 1 FROM public.il_legacy_players l WHERE l.id = v_request.player_id
  ) THEN
    RAISE EXCEPTION 'Target is not an existing legacy player';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.player_profile_creation_requests r
    WHERE r.auth_user_id = v_request.auth_user_id AND r.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Pending new player request';
  END IF;
  INSERT INTO public.player_discord_links(auth_user_id, player_id, discord_user_id)
    VALUES (v_request.auth_user_id, v_request.player_id, v_discord_id);
  UPDATE public.player_discord_link_requests
    SET status = 'approved', decided_at = now() WHERE id = v_request.id;
  RETURN 'approved';
END;
$$;
REVOKE ALL ON FUNCTION public.il_verified_request_discord_v53(uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
REVOKE ALL ON FUNCTION public.il_guard_pending_player_request_slot() FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
REVOKE ALL ON FUNCTION public.admin_approve_new_player_profile_v53(uuid,text,text[],text[]) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.admin_approve_new_player_profile_v53(uuid,text,text[],text[]) TO service_role;
REVOKE ALL ON FUNCTION public.admin_decide_player_discord_link_v53(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.admin_decide_player_discord_link_v53(uuid,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.admin_approve_new_player_profile(uuid,text,text[],text[]) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
REVOKE ALL ON FUNCTION public.admin_decide_player_discord_link(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;

ALTER TABLE public.player_profiles ADD CONSTRAINT il_player_profile_no_double_spaces CHECK (nickname NOT LIKE '%  %');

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

-- Confirm existing binding with the actual new helper; no new users or requests.
DO $phase5f3_existing$ BEGIN
  PERFORM public.il_verified_request_discord_v53(l.auth_user_id,l.discord_user_id)
    FROM public.player_discord_links l WHERE l.player_id='andrew-sm';
  IF NOT FOUND THEN RAISE EXCEPTION 'Existing account binding missing'; END IF;
END; $phase5f3_existing$;
ROLLBACK;
