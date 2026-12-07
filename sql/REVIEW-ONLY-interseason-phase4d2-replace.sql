-- REVIEW ONLY. Requires coordinated Phase 3A/3B/4B2/4D1 schema and RPCs.
BEGIN;
DO $review_guard$
BEGIN
  RAISE EXCEPTION 'STOP: Phase 4D2 review-only SQL; not approved for execution';
END
$review_guard$;
CREATE FUNCTION public.il_interseason_replace_player_v1(
  p_slug text, p_expected_revision integer, p_expected_snapshot jsonb,
  p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = pg_catalog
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
REVOKE ALL ON FUNCTION public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) TO service_role;
COMMIT;
