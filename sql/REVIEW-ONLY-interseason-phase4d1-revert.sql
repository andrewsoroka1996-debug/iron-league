-- REVIEW ONLY. Requires the reviewed Phase 3A/3B/4B2 schema and RPCs.
-- A separate migration must be reviewed before production activation.
BEGIN;
DO $review_guard$
BEGIN
  RAISE EXCEPTION 'STOP: Phase 4D1 review-only SQL; not approved for execution';
END
$review_guard$;
CREATE FUNCTION public.il_interseason_revert_result_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog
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
REVOKE ALL ON FUNCTION public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) TO service_role;
COMMIT;
