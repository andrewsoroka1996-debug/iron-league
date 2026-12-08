-- REVIEW ONLY | Phase 5F4 | Production schema preparation. Never execute this file.
-- 5F5 will provide a coordinated RPC migration. No sample rows or legacy changes.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'STOP: Phase 5F4 review only; Phase 9 approval required';
END $review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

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

ROLLBACK;
