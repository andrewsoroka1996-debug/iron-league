-- Iron League / Phase 3B-2A / LOCAL REVIEW ONLY.
-- Creates ONLY separate server-side editing drafts and an optimistic-locking save RPC.
-- NEVER execute in Production Supabase. Explicit local PostgreSQL identity guard below.
-- Depends on Phase 3A tables and Phase 3B-1 publish RPC; touches neither.
BEGIN;

DO $preflight$
BEGIN
  IF current_database() <> 'il_interseason_phase3a_test_20261207'
     OR inet_server_port() IS DISTINCT FROM 55432
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet THEN
    RAISE EXCEPTION 'STOP: Phase 3B-2A may only run on the isolated local PostgreSQL test database';
  END IF;
  IF to_regclass('public.il_interseason_tournaments') IS NULL
     OR to_regprocedure('public.il_interseason_publish_draw_v1(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'STOP: Required Phase 3A / 3B-1 objects missing';
  END IF;
  IF to_regclass('public.il_interseason_draw_drafts') IS NOT NULL
     OR to_regprocedure('public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint)') IS NOT NULL THEN
    RAISE EXCEPTION 'STOP: Draft schema / RPC exists, do not overwrite';
  END IF;
END
$preflight$;

CREATE TABLE public.il_interseason_draw_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  participant_count smallint NOT NULL CHECK (participant_count IN (48,64)),
  draft_data jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  state text NOT NULL DEFAULT 'editing' CHECK (state IN ('editing','published')),
  published_tournament_id uuid UNIQUE REFERENCES public.il_interseason_tournaments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT il_interseason_draw_drafts_slug_check CHECK (
    length(slug) BETWEEN 3 AND 90 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  CONSTRAINT il_interseason_draw_drafts_title_check CHECK (
    length(title) BETWEEN 3 AND 150 AND title = btrim(title)
  ),
  CONSTRAINT il_interseason_draw_drafts_shape_check CHECK (
    jsonb_typeof(draft_data) = 'object'
    AND draft_data->'schemaVersion' = '1'::jsonb
    AND draft_data->'format' = to_jsonb(participant_count)
    AND jsonb_typeof(draft_data->'rosterIds') = 'array'
    AND jsonb_typeof(draft_data->'pairs') = 'array'
    AND jsonb_typeof(draft_data->'rosterLocked') = 'boolean'
    AND jsonb_array_length(draft_data->'pairs') = 32
    AND jsonb_array_length(draft_data->'rosterIds') <= participant_count
    AND octet_length(draft_data::text) <= 100000
  ),
  CONSTRAINT il_interseason_draw_drafts_lifecycle_check CHECK (
    (state = 'editing' AND published_tournament_id IS NULL AND published_at IS NULL)
    OR (state = 'published' AND published_tournament_id IS NOT NULL AND published_at IS NOT NULL)
  )
);
CREATE INDEX il_interseason_draw_drafts_state_updated_idx
  ON public.il_interseason_draw_drafts(state, updated_at DESC);

ALTER TABLE public.il_interseason_draw_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_interseason_draw_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.il_interseason_draw_drafts FROM PUBLIC;
DO $permissions$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.il_interseason_draw_drafts FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.il_interseason_draw_drafts FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.il_interseason_draw_drafts TO service_role;
  END IF;
END
$permissions$;

-- Revision 0 creates a new draft. Subsequent saves require exact matching revision.
-- A conflict raises SQLSTATE 40001: the caller must reload, never overwrite silently.
-- The RPC performs structural validation; the future protected HTTP layer MUST also
-- revalidate IDs against the full player directory before invoking this RPC.
CREATE FUNCTION public.il_interseason_save_draw_draft_v1(
  p_slug text, p_title text, p_draft jsonb, p_expected_revision bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $save$
DECLARE
  v_format smallint;
  v_locked boolean;
  v_roster text[] := ARRAY[]::text[];
  v_used text[] := ARRAY[]::text[];
  v_idx integer;
  v_element jsonb;
  v_pair jsonb;
  v_a jsonb;
  v_b jsonb;
  v_id text;
  v_existing_id uuid;
  v_revision bigint;
  v_state text;
BEGIN
  IF p_slug IS NULL OR length(p_slug) NOT BETWEEN 3 AND 90
    OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR p_title IS NULL OR length(p_title) NOT BETWEEN 3 AND 150
    OR p_title <> btrim(p_title)
    OR p_expected_revision IS NULL OR p_expected_revision < 0
    OR jsonb_typeof(p_draft) IS DISTINCT FROM 'object'
    OR p_draft->'schemaVersion' IS DISTINCT FROM '1'::jsonb
    OR jsonb_typeof(p_draft->'format') IS DISTINCT FROM 'number'
    OR p_draft->'format' NOT IN ('48'::jsonb, '64'::jsonb)
    OR jsonb_typeof(p_draft->'rosterIds') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_draft->'pairs') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_draft->'rosterLocked') IS DISTINCT FROM 'boolean'
    OR octet_length(p_draft::text) > 100000 THEN
    RAISE EXCEPTION 'Invalid interseason draft document' USING ERRCODE = '22023';
  END IF;

  v_format := (p_draft->>'format')::smallint;
  v_locked := (p_draft->>'rosterLocked')::boolean;
  IF jsonb_array_length(p_draft->'rosterIds') > v_format
     OR jsonb_array_length(p_draft->'pairs') <> 32 THEN
    RAISE EXCEPTION 'Invalid interseason draft dimensions' USING ERRCODE = '22023';
  END IF;

  FOR v_idx IN 0..jsonb_array_length(p_draft->'rosterIds')-1 LOOP
    v_element := p_draft->'rosterIds'->v_idx;
    IF jsonb_typeof(v_element) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Invalid roster ID type' USING ERRCODE = '22023';
    END IF;
    v_id := v_element #>> '{}';
    IF length(v_id) NOT BETWEEN 1 AND 128 OR v_id <> btrim(v_id)
       OR v_id = ANY(v_roster) THEN
      RAISE EXCEPTION 'Invalid or repeated roster ID' USING ERRCODE = '22023';
    END IF;
    v_roster := array_append(v_roster, v_id);
  END LOOP;
  IF v_locked AND cardinality(v_roster) <> v_format THEN
    RAISE EXCEPTION 'Locked roster must be complete' USING ERRCODE = '22023';
  END IF;

  FOR v_idx IN 0..31 LOOP
    v_pair := p_draft->'pairs'->v_idx;
    IF jsonb_typeof(v_pair) IS DISTINCT FROM 'object'
       OR NOT v_pair ? 'a' OR NOT v_pair ? 'b' THEN
      RAISE EXCEPTION 'Invalid pair object' USING ERRCODE = '22023';
    END IF;
    v_a := v_pair->'a';
    v_b := v_pair->'b';
    IF v_a = 'null'::jsonb THEN
      IF v_b IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'Half-empty pair' USING ERRCODE = '22023';
      END IF;
      CONTINUE;
    END IF;
    IF NOT v_locked OR jsonb_typeof(v_a) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Pair cannot precede locked roster' USING ERRCODE = '22023';
    END IF;
    IF v_format = 48 AND v_idx % 2 = 0 THEN
      IF v_b IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'BYE position cannot have second player' USING ERRCODE = '22023';
      END IF;
    ELSIF jsonb_typeof(v_b) IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Real pair needs two players' USING ERRCODE = '22023';
    END IF;
    v_id := v_a #>> '{}';
    IF NOT v_id = ANY(v_roster) OR v_id = ANY(v_used) THEN
      RAISE EXCEPTION 'Invalid or repeated player in pair' USING ERRCODE = '22023';
    END IF;
    v_used := array_append(v_used, v_id);
    IF v_b <> 'null'::jsonb THEN
      v_id := v_b #>> '{}';
      IF NOT v_id = ANY(v_roster) OR v_id = ANY(v_used) THEN
        RAISE EXCEPTION 'Invalid or repeated second player' USING ERRCODE = '22023';
      END IF;
      v_used := array_append(v_used, v_id);
    END IF;
  END LOOP;

  SELECT id, revision, state
    INTO v_existing_id, v_revision, v_state
  FROM public.il_interseason_draw_drafts
  WHERE slug = p_slug
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_expected_revision <> 0 THEN
      RAISE EXCEPTION 'Draft revision mismatch: not found' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.il_interseason_draw_drafts
      (slug, title, participant_count, draft_data)
    VALUES (p_slug, p_title, v_format, p_draft)
    RETURNING id, revision INTO v_existing_id, v_revision;
  ELSE
    IF v_state <> 'editing' THEN
      RAISE EXCEPTION 'Published draft is immutable' USING ERRCODE = '55000';
    END IF;
    IF p_expected_revision <> v_revision THEN
      RAISE EXCEPTION 'Draft revision mismatch' USING ERRCODE = '40001';
    END IF;
    UPDATE public.il_interseason_draw_drafts
    SET title = p_title, participant_count = v_format, draft_data = p_draft,
        revision = revision + 1, updated_at = now()
    WHERE id = v_existing_id
    RETURNING revision INTO v_revision;
  END IF;
  RETURN jsonb_build_object('draft_id', v_existing_id, 'revision', v_revision);
END
$save$;

REVOKE ALL ON FUNCTION public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint) FROM PUBLIC;
DO $execute_permissions$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint) TO service_role;
  END IF;
END
$execute_permissions$;
COMMIT;
