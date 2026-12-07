-- REVIEW ONLY. Phase 5F2 is not standalone. Combine 5F2 and 5F3 in Phase 9.
-- Do not remove blocker, execute selections, or run against Production.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: Phase 5F2 not authorized for execution';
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
-- Phase 5F3 must be integrated before any separately authorized commit.
ROLLBACK;
