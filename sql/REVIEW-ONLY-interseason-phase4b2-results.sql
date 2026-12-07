-- REVIEW ONLY. Not a production migration. Updated in Phase 4E; no database execution.
-- Requires the reviewed Phase 3A and 3B foundation. Do not remove the guard
-- or run this file on the live database. A separate approved deployment script
-- will be prepared after review of the real schema and migration sequence.
BEGIN;
DO $review_guard$
BEGIN
  RAISE EXCEPTION 'STOP: Phase 4B2/4E review-only SQL; not approved for execution';
END
$review_guard$;

ALTER TABLE public.il_interseason_tournaments
  ADD COLUMN revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0);
-- All future mutation RPCs must acquire the tournament row lock and advance
-- revision. No direct application writes to these tables after publication.

-- Explicit projections: no audit, account, or arbitrary private JSON fields.
-- STABLE SQL function uses one statement-level MVCC snapshot.
CREATE FUNCTION public.il_interseason_snapshot_v1(p_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog SET timezone = 'UTC'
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

-- Only trusted server role may call this RPC. The canonical JS engine computes
-- p_plan; the browser can never supply it. SQL validates structural boundaries,
-- compares the exact snapshot under lock and uses database constraints. It does
-- NOT independently recalculate the bracket (no second tournament engine).
CREATE FUNCTION public.il_interseason_approve_result_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog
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
  SELECT count(*), coalesce(sum(CASE WHEN g.leg_number = 1 THEN g.goals_a-g.goals_b ELSE g.goals_b-g.goals_a END), 0)
    INTO v_approved, v_diff FROM public.il_interseason_games g
    WHERE g.tournament_id = v_id AND g.tie_key = v_game->>'tie_key' AND g.status = 'approved';
  IF v_approved > v_legs OR (v_approved = v_legs AND v_diff = 0) THEN
    RAISE EXCEPTION 'Official series cannot end in a draw' USING ERRCODE = '22023';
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

REVOKE ALL ON FUNCTION public.il_interseason_snapshot_v1(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.il_interseason_snapshot_v1(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text) TO service_role;
COMMIT;
