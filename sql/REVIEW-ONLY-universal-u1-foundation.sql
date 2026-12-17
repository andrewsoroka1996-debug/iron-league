-- U1 review-only. Never place in supabase/migrations. Never execute as delivered.
-- A later approved, hashed rehearsal copy must remove ONLY the hard stop.
-- Even after that change this file always ends in ROLLBACK, never COMMIT.
BEGIN;
DO $hard_stop$
BEGIN
  RAISE EXCEPTION 'U1 REVIEW ONLY: execution not authorized';
END;
$hard_stop$;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog;
-- No IF NOT EXISTS: unexpected partial installation fails closed.
DO $preflight$
BEGIN
  IF to_regnamespace('il_universal') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected il_universal schema';
  END IF;
  IF to_regclass('public.il_legacy_players') IS NULL OR to_regclass('public.player_profiles') IS NULL
     OR to_regclass('auth.users') IS NULL OR to_regclass('auth.identities') IS NULL
     OR to_regclass('public.il_account_erasure_jobs') IS NULL THEN
    RAISE EXCEPTION 'Required baseline relation absent';
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p
       ON lower(l.id)=lower(p.id)) THEN
    RAISE EXCEPTION 'Ambiguous player ID';
  END IF;
END;
$preflight$;

CREATE SCHEMA il_universal;
REVOKE ALL ON SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA il_universal REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA il_universal REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
-- PUBLIC EXECUTE is a global PostgreSQL default: explicit per-function revokes below.

CREATE TABLE il_universal.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 63),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived')),
  is_hidden boolean NOT NULL DEFAULT true,
  ratings_enabled boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE il_universal.organization_admins (
  organization_id uuid NOT NULL REFERENCES il_universal.organizations(id) ON DELETE RESTRICT,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  discord_provider_id text NOT NULL CHECK (discord_provider_id ~ '^[0-9]{17,20}$'),
  role text NOT NULL CHECK(role IN ('owner','admin')),
  revoked boolean NOT NULL DEFAULT false,
  PRIMARY KEY(organization_id,auth_user_id)
);
CREATE INDEX u1_org_admin_user_idx ON il_universal.organization_admins(auth_user_id);

-- Lazy, exact-ID references; empty in U1. Existing public cards remain the
-- source of names and emblems. The first real write will resolve the ID and
-- register it atomically, not run a one-time copy that misses new profiles.
CREATE TABLE il_universal.player_registry (
  player_id text PRIMARY KEY CHECK(player_id ~ '^[a-z0-9-]{1,80}$'),
  legacy_id text UNIQUE REFERENCES public.il_legacy_players(id) ON DELETE RESTRICT,
  dynamic_id text UNIQUE REFERENCES public.player_profiles(id) ON DELETE RESTRICT,
  CHECK (((legacy_id IS NOT NULL AND legacy_id=player_id AND dynamic_id IS NULL)
      OR (dynamic_id IS NOT NULL AND dynamic_id=player_id AND legacy_id IS NULL)) IS TRUE)
);
CREATE TABLE il_universal.organization_players (
  organization_id uuid NOT NULL REFERENCES il_universal.organizations(id) ON DELETE RESTRICT,
  player_id text NOT NULL REFERENCES il_universal.player_registry(player_id) ON DELETE RESTRICT,
  activity text NOT NULL DEFAULT 'active' CHECK(activity IN ('active','reserve','inactive')),
  PRIMARY KEY(organization_id,player_id)
);
CREATE INDEX u1_org_players_player_idx ON il_universal.organization_players(player_id);

CREATE TABLE il_universal.seasons (
  organization_id uuid NOT NULL REFERENCES il_universal.organizations(id) ON DELETE RESTRICT,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','completed','cancelled')),
  PRIMARY KEY(organization_id,id)
);
CREATE TABLE il_universal.tournaments (
  organization_id uuid NOT NULL REFERENCES il_universal.organizations(id) ON DELETE RESTRICT,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  season_id uuid,
  slug text NOT NULL CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 100),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','completed','cancelled')),
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,id),
  UNIQUE(organization_id,slug),
  FOREIGN KEY(organization_id,season_id) REFERENCES il_universal.seasons(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE il_universal.tournament_versions (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  contract_version integer NOT NULL CHECK(contract_version=1),
  -- Full typed application validation at publication, not arbitrary JS/SQL.
  configuration jsonb NOT NULL CHECK(jsonb_typeof(configuration)='object' AND octet_length(configuration::text)<=32768),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,tournament_id,version),
  FOREIGN KEY(organization_id,tournament_id) REFERENCES il_universal.tournaments(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE il_universal.entries (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  -- First release individual-only; stable entry ID is not the player ID.
  -- Team participants will be a distinct supported kind with roster snapshots.
  player_id text NOT NULL REFERENCES il_universal.player_registry(player_id) ON DELETE RESTRICT,
  PRIMARY KEY(organization_id,tournament_id,id),
  UNIQUE(organization_id,tournament_id,player_id),
  FOREIGN KEY(organization_id,tournament_id) REFERENCES il_universal.tournaments(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX u1_entry_player_idx ON il_universal.entries(player_id);
CREATE TABLE il_universal.stages (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ordinal integer NOT NULL CHECK(ordinal>0),
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
  format text NOT NULL CHECK(format IN ('single_elimination','league','groups')),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','completed','cancelled')),
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  PRIMARY KEY(organization_id,tournament_id,id),
  UNIQUE(organization_id,tournament_id,ordinal),
  UNIQUE(organization_id,tournament_id,id,format),
  FOREIGN KEY(organization_id,tournament_id) REFERENCES il_universal.tournaments(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE il_universal.stage_versions (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  tournament_version integer NOT NULL,
  format text NOT NULL,
  rules jsonb NOT NULL CHECK((jsonb_typeof(rules)='object' AND rules->'version'='1'::jsonb
      AND rules->>'format'=format AND octet_length(rules::text)<=32768) IS TRUE),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,tournament_id,stage_id,version),
  FOREIGN KEY(organization_id,tournament_id,stage_id,format) REFERENCES il_universal.stages(organization_id,tournament_id,id,format) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,tournament_version) REFERENCES il_universal.tournament_versions(organization_id,tournament_id,version) ON DELETE RESTRICT
);
-- Allowed source stages, including a different tournament in the SAME org.
-- U2 publication must reject cycles, validate the chosen source participants,
-- and freeze the source list with the version. This is not an automatic transition.
CREATE TABLE il_universal.stage_sources (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  version integer NOT NULL,
  source_tournament_id uuid NOT NULL,
  source_stage_id uuid NOT NULL,
  PRIMARY KEY(organization_id,tournament_id,stage_id,version,source_tournament_id,source_stage_id),
  CHECK(tournament_id<>source_tournament_id OR stage_id<>source_stage_id),
  FOREIGN KEY(organization_id,tournament_id,stage_id,version) REFERENCES il_universal.stage_versions(organization_id,tournament_id,stage_id,version) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,source_tournament_id,source_stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT
);
CREATE TABLE il_universal.stage_groups (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  group_no integer NOT NULL CHECK(group_no BETWEEN 1 AND 32),
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 80),
  PRIMARY KEY(organization_id,tournament_id,stage_id,group_no),
  FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT
);
CREATE TABLE il_universal.stage_entries (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  group_no integer,
  PRIMARY KEY(organization_id,tournament_id,stage_id,entry_id),
  UNIQUE(organization_id,tournament_id,stage_id,entry_id,group_no),
  FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,entry_id) REFERENCES il_universal.entries(organization_id,tournament_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id,group_no) REFERENCES il_universal.stage_groups(organization_id,tournament_id,stage_id,group_no) ON DELETE RESTRICT
);
CREATE TABLE il_universal.ties (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  rules_version integer NOT NULL,
  round_no integer NOT NULL CHECK(round_no>0),
  position integer NOT NULL CHECK(position>0),
  group_no integer,
  entry_a uuid NOT NULL,
  entry_b uuid NOT NULL CHECK(entry_b<>entry_a),
  outcome text NOT NULL DEFAULT 'pending' CHECK(outcome IN ('pending','played','technical','cancelled')),
  winner_entry_id uuid,
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  PRIMARY KEY(organization_id,tournament_id,stage_id,id),
  UNIQUE(organization_id,tournament_id,stage_id,round_no,position),
  UNIQUE(organization_id,tournament_id,stage_id,id,entry_a,entry_b),
  FOREIGN KEY(organization_id,tournament_id,stage_id,rules_version) REFERENCES il_universal.stage_versions(organization_id,tournament_id,stage_id,version) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id,entry_a) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id,entry_b) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id,entry_a,group_no) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id,group_no) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id,entry_b,group_no) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id,group_no) ON DELETE RESTRICT,
  CHECK (((outcome IN ('pending','cancelled') AND winner_entry_id IS NULL)
      OR (outcome='technical' AND winner_entry_id IN (entry_a,entry_b))
      OR (outcome='played' AND (winner_entry_id IS NULL OR winner_entry_id IN (entry_a,entry_b)))) IS TRUE)
);
-- No BYE row pretending to be a game. Slots/pending bracket topology arrive
-- with the U2 engine, materializing a tie only once both entries are known.
CREATE TABLE il_universal.games (
  organization_id uuid NOT NULL,
  tournament_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  tie_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  number integer NOT NULL CHECK(number BETWEEN 1 AND 5),
  entry_a uuid NOT NULL,
  entry_b uuid NOT NULL,
  home_side text NOT NULL CHECK(home_side IN ('A','B')),
  status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','played','technical_score','closed_unplayed','cancelled')),
  goals_a integer CHECK(goals_a BETWEEN 0 AND 99),
  goals_b integer CHECK(goals_b BETWEEN 0 AND 99),
  decider text CHECK(decider IN ('penalties','golden_goal','organizer_rule')),
  winner_side text CHECK(winner_side IN ('A','B')),
  revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
  played_at timestamptz,
  PRIMARY KEY(organization_id,id),
  UNIQUE(organization_id,tournament_id,id),
  UNIQUE(organization_id,tournament_id,stage_id,tie_id,number),
  CHECK(status='played' OR played_at IS NULL),
  FOREIGN KEY(organization_id,tournament_id,stage_id,tie_id,entry_a,entry_b) REFERENCES il_universal.ties(organization_id,tournament_id,stage_id,id,entry_a,entry_b) ON DELETE RESTRICT,
  CHECK ((CASE
    WHEN status IN ('scheduled','closed_unplayed','cancelled') THEN goals_a IS NULL AND goals_b IS NULL AND decider IS NULL AND winner_side IS NULL
    WHEN status='technical_score' THEN goals_a IS NOT NULL AND goals_b IS NOT NULL AND goals_a<>goals_b AND decider IS NULL AND winner_side=CASE WHEN goals_a>goals_b THEN 'A' ELSE 'B' END
    WHEN status='played' AND goals_a<>goals_b THEN goals_a IS NOT NULL AND goals_b IS NOT NULL AND decider IS NULL AND winner_side=CASE WHEN goals_a>goals_b THEN 'A' ELSE 'B' END
    WHEN status='played' AND goals_a=goals_b THEN goals_a IS NOT NULL AND goals_b IS NOT NULL AND ((decider IS NULL AND winner_side IS NULL) OR (decider IS NOT NULL AND winner_side IN ('A','B')))
    ELSE false END) IS TRUE)
);
CREATE TABLE il_universal.audit_events (
  organization_id uuid NOT NULL REFERENCES il_universal.organizations(id) ON DELETE RESTRICT,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  tournament_id uuid,
  -- Auth erasure must never block on sports audit history.
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  stage_id uuid,
  game_id uuid,
  reason_code text CHECK(reason_code ~ '^[a-z0-9_]{1,80}$'),
  previous_revision integer CHECK(previous_revision>=0),
  next_revision integer CHECK(next_revision>=0),
  CHECK(stage_id IS NULL OR tournament_id IS NOT NULL),
  CHECK(game_id IS NULL OR tournament_id IS NOT NULL),
  operation text NOT NULL CHECK(operation IN ('publish','approve','revert','restore','complete','replace','change_rules','revoke_role','grant_role')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,id),
  FOREIGN KEY(organization_id,tournament_id) REFERENCES il_universal.tournaments(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(organization_id,tournament_id,game_id) REFERENCES il_universal.games(organization_id,tournament_id,id) ON DELETE RESTRICT
);
CREATE INDEX u1_audit_actor_idx ON il_universal.audit_events(actor_user_id);

-- Version rows are immutable; new rules mean new version. No mutable grants.
CREATE FUNCTION il_universal.deny_rule_mutation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Rule snapshots are immutable'; END;
$$;
CREATE TRIGGER u1_tournament_version_immutable BEFORE UPDATE OR DELETE ON il_universal.tournament_versions
FOR EACH ROW EXECUTE FUNCTION il_universal.deny_rule_mutation();
CREATE TRIGGER u1_stage_version_immutable BEFORE UPDATE OR DELETE ON il_universal.stage_versions
FOR EACH ROW EXECUTE FUNCTION il_universal.deny_rule_mutation();

-- Non-public, SECURITY INVOKER predicate for a future reviewed command.
-- Never expose as an RPC and never treat its arguments as verified client input.
-- Future mutators must verify getUser + self-access, lock/recheck actor, role,
-- organization and target in one transaction; this read alone is not a fence.
CREATE FUNCTION il_universal.can_manage_organization(p_org uuid,p_user uuid,p_discord text,p_owner_only boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT COALESCE(p_discord ~ '^[0-9]{17,20}$' AND p_owner_only IS NOT NULL
    AND EXISTS(SELECT 1 FROM il_universal.organizations o JOIN il_universal.organization_admins a ON a.organization_id=o.id
      WHERE o.id=p_org AND o.status='active' AND a.auth_user_id=p_user AND a.discord_provider_id=p_discord
      AND NOT a.revoked AND (a.role='owner' OR (NOT p_owner_only AND a.role='admin')))
    AND (SELECT count(*) FROM auth.identities i WHERE i.user_id=p_user AND i.provider='discord')=1
    AND EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=p_user AND i.provider='discord' AND i.provider_id=p_discord
      AND (i.identity_data IS NULL OR jsonb_typeof(i.identity_data)='object')
      AND (NOT (coalesce(i.identity_data,'{}'::jsonb) ? 'provider_id') OR i.identity_data->'provider_id'=to_jsonb(p_discord))
      AND (NOT (coalesce(i.identity_data,'{}'::jsonb) ? 'sub') OR i.identity_data->'sub'=to_jsonb(p_discord)))
    AND NOT EXISTS(SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed'
       AND (j.auth_user_id=p_user OR j.discord_id=p_discord)), false)
$$;

-- The schema is intentionally dormant: all tables deny every API role, including
-- service_role, with FORCE RLS and no policies. No new exposed schema or grants.
DO $acl$
DECLARE r record;
BEGIN
 FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='il_universal' AND c.relkind='r' LOOP
   EXECUTE format('ALTER TABLE il_universal.%I ENABLE ROW LEVEL SECURITY',r.relname);
   EXECUTE format('ALTER TABLE il_universal.%I FORCE ROW LEVEL SECURITY',r.relname);
 END LOOP;
END;
$acl$;
REVOKE ALL ON ALL TABLES IN SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA il_universal FROM PUBLIC, anon, authenticated, service_role;

DO $checks$
DECLARE r record; role_name text;
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='il_universal' AND c.relkind='r')<>16 THEN
    RAISE EXCEPTION 'Unexpected universal relation count';
 END IF;
 FOR role_name IN SELECT unnest(ARRAY['anon','authenticated','service_role']) LOOP
   IF has_schema_privilege(role_name,'il_universal','USAGE') OR has_schema_privilege(role_name,'il_universal','CREATE') THEN RAISE EXCEPTION 'Schema grant leaked'; END IF;
   FOR r IN SELECT c.oid,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='il_universal' AND c.relkind='r' LOOP
      IF NOT r.relrowsecurity OR NOT r.relforcerowsecurity OR has_table_privilege(role_name,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Table grant or RLS incorrect'; END IF;
   END LOOP;
   FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='il_universal' LOOP
      IF has_function_privilege(role_name,r.oid,'EXECUTE') THEN RAISE EXCEPTION 'Function grant leaked'; END IF;
   END LOOP;
 END LOOP;
END;
$checks$;
ROLLBACK;
