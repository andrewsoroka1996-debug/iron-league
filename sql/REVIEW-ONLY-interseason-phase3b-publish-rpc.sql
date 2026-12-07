-- IRON LEAGUE / PHASE 3B / REVIEW ONLY.
-- DO NOT RUN IN PRODUCTION until schema 3A and all local integration tests pass.
-- Adds ONE SECURITY INVOKER RPC; no changes to existing season/auth/storage objects.
-- Test-only safety guard rejects ALL non-local databases, including Production.
-- Atomicity: one PostgreSQL function call = one transaction from PostgREST.
BEGIN;

DO $preflight$
BEGIN
  IF current_database() <> 'il_interseason_phase3a_test_20261207'
     OR inet_server_port() IS DISTINCT FROM 55432
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet THEN
    RAISE EXCEPTION 'STOP: Phase 3B review SQL may only run in isolated LOCAL test DB';
  END IF;
  IF to_regclass('public.il_interseason_tournaments') IS NULL OR
     to_regclass('public.il_interseason_participants') IS NULL OR
     to_regclass('public.il_interseason_ties') IS NULL OR
     to_regclass('public.il_interseason_games') IS NULL OR
     to_regclass('public.il_interseason_audit_events') IS NULL THEN
    RAISE EXCEPTION 'STOP: Phase 3A tables are missing';
  END IF;
  IF to_regprocedure('public.il_interseason_publish_draw_v1(jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'STOP: RPC already exists. Do not overwrite';
  END IF;
END
$preflight$;

CREATE FUNCTION public.il_interseason_publish_draw_v1(p_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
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

-- By default PostgreSQL grants EXECUTE on new functions to PUBLIC. Revoke it.
REVOKE ALL ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) FROM PUBLIC;
DO $perms$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.il_interseason_publish_draw_v1(jsonb) TO service_role;
  END IF;
END
$perms$;
COMMIT;
