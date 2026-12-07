-- IRON LEAGUE / INTERSEASON PHASE 3A / REVIEW ONLY
-- DO NOT EXECUTE IN PRODUCTION.  Designed for isolated PostgreSQL test first.
-- Requires PostgreSQL 13+ (gen_random_uuid()).
-- No existing season, match, player, auth or storage objects are modified.
-- No RLS policy for anon/authenticated is created; all new tables are CLOSED by default.
-- No sample/seed data, API, RPC or trigger is created in this phase.

BEGIN;

DO $preflight$
DECLARE object_name text;
BEGIN
  FOREACH object_name IN ARRAY ARRAY[
    'il_interseason_tournaments',
    'il_interseason_participants',
    'il_interseason_ties',
    'il_interseason_games',
    'il_interseason_awards',
    'il_interseason_audit_events'
  ] LOOP
    IF to_regclass(format('public.%I', object_name)) IS NOT NULL THEN
      RAISE EXCEPTION 'STOP: public.% already exists; do not overwrite', object_name;
    END IF;
  END LOOP;
END
$preflight$;

CREATE TABLE public.il_interseason_tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('double_elimination', 'historical')),
  participant_count smallint,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed')),
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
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
    OR (status <> 'completed' AND completed_at IS NULL)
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

-- Supabase roles might not exist in a standalone local PostgreSQL instance.
-- In Supabase, explicitly remove direct anon/authenticated privileges; only backend
-- service_role (never exposed to browsers) may use these tables pending secure APIs.
DO $permissions$
DECLARE
  tbl text;
  role_name text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'il_interseason_tournaments',
    'il_interseason_participants',
    'il_interseason_ties',
    'il_interseason_games',
    'il_interseason_awards',
    'il_interseason_audit_events'
  ] LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', tbl);
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', tbl, role_name);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', tbl);
    END IF;
  END LOOP;
END
$permissions$;

COMMIT;
