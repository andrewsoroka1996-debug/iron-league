-- REVIEW ONLY | Phase 5F4+5F5 | Combined schema and RPC preparation. Never execute this file.
-- One transaction; no sample rows or legacy changes. Do not run older review files separately.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'STOP: Phase 5F4+5F5 review only; Phase 9 approval required';
END $review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $phase5f5_preflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f5_preflight INTO v_result FROM (
    WITH base AS (
    WITH checks AS (
     SELECT (current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
        AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','supabase_auth_admin'))=5
        AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolsuper)
        AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','supabase_auth_admin') AND (rolbypassrls OR rolsuper))
        AND has_schema_privilege('service_role','public','USAGE')) AS roles_ok,
        (NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_')
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')
        AND NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND (left(t.typname,15)='il_interseason_' OR left(t.typname,16)='_il_interseason_'))) AS namespace_ok,
        ((SELECT count(*) FROM public.il_legacy_players)=105
        AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
        AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
        AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
        AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p ON p.id=l.id)
        AND NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players p WHERE p.id=l.player_id) AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=l.player_id))) AS catalog_ok
    )
    SELECT jsonb_build_object('roles_ok',roles_ok,'namespace_ok',namespace_ok,'catalog_ok',catalog_ok,'all_ok',COALESCE(roles_ok AND namespace_ok AND catalog_ok,false)) AS phase5f4_preflight FROM checks
    ), checks AS (
      SELECT phase5f4_preflight AS schema_preflight, (has_column_privilege('service_role','public.il_legacy_players','id','SELECT')
        AND has_column_privilege('service_role','public.player_profiles','id','SELECT')
        AND has_schema_privilege('service_role','public','USAGE')) AS catalog_read_ok FROM base
    )
    SELECT jsonb_build_object('schema_preflight',schema_preflight,'catalog_read_ok',catalog_read_ok,
     'all_ok',COALESCE((schema_preflight->>'all_ok')::boolean AND catalog_read_ok,false)) AS phase5f5_preflight FROM checks
  ) q;
  IF (v_result->>'all_ok')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'STOP: phase5f5_preflight failed: %',v_result;
  END IF;
END
$phase5f5_preflight$;

DO $preflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f4_preflight INTO v_result FROM (
    WITH checks AS (
     SELECT (current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
        AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','supabase_auth_admin'))=5
        AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolsuper)
        AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','supabase_auth_admin') AND (rolbypassrls OR rolsuper))
        AND has_schema_privilege('service_role','public','USAGE')) AS roles_ok,
        (NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_')
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')
        AND NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND (left(t.typname,15)='il_interseason_' OR left(t.typname,16)='_il_interseason_'))) AS namespace_ok,
        ((SELECT count(*) FROM public.il_legacy_players)=105
        AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
        AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
        AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
        AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p ON p.id=l.id)
        AND NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players p WHERE p.id=l.player_id) AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=l.player_id))) AS catalog_ok
    )
    SELECT jsonb_build_object('roles_ok',roles_ok,'namespace_ok',namespace_ok,'catalog_ok',catalog_ok,'all_ok',COALESCE(roles_ok AND namespace_ok AND catalog_ok,false)) AS phase5f4_preflight FROM checks
  ) q;
  IF (v_result->>'all_ok')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'STOP: 5F4 preflight failed: %',v_result;
  END IF;
END
$preflight$;

CREATE TABLE public.il_interseason_tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('double_elimination', 'historical')),
  participant_count smallint,
  status text NOT NULL CHECK (status IN ('active', 'completed')),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  champion_player_id text,
  finalist_player_id text,
  source_url text,
  original_format text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT il_interseason_tournaments_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 3 AND 90),
  CONSTRAINT il_interseason_tournaments_title_check CHECK (length(btrim(title)) BETWEEN 3 AND 150),
  CONSTRAINT il_interseason_tournaments_format_check CHECK (
    (kind = 'double_elimination' AND participant_count IS NOT NULL AND participant_count IN (48, 64)) OR
    (kind = 'historical' AND (participant_count IS NULL OR participant_count > 0))
  ),
  CONSTRAINT il_interseason_tournaments_distinct_finalists_check CHECK (
    champion_player_id IS NULL OR finalist_player_id IS NULL OR champion_player_id <> finalist_player_id
  ),
  CONSTRAINT il_interseason_tournaments_completed_check CHECK (
    (status = 'completed' AND completed_at IS NOT NULL AND champion_player_id IS NOT NULL AND finalist_player_id IS NOT NULL)
    OR (status = 'active' AND completed_at IS NULL AND champion_player_id IS NULL AND finalist_player_id IS NULL)
  )
);

CREATE TABLE public.il_interseason_participants (
  tournament_id uuid NOT NULL REFERENCES public.il_interseason_tournaments(id) ON DELETE RESTRICT,
  player_id text NOT NULL,
  initial_slot smallint,
  display_name_snapshot text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, player_id),
  UNIQUE (tournament_id, initial_slot),
  CONSTRAINT il_interseason_participants_player_check CHECK (length(btrim(player_id)) BETWEEN 1 AND 128 AND player_id = btrim(player_id)),
  CONSTRAINT il_interseason_participants_slot_check CHECK (initial_slot IS NULL OR initial_slot BETWEEN 1 AND 64),
  CONSTRAINT il_interseason_participants_name_check CHECK (display_name_snapshot IS NULL OR length(btrim(display_name_snapshot)) BETWEEN 1 AND 128)
);
-- The two podium slots must refer to actual participants of this exact tournament.
-- Deferred FKs permit importing a complete historic event within a single transaction.
ALTER TABLE public.il_interseason_tournaments
  ADD CONSTRAINT il_interseason_tournaments_champion_member_fk
    FOREIGN KEY (id, champion_player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT il_interseason_tournaments_finalist_member_fk
    FOREIGN KEY (id, finalist_player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) DEFERRABLE INITIALLY DEFERRED;

-- Player IDs exist in the combined static/legacy + dynamic catalog, not in a single universal SQL table.
-- Application-side validation against BOTH catalogs is mandatory before inserting participants.

CREATE TABLE public.il_interseason_ties (
  tournament_id uuid NOT NULL REFERENCES public.il_interseason_tournaments(id) ON DELETE RESTRICT,
  tie_key text NOT NULL,
  bracket text NOT NULL CHECK (bracket IN ('U','L','G','H')),
  round_no smallint NOT NULL CHECK (round_no >= 1),
  position_no smallint NOT NULL CHECK (position_no >= 1),
  legs_required smallint NOT NULL CHECK (legs_required IN (1,2)),
  source_a_kind text NOT NULL CHECK (source_a_kind IN ('seed','winner','loser','empty')),
  source_a_player_id text,
  source_a_tie_key text,
  source_b_kind text NOT NULL CHECK (source_b_kind IN ('seed','winner','loser','empty')),
  source_b_player_id text,
  source_b_tie_key text,
  special text CHECK (special IN ('grand-final','bracket-reset')),
  tie_break_winner_player_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, tie_key),
  UNIQUE (tournament_id, bracket, round_no, position_no),
  CONSTRAINT il_interseason_ties_key_check CHECK (length(tie_key) BETWEEN 1 AND 64 AND tie_key = btrim(tie_key)),
  CONSTRAINT il_interseason_ties_source_a_shape CHECK (
    (source_a_kind = 'seed' AND source_a_player_id IS NOT NULL AND source_a_tie_key IS NULL)
    OR (source_a_kind IN ('winner','loser') AND source_a_player_id IS NULL AND source_a_tie_key IS NOT NULL)
    OR (source_a_kind = 'empty' AND source_a_player_id IS NULL AND source_a_tie_key IS NULL)
  ),
  CONSTRAINT il_interseason_ties_source_b_shape CHECK (
    (source_b_kind = 'seed' AND source_b_player_id IS NOT NULL AND source_b_tie_key IS NULL)
    OR (source_b_kind IN ('winner','loser') AND source_b_player_id IS NULL AND source_b_tie_key IS NOT NULL)
    OR (source_b_kind = 'empty' AND source_b_player_id IS NULL AND source_b_tie_key IS NULL)
  ),
  CONSTRAINT il_interseason_ties_distinct_seeds_check CHECK (
    NOT (source_a_kind = 'seed' AND source_b_kind = 'seed' AND source_a_player_id = source_b_player_id)
  ),
  CONSTRAINT il_interseason_ties_not_self_a_check CHECK (source_a_tie_key IS NULL OR source_a_tie_key <> tie_key),
  CONSTRAINT il_interseason_ties_not_self_b_check CHECK (source_b_tie_key IS NULL OR source_b_tie_key <> tie_key),
  FOREIGN KEY (tournament_id, source_a_player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tournament_id, source_b_player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tournament_id, source_a_tie_key)
    REFERENCES public.il_interseason_ties(tournament_id, tie_key) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tournament_id, source_b_tie_key)
    REFERENCES public.il_interseason_ties(tournament_id, tie_key) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (tournament_id, tie_break_winner_player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) DEFERRABLE INITIALLY DEFERRED
);
-- The Phase 1 engine, NOT a client-provided tie graph, must generate the 64-position structure.
-- Server code must validate graph ordering, legs, participant counts and tiebreak eligibility.

CREATE TABLE public.il_interseason_games (
  tournament_id uuid NOT NULL,
  tie_key text NOT NULL,
  leg_number smallint NOT NULL CHECK (leg_number IN (1,2)),
  player_a_id text NOT NULL,
  player_b_id text NOT NULL,
  goals_a smallint,
  goals_b smallint,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','approved')),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, tie_key, leg_number),
  FOREIGN KEY (tournament_id, tie_key)
    REFERENCES public.il_interseason_ties(tournament_id, tie_key) ON DELETE RESTRICT,
  FOREIGN KEY (tournament_id, player_a_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) ON DELETE RESTRICT,
  FOREIGN KEY (tournament_id, player_b_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) ON DELETE RESTRICT,
  CONSTRAINT il_interseason_games_distinct_players_check CHECK (player_a_id <> player_b_id),
  CONSTRAINT il_interseason_games_score_range_check CHECK (
    (goals_a IS NULL OR goals_a BETWEEN 0 AND 99)
    AND (goals_b IS NULL OR goals_b BETWEEN 0 AND 99)
  ),
  CONSTRAINT il_interseason_games_approval_check CHECK (
    (status = 'scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL)
    OR (status = 'approved' AND goals_a IS NOT NULL AND goals_b IS NOT NULL AND approved_at IS NOT NULL)
  )
);
-- Pending result submissions are intentionally NOT mixed with approved games; they will get
-- a separate permission-checked table/API in a later phase.

CREATE TABLE public.il_interseason_awards (
  tournament_id uuid NOT NULL,
  award text NOT NULL CHECK (award IN ('champion','finalist')),
  player_id text NOT NULL,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, award),
  UNIQUE (tournament_id, player_id),
  FOREIGN KEY (tournament_id, player_id)
    REFERENCES public.il_interseason_participants(tournament_id, player_id) ON DELETE RESTRICT
);
-- No third-place award by design.

CREATE TABLE public.il_interseason_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.il_interseason_tournaments(id) ON DELETE RESTRICT,
  event_kind text NOT NULL CHECK (length(btrim(event_kind)) BETWEEN 3 AND 64),
  actor_user_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX il_interseason_tournaments_status_idx ON public.il_interseason_tournaments(status, created_at DESC);
CREATE INDEX il_interseason_participants_player_idx ON public.il_interseason_participants(player_id, tournament_id);
CREATE INDEX il_interseason_ties_stage_idx ON public.il_interseason_ties(tournament_id, bracket, round_no, position_no);
CREATE INDEX il_interseason_games_player_a_idx ON public.il_interseason_games(tournament_id, player_a_id);
CREATE INDEX il_interseason_games_player_b_idx ON public.il_interseason_games(tournament_id, player_b_id);
CREATE INDEX il_interseason_awards_player_idx ON public.il_interseason_awards(player_id);
CREATE INDEX il_interseason_audit_events_tournament_idx ON public.il_interseason_audit_events(tournament_id, created_at DESC);

-- Phase 3A intentionally installs NO policies granting direct browser access.
ALTER TABLE public.il_interseason_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_tournaments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_participants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_ties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_ties FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_games FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_awards FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_audit_events FORCE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_tournaments FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE ON TABLE public.il_interseason_tournaments TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_participants FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.il_interseason_participants TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_ties FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE ON TABLE public.il_interseason_ties TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_games FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.il_interseason_games TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_awards FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT ON TABLE public.il_interseason_awards TO service_role;
REVOKE ALL PRIVILEGES ON TABLE public.il_interseason_audit_events FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT, INSERT ON TABLE public.il_interseason_audit_events TO service_role;

DO $postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f4_postflight INTO v_result FROM (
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
        AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')) AS inventory_ok,
        (EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.il_interseason_tournaments'::regclass AND a.attname='revision' AND a.attnotnull AND a.atttypid='integer'::regtype AND pg_get_expr(d.adbin,d.adrelid)='0')
        AND NOT EXISTS (SELECT 1 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum WHERE d.adrelid='public.il_interseason_tournaments'::regclass AND a.attname='status')
        AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid='public.il_interseason_tournaments'::regclass AND k.conname='il_interseason_tournaments_status_check' AND pg_get_constraintdef(k.oid) LIKE '%active%' AND pg_get_constraintdef(k.oid) LIKE '%completed%' AND pg_get_constraintdef(k.oid) NOT LIKE '%draft%')) AS tournament_shape_ok,
        (NOT EXISTS (SELECT 1 FROM public.il_interseason_tournaments) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_participants) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_ties) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_games) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_awards) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_audit_events)) AS empty_ok
    )
    SELECT jsonb_build_object('tables',(SELECT jsonb_object_agg(table_name,ok) FROM table_checks),'roles_ok',roles_ok,'catalog_ok',catalog_ok,'inventory_ok',inventory_ok,'tournament_shape_ok',tournament_shape_ok,'empty_ok',empty_ok,
     'all_ok',COALESCE((SELECT bool_and(ok) FROM table_checks) AND roles_ok AND catalog_ok AND inventory_ok AND tournament_shape_ok AND empty_ok,false)) AS phase5f4_postflight FROM checks
  ) q;
  IF (v_result->>'all_ok')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'STOP: 5F4 postflight failed: %',v_result;
  END IF;
END
$postflight$;

-- 5F4 postflight above deliberately runs before creating any RPC.
-- 5F5: revision is already in the CREATE TABLE; no duplicate ALTER.

CREATE FUNCTION public.il_interseason_publish_draw_v1(p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $publish$
DECLARE
  v_tournament_id uuid;
  v_count smallint;
  v_slug text;
  v_title text;
  v_u1_real integer;
  v_unique_players integer;
  v_seed_total integer;
BEGIN
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR
     p_payload->>'schema_version' IS DISTINCT FROM '1' OR
     jsonb_typeof(p_payload->'participants') IS DISTINCT FROM 'array' OR
     jsonb_typeof(p_payload->'ties') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid publication payload' USING ERRCODE = '22023';
  END IF;

  v_count := (p_payload->>'participant_count')::smallint;
  v_slug := p_payload->>'slug';
  v_title := p_payload->>'title';
  IF v_count IS NULL OR v_count NOT IN (48,64) OR
     v_slug IS NULL OR v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(v_slug) NOT BETWEEN 3 AND 90 OR
     v_title IS NULL OR btrim(v_title) <> v_title OR length(v_title) NOT BETWEEN 3 AND 150 OR
     jsonb_array_length(p_payload->'participants') <> v_count OR
     jsonb_array_length(p_payload->'ties') <> 127 THEN
    RAISE EXCEPTION 'Invalid publication dimensions' USING ERRCODE = '22023';
  END IF;

  -- Server already validates the unified catalog. Independently refuse missing
  -- or ambiguous IDs in the two authoritative database catalogs before writes.
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_payload->'participants') AS x(player_id text)
    WHERE (CASE WHEN EXISTS (SELECT 1 FROM public.il_legacy_players l WHERE l.id=x.player_id) THEN 1 ELSE 0 END
         + CASE WHEN EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=x.player_id) THEN 1 ELSE 0 END) <> 1
  ) THEN
    RAISE EXCEPTION 'Unknown or ambiguous catalog player' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.il_interseason_tournaments
    (slug, title, kind, participant_count, status, schema_version)
  VALUES (v_slug, v_title, 'double_elimination', v_count, 'active', 1)
  RETURNING id INTO v_tournament_id;

  INSERT INTO public.il_interseason_participants
    (tournament_id, player_id, initial_slot, display_name_snapshot)
  SELECT v_tournament_id, x.player_id, x.initial_slot, x.display_name_snapshot
  FROM jsonb_to_recordset(p_payload->'participants') AS x(
    player_id text, initial_slot smallint, display_name_snapshot text
  );

  -- Format positions must be complete, 1..48 or 1..64, without NULL slots.
  IF EXISTS (
    SELECT 1 FROM public.il_interseason_participants
    WHERE tournament_id = v_tournament_id AND initial_slot IS NULL
  ) OR (
    SELECT count(DISTINCT initial_slot)
    FROM public.il_interseason_participants WHERE tournament_id = v_tournament_id
  ) <> v_count OR (
    SELECT min(initial_slot) FROM public.il_interseason_participants
    WHERE tournament_id = v_tournament_id
  ) <> 1 OR (
    SELECT max(initial_slot) FROM public.il_interseason_participants
    WHERE tournament_id = v_tournament_id
  ) <> v_count THEN
    RAISE EXCEPTION 'Invalid position order' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.il_interseason_ties (
    tournament_id, tie_key, bracket, round_no, position_no, legs_required,
    source_a_kind, source_a_player_id, source_a_tie_key,
    source_b_kind, source_b_player_id, source_b_tie_key, special
  )
  SELECT v_tournament_id, x.tie_key, x.bracket, x.round_no, x.position_no, x.legs_required,
    x.source_a_kind, x.source_a_player_id, x.source_a_tie_key,
    x.source_b_kind, x.source_b_player_id, x.source_b_tie_key, x.special
  FROM jsonb_to_recordset(p_payload->'ties') AS x(
    tie_key text, bracket text, round_no smallint, position_no smallint, legs_required smallint,
    source_a_kind text, source_a_player_id text, source_a_tie_key text,
    source_b_kind text, source_b_player_id text, source_b_tie_key text, special text
  );

  IF (SELECT count(*) FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket = 'U') <> 63 OR
     (SELECT count(*) FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket = 'L') <> 62 OR
     (SELECT count(*) FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket = 'G') <> 2 OR
     (SELECT count(*) FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket = 'U' AND round_no = 1) <> 32 THEN
    RAISE EXCEPTION 'Invalid bracket shape' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.il_interseason_ties
    WHERE tournament_id = v_tournament_id AND bracket = 'U' AND round_no = 1
      AND (source_a_kind <> 'seed' OR source_b_kind NOT IN ('seed','empty')
           OR legs_required <> 2
           OR (v_count = 48 AND
              ((position_no % 2 = 1 AND source_b_kind <> 'empty') OR
               (position_no % 2 = 0 AND source_b_kind <> 'seed')))
           OR (v_count = 64 AND source_b_kind <> 'seed'))
  ) THEN
    RAISE EXCEPTION 'Invalid first round' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_u1_real FROM public.il_interseason_ties
    WHERE tournament_id = v_tournament_id AND bracket = 'U'
      AND round_no = 1 AND source_b_kind = 'seed';
  IF v_u1_real <> v_count - 32 THEN
    RAISE EXCEPTION 'Invalid opener count' USING ERRCODE = '22023';
  END IF;

  WITH seeds AS (
    SELECT source_a_player_id AS id FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket='U' AND round_no=1
    UNION ALL
    SELECT source_b_player_id AS id FROM public.il_interseason_ties
      WHERE tournament_id = v_tournament_id AND bracket='U' AND round_no=1 AND source_b_kind='seed'
  )
  SELECT count(*), count(DISTINCT id) INTO v_seed_total, v_unique_players FROM seeds;
  IF v_seed_total <> v_count OR v_unique_players <> v_count THEN
    RAISE EXCEPTION 'Draw must use every participant exactly once' USING ERRCODE = '22023';
  END IF;

  -- The canonical server graph is authoritative; additionally ensure no
  -- later round introduces seeds/BYEs, and the first-round order matches slots.
  IF EXISTS (
    SELECT 1 FROM public.il_interseason_ties t WHERE t.tournament_id=v_tournament_id
      AND (t.tie_key IS DISTINCT FROM t.bracket||t.round_no::text||'-'||t.position_no::text
           OR (t.bracket='U' AND t.round_no=1 AND t.position_no NOT BETWEEN 1 AND 32)
           OR (NOT (t.bracket='U' AND t.round_no=1)
               AND (t.source_a_kind NOT IN ('winner','loser') OR t.source_b_kind NOT IN ('winner','loser'))))
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT s.player_id, row_number() OVER (ORDER BY t.position_no,s.side) AS expected_slot
      FROM public.il_interseason_ties t
      CROSS JOIN LATERAL (VALUES (1,t.source_a_kind,t.source_a_player_id),(2,t.source_b_kind,t.source_b_player_id)) s(side,kind,player_id)
      WHERE t.tournament_id=v_tournament_id AND t.bracket='U' AND t.round_no=1 AND s.kind='seed'
    ) seeded LEFT JOIN public.il_interseason_participants p
      ON p.tournament_id=v_tournament_id AND p.player_id=seeded.player_id
    WHERE p.initial_slot IS DISTINCT FROM seeded.expected_slot
  ) THEN
    RAISE EXCEPTION 'Invalid seed positions or bracket boundary' USING ERRCODE = '22023';
  END IF;

  -- Only actual U1 matches start; BYEs never generate games or statistics.
  -- Each 2-legged series has inverse home/away sides in its second game.
  INSERT INTO public.il_interseason_games
    (tournament_id, tie_key, leg_number, player_a_id, player_b_id)
  SELECT v_tournament_id, t.tie_key, g.leg,
    CASE WHEN g.leg = 1 THEN t.source_a_player_id ELSE t.source_b_player_id END,
    CASE WHEN g.leg = 1 THEN t.source_b_player_id ELSE t.source_a_player_id END
  FROM public.il_interseason_ties AS t
  CROSS JOIN generate_series(1,2) AS g(leg)
  WHERE t.tournament_id = v_tournament_id AND t.bracket='U'
    AND t.round_no=1 AND t.source_b_kind='seed';

  INSERT INTO public.il_interseason_audit_events
    (tournament_id, event_kind, details)
  VALUES (v_tournament_id, 'draw_published',
    jsonb_build_object('phase', '3b', 'format', v_count, 'initial_games', v_u1_real * 2));

  RETURN v_tournament_id;
END
$publish$;

CREATE FUNCTION public.il_interseason_snapshot_v1(p_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp SET timezone = 'UTC'
AS $snapshot$
  SELECT jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'slug', t.slug, 'title', t.title,
      'kind', t.kind, 'participant_count', t.participant_count, 'status', t.status,
      'champion_player_id', t.champion_player_id, 'finalist_player_id', t.finalist_player_id,
      'created_at', t.created_at, 'revision', t.revision),
    'participants', coalesce((SELECT jsonb_agg(jsonb_build_object('player_id', p.player_id,
      'display_name_snapshot', p.display_name_snapshot) ORDER BY p.initial_slot, p.player_id)
      FROM public.il_interseason_participants p WHERE p.tournament_id = t.id), '[]'::jsonb),
    'ties', coalesce((SELECT jsonb_agg(jsonb_build_object('tie_key', b.tie_key,
      'bracket', b.bracket, 'round_no', b.round_no, 'position_no', b.position_no,
      'legs_required', b.legs_required, 'special', b.special,
      'source_a_kind', b.source_a_kind, 'source_a_player_id', b.source_a_player_id,
      'source_a_tie_key', b.source_a_tie_key, 'source_b_kind', b.source_b_kind,
      'source_b_player_id', b.source_b_player_id, 'source_b_tie_key', b.source_b_tie_key,
      'tie_break_winner_player_id', b.tie_break_winner_player_id) ORDER BY b.tie_key)
      FROM public.il_interseason_ties b WHERE b.tournament_id = t.id), '[]'::jsonb),
    'games', coalesce((SELECT jsonb_agg(jsonb_build_object('tie_key', g.tie_key,
      'leg_number', g.leg_number, 'player_a_id', g.player_a_id, 'player_b_id', g.player_b_id,
      'goals_a', g.goals_a, 'goals_b', g.goals_b, 'status', g.status) ORDER BY g.tie_key, g.leg_number)
      FROM public.il_interseason_games g WHERE g.tournament_id = t.id), '[]'::jsonb),
    'awards', coalesce((SELECT jsonb_agg(jsonb_build_object('award', a.award, 'player_id', a.player_id) ORDER BY a.award)
      FROM public.il_interseason_awards a WHERE a.tournament_id = t.id), '[]'::jsonb))
  FROM public.il_interseason_tournaments t
  WHERE t.slug = p_slug AND t.kind = 'double_elimination' AND t.status IN ('active','completed');
$snapshot$;

CREATE FUNCTION public.il_interseason_approve_result_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog, pg_temp
AS $approve$
DECLARE
  v_id uuid;
  v_revision integer;
  v_status text;
  v_game jsonb;
  v_completion jsonb;
  v_count integer;
  v_champion text;
  v_finalist text;
  v_legs integer;
  v_approved integer;
  v_diff integer;
  v_decisive boolean;
BEGIN
  IF p_actor_user_id IS NULL OR p_actor_discord_id IS NULL OR p_actor_discord_id !~ '^[0-9]{17,20}$'
     OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 2147483646
     OR jsonb_typeof(p_expected_snapshot) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_plan->'gameUpdate') IS DISTINCT FROM 'object'
     OR p_plan->'tieUpdate' IS DISTINCT FROM 'null'::jsonb
     OR jsonb_typeof(p_plan->'newGames') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_plan->'completion') IS NULL
     OR jsonb_typeof(p_plan->'completion') NOT IN ('null','object') THEN
    RAISE EXCEPTION 'Invalid result payload' USING ERRCODE = '22023';
  END IF;
  SELECT t.id, t.revision, t.status INTO v_id, v_revision, v_status
    FROM public.il_interseason_tournaments t
    WHERE t.slug = p_slug AND t.kind = 'double_elimination' FOR UPDATE;
  IF NOT FOUND OR v_status <> 'active' OR v_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Stale tournament revision' USING ERRCODE = '40001';
  END IF;
  -- Separate statement after acquiring the row lock; comparison also detects
  -- unexpected drift in participants, graph or games without a revision bump.
  IF public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_expected_snapshot THEN
    RAISE EXCEPTION 'Stale tournament snapshot' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_interseason_awards WHERE tournament_id = v_id) THEN
    RAISE EXCEPTION 'Active tournament already has awards' USING ERRCODE = '22023';
  END IF;
  v_game := p_plan->'gameUpdate';
  IF v_game->>'status' IS DISTINCT FROM 'approved' OR
     jsonb_typeof(v_game->'goals_a') IS DISTINCT FROM 'number' OR
     jsonb_typeof(v_game->'goals_b') IS DISTINCT FROM 'number' OR
     (v_game->>'goals_a') !~ '^[0-9]{1,2}$' OR (v_game->>'goals_b') !~ '^[0-9]{1,2}$' OR
     jsonb_typeof(v_game->'leg_number') IS DISTINCT FROM 'number' OR
     (v_game->>'leg_number') NOT IN ('1','2') THEN
    RAISE EXCEPTION 'Invalid approved game' USING ERRCODE = '22023';
  END IF;
  UPDATE public.il_interseason_games g
    SET goals_a = (v_game->>'goals_a')::smallint, goals_b = (v_game->>'goals_b')::smallint,
      status = 'approved', approved_at = now(), updated_at = now()
    WHERE g.tournament_id = v_id AND g.tie_key = v_game->>'tie_key'
      AND g.leg_number = (v_game->>'leg_number')::smallint AND g.status = 'scheduled'
      AND g.player_a_id = v_game->>'player_a_id' AND g.player_b_id = v_game->>'player_b_id';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Game no longer scheduled' USING ERRCODE = '40001'; END IF;

  -- Validate official aggregate after the tentative game update, in the same transaction.
  SELECT b.legs_required INTO STRICT v_legs FROM public.il_interseason_ties b
    WHERE b.tournament_id = v_id AND b.tie_key = v_game->>'tie_key';
  IF (v_game->>'leg_number')::smallint > v_legs THEN
    RAISE EXCEPTION 'Game leg exceeds series length' USING ERRCODE = '22023';
  END IF;
  SELECT count(*), coalesce(sum(CASE WHEN g.leg_number = 1 THEN g.goals_a-g.goals_b ELSE g.goals_b-g.goals_a END), 0)
    INTO v_approved, v_diff FROM public.il_interseason_games g
    WHERE g.tournament_id = v_id AND g.tie_key = v_game->>'tie_key' AND g.status = 'approved';
  IF v_approved > v_legs OR (v_approved = v_legs AND v_diff = 0) THEN
    RAISE EXCEPTION 'Official series cannot end in a draw' USING ERRCODE = '22023';
  END IF;
  IF v_approved < v_legs AND (jsonb_array_length(p_plan->'newGames') <> 0 OR p_plan->'completion' IS DISTINCT FROM 'null'::jsonb) THEN
    RAISE EXCEPTION 'Incomplete series cannot advance' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_plan->'newGames') > 254 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_plan->'newGames') AS e(value)
    WHERE jsonb_typeof(e.value) IS DISTINCT FROM 'object'
      OR e.value->>'status' IS DISTINCT FROM 'scheduled'
      OR e.value->'goals_a' IS DISTINCT FROM 'null'::jsonb
      OR e.value->'goals_b' IS DISTINCT FROM 'null'::jsonb
      OR jsonb_typeof(e.value->'leg_number') IS DISTINCT FROM 'number'
      OR (e.value->>'leg_number') NOT IN ('1','2')
  ) THEN RAISE EXCEPTION 'Invalid new games' USING ERRCODE = '22023'; END IF;
  -- No ON CONFLICT DO NOTHING: a duplicate is an error, rolling back everything.
  INSERT INTO public.il_interseason_games(tournament_id,tie_key,leg_number,player_a_id,player_b_id)
  SELECT v_id, x.tie_key, x.leg_number, x.player_a_id, x.player_b_id
  FROM jsonb_to_recordset(p_plan->'newGames') AS x(tie_key text, leg_number smallint, player_a_id text, player_b_id text)
  JOIN public.il_interseason_ties b ON b.tournament_id = v_id AND b.tie_key = x.tie_key
    AND x.leg_number <= b.legs_required;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> jsonb_array_length(p_plan->'newGames') THEN
    RAISE EXCEPTION 'Unknown new game or invalid leg' USING ERRCODE = '22023';
  END IF;

  v_completion := p_plan->'completion';
  -- G1 A is the upper-bracket winner; G1 B winning activates G2.
  v_decisive := v_game->>'tie_key' = 'G2-1' OR
    (v_game->>'tie_key' = 'G1-1' AND v_diff > 0);
  IF v_decisive IS DISTINCT FROM (jsonb_typeof(v_completion) = 'object') THEN
    RAISE EXCEPTION 'Completion does not match decisive final' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_completion) = 'object' THEN
    v_champion := v_completion->>'champion_player_id';
    v_finalist := v_completion->>'finalist_player_id';
    IF v_champion IS NULL OR v_finalist IS NULL OR v_champion = v_finalist OR
       v_champion IS DISTINCT FROM (CASE WHEN v_diff > 0 THEN v_game->>'player_a_id' ELSE v_game->>'player_b_id' END) OR
       v_finalist IS DISTINCT FROM (CASE WHEN v_diff > 0 THEN v_game->>'player_b_id' ELSE v_game->>'player_a_id' END) OR
       jsonb_array_length(p_plan->'newGames') <> 0 OR EXISTS (
         SELECT 1 FROM public.il_interseason_games g WHERE g.tournament_id = v_id AND g.status <> 'approved'
       ) THEN RAISE EXCEPTION 'Invalid completion' USING ERRCODE = '22023'; END IF;
    UPDATE public.il_interseason_tournaments SET status = 'completed', completed_at = now(),
      champion_player_id = v_champion, finalist_player_id = v_finalist,
      revision = v_revision + 1, updated_at = now() WHERE id = v_id;
    -- Both awards, status, approved game and audit commit together. Existing
    -- primary/unique keys reject duplicates; any failure rolls back everything.
    INSERT INTO public.il_interseason_awards(tournament_id, award, player_id)
      VALUES (v_id, 'champion', v_champion), (v_id, 'finalist', v_finalist);
  ELSE
    UPDATE public.il_interseason_tournaments SET revision = v_revision + 1, updated_at = now() WHERE id = v_id;
  END IF;
  -- Player profile/history presentation remains deferred to Phase 8.
  INSERT INTO public.il_interseason_audit_events(tournament_id,event_kind,actor_user_id,details)
    VALUES(v_id,'game_approved',p_actor_user_id,jsonb_build_object(
      'actor_discord_id',p_actor_discord_id,'revision_before',v_revision,'revision_after',v_revision+1,
      'game',v_game,'new_games',p_plan->'newGames','completion',v_completion));
  RETURN v_revision + 1;
END
$approve$;

CREATE FUNCTION public.il_interseason_revert_result_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog, pg_temp
AS $revert$
DECLARE
  v_id uuid;
  v_revision integer;
  v_status text;
  v_game jsonb;
  v_remove jsonb;
  v_actual jsonb;
  v_winner text;
  v_count integer;
BEGIN
  IF p_actor_user_id IS NULL OR p_actor_discord_id IS NULL OR p_actor_discord_id !~ '^[0-9]{17,20}$'
     OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 2147483646
     OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 OR p_reason ~ '[[:cntrl:]]'
     OR jsonb_typeof(p_expected_snapshot) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_plan->'previousGame') IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_plan->'removedGames') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_plan->'changedTies') IS DISTINCT FROM 'array'
     OR NOT (p_plan ? 'previousTieBreakWinner') THEN
    RAISE EXCEPTION 'Invalid revert payload' USING ERRCODE = '22023';
  END IF;
  SELECT t.id,t.revision,t.status INTO v_id,v_revision,v_status FROM public.il_interseason_tournaments t
    WHERE t.slug=p_slug AND t.kind='double_elimination' FOR UPDATE;
  IF NOT FOUND OR v_status <> 'active' OR v_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Stale tournament revision' USING ERRCODE = '40001';
  END IF;
  IF public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_expected_snapshot THEN
    RAISE EXCEPTION 'Stale tournament snapshot' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_interseason_awards WHERE tournament_id=v_id) THEN
    RAISE EXCEPTION 'Awards already recorded' USING ERRCODE = '22023';
  END IF;
  v_game := p_plan->'previousGame';
  IF v_game->>'status' IS DISTINCT FROM 'approved' OR v_game->>'leg_number' IS NULL OR v_game->>'leg_number' NOT IN ('1','2')
     OR jsonb_array_length(p_plan->'removedGames') > 254 OR jsonb_array_length(p_plan->'changedTies') > 127 THEN
    RAISE EXCEPTION 'Invalid approved game' USING ERRCODE = '22023';
  END IF;
  SELECT e.value INTO v_actual FROM jsonb_array_elements(p_expected_snapshot->'games') e(value)
    WHERE e.value->>'tie_key'=v_game->>'tie_key' AND e.value->>'leg_number'=v_game->>'leg_number';
  IF v_actual IS DISTINCT FROM v_game THEN RAISE EXCEPTION 'Game mismatch' USING ERRCODE = '40001'; END IF;
  SELECT tie_break_winner_player_id INTO v_winner FROM public.il_interseason_ties
    WHERE tournament_id=v_id AND tie_key=v_game->>'tie_key';
  IF NOT FOUND OR coalesce(to_jsonb(v_winner),'null'::jsonb) IS DISTINCT FROM p_plan->'previousTieBreakWinner' THEN
    RAISE EXCEPTION 'Deciding winner mismatch' USING ERRCODE = '40001';
  END IF;
  -- Only this approved game may be reset. All other approved games stay intact.
  UPDATE public.il_interseason_games SET status='scheduled',goals_a=NULL,goals_b=NULL,approved_at=NULL,updated_at=now()
    WHERE tournament_id=v_id AND tie_key=v_game->>'tie_key' AND leg_number=(v_game->>'leg_number')::smallint AND status='approved';
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>1 THEN RAISE EXCEPTION 'Approved game missing' USING ERRCODE = '40001'; END IF;
  UPDATE public.il_interseason_ties SET tie_break_winner_player_id=NULL
    WHERE tournament_id=v_id AND tie_key=v_game->>'tie_key';
  -- Delete only exact previously scheduled rows in the trusted server plan.
  FOR v_remove IN SELECT value FROM jsonb_array_elements(p_plan->'removedGames') LOOP
    IF v_remove->>'status' IS DISTINCT FROM 'scheduled' OR v_remove->'goals_a' IS DISTINCT FROM 'null'::jsonb
       OR v_remove->'goals_b' IS DISTINCT FROM 'null'::jsonb OR v_remove->>'tie_key' IS NOT DISTINCT FROM v_game->>'tie_key'
       OR v_remove->>'leg_number' IS NULL OR v_remove->>'leg_number' NOT IN ('1','2') THEN
      RAISE EXCEPTION 'Invalid scheduled removal' USING ERRCODE = '22023';
    END IF;
    SELECT e.value INTO v_actual FROM jsonb_array_elements(p_expected_snapshot->'games') e(value)
      WHERE e.value->>'tie_key'=v_remove->>'tie_key' AND e.value->>'leg_number'=v_remove->>'leg_number';
    IF v_actual IS DISTINCT FROM v_remove THEN RAISE EXCEPTION 'Scheduled game mismatch' USING ERRCODE = '40001'; END IF;
    DELETE FROM public.il_interseason_games WHERE tournament_id=v_id AND tie_key=v_remove->>'tie_key'
      AND leg_number=(v_remove->>'leg_number')::smallint AND status='scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL
      AND player_a_id=v_remove->>'player_a_id' AND player_b_id=v_remove->>'player_b_id';
    GET DIAGNOSTICS v_count=ROW_COUNT;
    IF v_count<>1 THEN RAISE EXCEPTION 'Scheduled game missing' USING ERRCODE = '40001'; END IF;
  END LOOP;
  UPDATE public.il_interseason_tournaments SET revision=v_revision+1,updated_at=now() WHERE id=v_id;
  INSERT INTO public.il_interseason_audit_events(tournament_id,event_kind,actor_user_id,details)
    VALUES(v_id,'game_reverted',p_actor_user_id,jsonb_build_object('actor_discord_id',p_actor_discord_id,
      'reason',p_reason,'revision_before',v_revision,'revision_after',v_revision+1,'previous_game',v_game,
      'previous_tie_break_winner',p_plan->'previousTieBreakWinner','removed_games',p_plan->'removedGames','changed_ties',p_plan->'changedTies'));
  RETURN v_revision+1;
END
$revert$;

CREATE FUNCTION public.il_interseason_replace_player_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog, pg_temp
AS $replace$
DECLARE
  v_id uuid;
  v_revision integer;
  v_status text;
  v_old text;
  v_new text;
  v_name text;
  v_slot smallint;
  v_count integer;
  v_old_row jsonb;
  v_tie text;
  v_side text;
BEGIN
  IF p_actor_user_id IS NULL OR p_actor_discord_id IS NULL OR p_actor_discord_id !~ '^[0-9]{17,20}$'
    OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 2147483646
    OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 OR p_reason ~ '[[:cntrl:]]'
    OR jsonb_typeof(p_expected_snapshot) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'afterSnapshot') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'previousParticipant') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'newParticipant') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'seed') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_plan->'changedGames') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_plan->'changedTies') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid replacement payload' USING ERRCODE='22023';
  END IF;
  v_old:=p_plan->'previousParticipant'->>'player_id';
  v_new:=p_plan->'newParticipant'->>'player_id';
  v_name:=p_plan->'newParticipant'->>'display_name_snapshot';
  v_tie:=p_plan->'seed'->>'tieKey'; v_side:=p_plan->'seed'->>'side';
  IF v_old IS NULL OR v_new IS NULL OR v_old=v_new OR length(v_old)>128 OR length(v_new)>128
    OR v_old !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR v_new !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR v_name IS NULL OR length(v_name) NOT BETWEEN 1 AND 128 OR v_name<>btrim(v_name) OR v_name ~ '[[:cntrl:]]'
    OR v_tie IS NULL OR v_tie !~ '^U1-[1-9][0-9]?$' OR v_side IS NULL OR v_side NOT IN ('a','b') THEN
    RAISE EXCEPTION 'Invalid participant or seed' USING ERRCODE='22023';
  END IF;
  SELECT t.id,t.revision,t.status INTO v_id,v_revision,v_status FROM public.il_interseason_tournaments t
    WHERE t.slug=p_slug AND t.kind='double_elimination' FOR UPDATE;
  IF NOT FOUND OR v_status<>'active' OR v_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Stale tournament revision' USING ERRCODE='40001';
  END IF;
  IF public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_expected_snapshot THEN
    RAISE EXCEPTION 'Stale tournament snapshot' USING ERRCODE='40001';
  END IF;
  SELECT p.initial_slot,to_jsonb(p) INTO v_slot,v_old_row FROM public.il_interseason_participants p
    WHERE p.tournament_id=v_id AND p.player_id=v_old;
  IF NOT FOUND OR v_slot IS NULL OR EXISTS (SELECT 1 FROM public.il_interseason_participants WHERE tournament_id=v_id AND player_id=v_new)
    OR EXISTS (SELECT 1 FROM public.il_interseason_awards WHERE tournament_id=v_id)
    OR EXISTS (SELECT 1 FROM public.il_interseason_games WHERE tournament_id=v_id AND (player_a_id=v_old OR player_b_id=v_old)
       AND (status<>'scheduled' OR goals_a IS NOT NULL OR goals_b IS NOT NULL OR approved_at IS NOT NULL))
    OR EXISTS (SELECT 1 FROM public.il_interseason_ties WHERE tournament_id=v_id AND tie_break_winner_player_id=v_old)
    OR EXISTS (SELECT 1 FROM public.il_interseason_audit_events WHERE tournament_id=v_id AND event_kind='game_reverted'
       AND (details->'previous_game'->>'player_a_id'=v_old OR details->'previous_game'->>'player_b_id'=v_old)) THEN
    RAISE EXCEPTION 'Participant not eligible for replacement' USING ERRCODE='22023';
  END IF;
  -- Same exact-one catalog check as publication. No new write privileges on either catalog.
  IF (CASE WHEN EXISTS (SELECT 1 FROM public.il_legacy_players l WHERE l.id=v_new) THEN 1 ELSE 0 END
      + CASE WHEN EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=v_new) THEN 1 ELSE 0 END) <> 1 THEN
    RAISE EXCEPTION 'Unknown or ambiguous replacement player' USING ERRCODE='22023';
  END IF;
  -- Games have immediate foreign keys. Insert the new participant without a slot
  -- first, move references, remove the old participant, then assign the same slot.
  -- All steps are invisible externally until this transaction commits.
  INSERT INTO public.il_interseason_participants(tournament_id,player_id,initial_slot,display_name_snapshot)
    VALUES(v_id,v_new,NULL,v_name);
  UPDATE public.il_interseason_ties SET
    source_a_player_id=CASE WHEN v_side='a' THEN v_new ELSE source_a_player_id END,
    source_b_player_id=CASE WHEN v_side='b' THEN v_new ELSE source_b_player_id END
    WHERE tournament_id=v_id AND tie_key=v_tie AND ((v_side='a' AND source_a_kind='seed' AND source_a_player_id=v_old)
       OR (v_side='b' AND source_b_kind='seed' AND source_b_player_id=v_old));
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>1 THEN RAISE EXCEPTION 'Seed mismatch' USING ERRCODE='40001'; END IF;
  UPDATE public.il_interseason_games SET
    player_a_id=CASE WHEN player_a_id=v_old THEN v_new ELSE player_a_id END,
    player_b_id=CASE WHEN player_b_id=v_old THEN v_new ELSE player_b_id END,updated_at=now()
    WHERE tournament_id=v_id AND (player_a_id=v_old OR player_b_id=v_old)
    AND status='scheduled' AND goals_a IS NULL AND goals_b IS NULL AND approved_at IS NULL;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>jsonb_array_length(p_plan->'changedGames') THEN RAISE EXCEPTION 'Game count mismatch' USING ERRCODE='40001'; END IF;
  DELETE FROM public.il_interseason_participants WHERE tournament_id=v_id AND player_id=v_old;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>1 THEN RAISE EXCEPTION 'Participant mismatch' USING ERRCODE='40001'; END IF;
  UPDATE public.il_interseason_participants SET initial_slot=v_slot WHERE tournament_id=v_id AND player_id=v_new;
  UPDATE public.il_interseason_tournaments SET revision=v_revision+1,updated_at=now() WHERE id=v_id;
  -- Compare the whole canonical post-mutation snapshot to the trusted server plan.
  IF public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_plan->'afterSnapshot' THEN
    RAISE EXCEPTION 'Replacement postcondition mismatch' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.il_interseason_audit_events(tournament_id,event_kind,actor_user_id,details)
    VALUES(v_id,'player_replaced',p_actor_user_id,jsonb_build_object('actor_discord_id',p_actor_discord_id,
      'reason',p_reason,'revision_before',v_revision,'revision_after',v_revision+1,'previous_participant',v_old_row,
      'new_participant',p_plan->'newParticipant','initial_slot',v_slot,'seed',p_plan->'seed',
      'changed_games',p_plan->'changedGames','changed_ties',p_plan->'changedTies'));
  RETURN v_revision+1;
END
$replace$;

REVOKE ALL ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.il_interseason_snapshot_v1(text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_snapshot_v1(text) TO service_role;
REVOKE ALL ON FUNCTION public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) TO service_role;

DO $phase5f5_postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f5_postflight INTO v_result FROM (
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
  ) q;
  IF (v_result->>'all_ok')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'STOP: phase5f5_postflight failed: %',v_result;
  END IF;
END
$phase5f5_postflight$;

ROLLBACK;
