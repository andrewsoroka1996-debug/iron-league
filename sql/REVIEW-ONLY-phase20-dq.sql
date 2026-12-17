BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='12s';
SET LOCAL search_path=pg_catalog,public,pg_temp;
LOCK TABLE public.il_interseason_tournaments,public.il_interseason_ties IN ACCESS EXCLUSIVE MODE NOWAIT;
DO $guard$
DECLARE r record;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.il_interseason_tournaments WHERE slug='iron-cup-ukraine' AND kind='double_elimination' AND participant_count=64 AND status='active') THEN RAISE EXCEPTION 'Unexpected event'; END IF;
 FOR r IN SELECT * FROM (VALUES ('il_result_target_v2', 'f51231c861f8fbc1fdd9ef96dd40ce26'),
('il_interseason_snapshot_v1', 'db22f1fb7a2e12ae87d4e516840e48ad'),
('il_result_source_changed_v2', 'a080d2b423d9242a11cc3bcddf460b31'),
('il_interseason_publish_draw_v1', '19f3d881df8e919caa39822c0409fe28'),
('il_interseason_revert_result_v1', '51e547d386ac92a0124a8ea1e782f94e'),
('il_interseason_approve_result_v1', 'bddcef53c745e528f810fdbc6f107a72'),
('il_interseason_replace_player_v1', '82775c1d85982968be12b78f56537e1c'),
('il_public_result_bump_v1', 'eb3fc6b61f2acba2a902f037a358e7fa'),
('il_public_result_decide_v1', 'ef7d3220c6a826d5fba2e9c3ee0768b5'),
('il_result_request_decide_v2', '297c01ed1c5e8d6454787c8d617811c2'),
('il_public_result_source_changed_v1', '99b0dbed1fc8d1204255f368d3306572')) f(n,h) LOOP
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=r.n AND md5(prosrc)=r.h)<>1 THEN RAISE EXCEPTION 'Function drift %',r.n; END IF;
 END LOOP;
 IF (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.il_interseason_games'::regclass AND NOT tgisinternal AND tgenabled='O' AND tgtype=29 AND
 ((tgname='il_result_interseason_changed_v2' AND tgfoid='public.il_result_source_changed_v2()'::regprocedure) OR
 (tgname='il_public_result_games_changed_v1' AND tgfoid='public.il_public_result_source_changed_v1()'::regprocedure)))<>2 THEN RAISE EXCEPTION 'Trigger drift'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_archive_reserved_slugs_check' AND convalidated AND md5(pg_get_constraintdef(oid))='08b43c7e298d57a7d0fe433b86976fad') THEN RAISE EXCEPTION 'Constraint drift il_archive_reserved_slugs_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_champion_member_fk' AND convalidated AND md5(pg_get_constraintdef(oid))='c6ed697ccef40a462a89b251cea76f8f') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_champion_member_fk'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_completed_check' AND convalidated AND md5(pg_get_constraintdef(oid))='d3eeea5fdef1a0b14e87434fc16a903a') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_completed_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_details_check' AND convalidated AND md5(pg_get_constraintdef(oid))='13e7eaeabe2055f5d8a517bf0fc75a88') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_details_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_distinct_finalists_check' AND convalidated AND md5(pg_get_constraintdef(oid))='4bfb5ef3ea2adfebc39ed2a3317aa2f6') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_distinct_finalists_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_finalist_member_fk' AND convalidated AND md5(pg_get_constraintdef(oid))='5c83d24d0966501d1f6a6540482c64a8') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_finalist_member_fk'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_format_check' AND convalidated AND md5(pg_get_constraintdef(oid))='b6cc8f66bb4b3de0a32e7a98fc89d1ef') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_format_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_kind_check' AND convalidated AND md5(pg_get_constraintdef(oid))='784eff8365c52e1ab82e969e7eef1ef1') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_kind_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_pkey' AND convalidated AND md5(pg_get_constraintdef(oid))='4c6419b3704337bbfe50f018842a9ad3') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_pkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_revision_check' AND convalidated AND md5(pg_get_constraintdef(oid))='f02ee38442083518cf544f73183f7d08') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_revision_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_schema_version_check' AND convalidated AND md5(pg_get_constraintdef(oid))='d577d4c93c2af8181af0a0489c3c1526') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_schema_version_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_slug_check' AND convalidated AND md5(pg_get_constraintdef(oid))='54834b43e62b69daf7e58001b834c762') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_slug_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_slug_key' AND convalidated AND md5(pg_get_constraintdef(oid))='687397275d0e852fb2a4b50394adffee') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_slug_key'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_status_check' AND convalidated AND md5(pg_get_constraintdef(oid))='0976c5a63738dd454a6da784f5a89b92') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_status_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_tournaments'::regclass AND conname='il_interseason_tournaments_title_check' AND convalidated AND md5(pg_get_constraintdef(oid))='689ab4dbcd43e47c8710168d86636dcf') THEN RAISE EXCEPTION 'Constraint drift il_interseason_tournaments_title_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_bracket_check' AND convalidated AND md5(pg_get_constraintdef(oid))='276db569ed2db6bc2ee3688c30b1afd2') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_bracket_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_distinct_seeds_check' AND convalidated AND md5(pg_get_constraintdef(oid))='39e48eaed11427f09e2a9b0cbec2cb02') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_distinct_seeds_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_key_check' AND convalidated AND md5(pg_get_constraintdef(oid))='9689237e785b77b7925cb85afa946313') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_key_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_legs_required_check' AND convalidated AND md5(pg_get_constraintdef(oid))='6716fcb29a281d6fc0196e0904bcfda9') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_legs_required_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_not_self_a_check' AND convalidated AND md5(pg_get_constraintdef(oid))='f574919b3d30fdd78fb3c53be876e160') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_not_self_a_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_not_self_b_check' AND convalidated AND md5(pg_get_constraintdef(oid))='0c8857718be65424adf873846920f546') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_not_self_b_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_pkey' AND convalidated AND md5(pg_get_constraintdef(oid))='0bbf77dff19e7903b184086f6de65c5b') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_pkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_position_no_check' AND convalidated AND md5(pg_get_constraintdef(oid))='49bb5fdf23d56a1c46014fd57e58fc68') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_position_no_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_round_no_check' AND convalidated AND md5(pg_get_constraintdef(oid))='4447892f99424db6d41eab74bcee5769') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_round_no_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_source_a_kind_check' AND convalidated AND md5(pg_get_constraintdef(oid))='7ec6213b15747c7e5e394b5a5c4df7ee') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_source_a_kind_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_source_a_shape' AND convalidated AND md5(pg_get_constraintdef(oid))='80ec9497bdf4ff9620ff175dbd10826d') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_source_a_shape'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_source_b_kind_check' AND convalidated AND md5(pg_get_constraintdef(oid))='46034357db3f18483655ad3189911a14') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_source_b_kind_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_source_b_shape' AND convalidated AND md5(pg_get_constraintdef(oid))='5fa8d8d5bc9e5ad692030003ec77ed8f') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_source_b_shape'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_special_check' AND convalidated AND md5(pg_get_constraintdef(oid))='0d47ced8acd0c05bbf286751ca8fe7bf') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_special_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_bracket_round_no_position_key' AND convalidated AND md5(pg_get_constraintdef(oid))='5517201ab56b926cafd70f9705ac2388') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_bracket_round_no_position_key'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='a305eabc6ac0ec2b17e3578734c64505') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_source_a_player_id_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='683be6e3b904feeb42b2d8d58ef375d7') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_source_a_player_id_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_source_a_tie_key_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='f72def00e01ee83084db3009bf50b3b5') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_source_a_tie_key_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_source_b_player_id_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='d014e6ea4611588e572aeceeb47af78b') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_source_b_player_id_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_source_b_tie_key_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='67b0b714820913d8d53bf955fb850581') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_source_b_tie_key_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_ties'::regclass AND conname='il_interseason_ties_tournament_id_tie_break_winner_player__fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='a27f18274ed69cfb70153dab21ddbe53') THEN RAISE EXCEPTION 'Constraint drift il_interseason_ties_tournament_id_tie_break_winner_player__fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_awards'::regclass AND conname='il_interseason_awards_award_check' AND convalidated AND md5(pg_get_constraintdef(oid))='e8244da07b46557986d5830ee85b61f4') THEN RAISE EXCEPTION 'Constraint drift il_interseason_awards_award_check'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_awards'::regclass AND conname='il_interseason_awards_pkey' AND convalidated AND md5(pg_get_constraintdef(oid))='b3d8d4dea6125d3bac63164b0aa92925') THEN RAISE EXCEPTION 'Constraint drift il_interseason_awards_pkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_awards'::regclass AND conname='il_interseason_awards_tournament_id_player_id_fkey' AND convalidated AND md5(pg_get_constraintdef(oid))='779a29f6e940421e4610609ffa93b724') THEN RAISE EXCEPTION 'Constraint drift il_interseason_awards_tournament_id_player_id_fkey'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.il_interseason_awards'::regclass AND conname='il_interseason_awards_tournament_id_player_id_key' AND convalidated AND md5(pg_get_constraintdef(oid))='582d25312dc4860e3b94808803cfab3d') THEN RAISE EXCEPTION 'Constraint drift il_interseason_awards_tournament_id_player_id_key'; END IF;
END $guard$;
ALTER TABLE public.il_interseason_ties
 ADD COLUMN disqualified_player_a_id text,
 ADD COLUMN disqualified_player_b_id text,
 ADD FOREIGN KEY(tournament_id,disqualified_player_a_id) REFERENCES public.il_interseason_participants(tournament_id,player_id),
 ADD FOREIGN KEY(tournament_id,disqualified_player_b_id) REFERENCES public.il_interseason_participants(tournament_id,player_id),
 ADD CONSTRAINT il_dq_pair CHECK(
 (disqualified_player_a_id IS NULL AND disqualified_player_b_id IS NULL) OR
 (disqualified_player_a_id IS NOT NULL AND disqualified_player_b_id IS NOT NULL AND
 disqualified_player_a_id<>disqualified_player_b_id AND tie_break_winner_player_id IS NULL AND bracket IN ('U','L','G')));
ALTER TABLE public.il_interseason_tournaments ADD COLUMN dq_outcome boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT il_interseason_tournaments_completed_check,
 ADD CONSTRAINT il_interseason_tournaments_completed_check CHECK(
 (status='active' AND completed_at IS NULL AND champion_player_id IS NULL AND finalist_player_id IS NULL AND NOT dq_outcome)
 OR (status='completed' AND completed_at IS NOT NULL AND
 ((NOT dq_outcome AND champion_player_id IS NOT NULL AND finalist_player_id IS NOT NULL)
 OR (dq_outcome AND slug='iron-cup-ukraine' AND kind='double_elimination' AND finalist_player_id IS NULL))));

-- Validate the stored graph independently, in topological order. Missing key = unresolved,
-- present JSON null = resolved empty berth. Never advance an unplayed pair.
CREATE FUNCTION public.il_dq_graph_v1(e uuid) RETURNS jsonb LANGUAGE plpgsql
SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $graph$
DECLARE
 t record; g record; states jsonb:='{}'; a text; b text; w text; l text;
 ready boolean; reset_needed boolean:=false; done boolean:=false;
 cnt int:=0; played int; total int; diff int; result jsonb:='null';
BEGIN
 FOR t IN SELECT * FROM public.il_interseason_ties WHERE tournament_id=e
 ORDER BY CASE bracket WHEN 'U' THEN 1 WHEN 'L' THEN 2 ELSE 3 END,round_no,position_no LOOP
  cnt:=cnt+1;
  IF t.tie_break_winner_player_id IS NOT NULL THEN RAISE EXCEPTION 'Unexpected tie breaker'; END IF;
  ready:=(t.source_a_tie_key IS NULL OR states ? t.source_a_tie_key)
     AND (t.source_b_tie_key IS NULL OR states ? t.source_b_tie_key)
     AND (t.tie_key<>'G2-1' OR reset_needed);
  a:=coalesce(t.source_a_player_id,states->t.source_a_tie_key->>t.source_a_kind);
  b:=coalesce(t.source_b_player_id,states->t.source_b_tie_key->>t.source_b_kind);
  total:=0; played:=0; diff:=0; w:=NULL; l:=NULL;
  FOR g IN SELECT * FROM public.il_interseason_games WHERE tournament_id=e AND tie_key=t.tie_key LOOP
   total:=total+1;
   IF NOT ready OR g.leg_number>t.legs_required OR
    g.player_a_id IS DISTINCT FROM (CASE WHEN g.leg_number=1 THEN a ELSE b END) OR
    g.player_b_id IS DISTINCT FROM (CASE WHEN g.leg_number=1 THEN b ELSE a END)
   THEN RAISE EXCEPTION 'Stale game %',t.tie_key; END IF;
   IF g.status='approved' THEN
    played:=played+1; diff:=diff+(CASE WHEN g.leg_number=1 THEN 1 ELSE -1 END)*(g.goals_a-g.goals_b);
   END IF;
  END LOOP;
  IF t.disqualified_player_a_id IS NOT NULL THEN
   IF NOT ready OR t.disqualified_player_a_id IS DISTINCT FROM a OR t.disqualified_player_b_id IS DISTINCT FROM b
      OR total<>played OR played>=t.legs_required THEN RAISE EXCEPTION 'Invalid DQ %',t.tie_key; END IF;
  ELSIF NOT ready THEN CONTINUE;
  ELSIF a IS NULL OR b IS NULL THEN w:=coalesce(a,b);
  ELSE
   IF total<>t.legs_required THEN RAISE EXCEPTION 'Incomplete schedule %',t.tie_key; END IF;
   IF played<total THEN CONTINUE; END IF;
   IF diff=0 THEN RAISE EXCEPTION 'Draw'; END IF;
   IF diff>0 THEN w:=a;l:=b; ELSE w:=b;l:=a; END IF;
  END IF;
  states:=states||jsonb_build_object(t.tie_key,jsonb_build_object('winner',w,'loser',l));
  IF t.tie_key='G1-1' THEN reset_needed:=l IS NOT NULL AND w=b; END IF;
  IF (t.tie_key='G1-1' AND NOT reset_needed) OR t.tie_key='G2-1' THEN
   done:=true;result:=jsonb_build_object('champion_player_id',w,'finalist_player_id',l);
  END IF;
 END LOOP;
 IF cnt<>127 OR done IS DISTINCT FROM (NOT EXISTS(SELECT 1 FROM public.il_interseason_games WHERE tournament_id=e AND status='scheduled'))
 THEN RAISE EXCEPTION 'Inconsistent completion'; END IF;
 RETURN result;
END $graph$;
REVOKE ALL ON FUNCTION public.il_dq_graph_v1(uuid) FROM PUBLIC,anon,authenticated,supabase_auth_admin,service_role;
GRANT EXECUTE ON FUNCTION public.il_dq_graph_v1(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.il_interseason_snapshot_v1(p_slug text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp SET timezone = 'UTC'
AS $snapshot$
  SELECT jsonb_build_object(
    'tournament', jsonb_build_object('id', t.id, 'slug', t.slug, 'title', t.title,
      'kind', t.kind, 'participant_count', t.participant_count, 'status', t.status,
      'champion_player_id', t.champion_player_id, 'finalist_player_id', t.finalist_player_id,
      'created_at', t.created_at, 'revision', t.revision,'dq_outcome',t.dq_outcome),
    'participants', coalesce((SELECT jsonb_agg(jsonb_build_object('player_id', p.player_id,
      'display_name_snapshot', p.display_name_snapshot) ORDER BY p.initial_slot, p.player_id)
      FROM public.il_interseason_participants p WHERE p.tournament_id = t.id), '[]'::jsonb),
    'ties', coalesce((SELECT jsonb_agg(jsonb_build_object('tie_key', b.tie_key,
      'bracket', b.bracket, 'round_no', b.round_no, 'position_no', b.position_no,
      'legs_required', b.legs_required, 'special', b.special,
      'source_a_kind', b.source_a_kind, 'source_a_player_id', b.source_a_player_id,
      'source_a_tie_key', b.source_a_tie_key, 'source_b_kind', b.source_b_kind,
      'source_b_player_id', b.source_b_player_id, 'source_b_tie_key', b.source_b_tie_key,
      'disqualified_player_a_id',b.disqualified_player_a_id,'disqualified_player_b_id',b.disqualified_player_b_id,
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

CREATE OR REPLACE FUNCTION public.il_interseason_approve_result_v1(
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
  IF p_slug='iron-cup-ukraine' AND EXISTS(SELECT 1 FROM public.il_interseason_ties WHERE tournament_id=v_id AND disqualified_player_a_id IS NOT NULL) THEN
    IF public.il_dq_graph_v1(v_id) IS DISTINCT FROM v_completion THEN RAISE EXCEPTION 'Invalid DQ completion'; END IF;
    v_champion:=v_completion->>'champion_player_id'; v_finalist:=v_completion->>'finalist_player_id';
    IF jsonb_typeof(v_completion)='object' THEN
      UPDATE public.il_interseason_tournaments SET status='completed',completed_at=now(),updated_at=now(),revision=v_revision+1,
       dq_outcome=v_finalist IS NULL, champion_player_id=v_champion,finalist_player_id=v_finalist WHERE id=v_id;
      INSERT INTO public.il_interseason_awards(tournament_id,award,player_id)
       SELECT v_id,slot,pid FROM (VALUES ('champion',v_champion),('finalist',v_finalist)) q(slot,pid) WHERE pid IS NOT NULL;
    ELSE UPDATE public.il_interseason_tournaments SET updated_at=now(),revision=v_revision+1 WHERE id=v_id;
    END IF;
  ELSE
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
  END IF;
  -- Player profile/history presentation remains deferred to Phase 8.
  INSERT INTO public.il_interseason_audit_events(tournament_id,event_kind,actor_user_id,details)
    VALUES(v_id,'game_approved',p_actor_user_id,jsonb_build_object(
      'actor_discord_id',p_actor_discord_id,'revision_before',v_revision,'revision_after',v_revision+1,
      'game',v_game,'new_games',p_plan->'newGames','completion',v_completion));
  RETURN v_revision + 1;
END
$approve$;

CREATE FUNCTION public.il_interseason_dq_v1(p_slug text,p_expected_revision integer,p_expected_snapshot jsonb,p_plan jsonb,p_reason text,p_actor_user_id uuid,p_actor_discord_id text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $dq$
DECLARE
 ev public.il_interseason_tournaments%ROWTYPE; c jsonb:=p_plan->'command'; k text:=c->>'tieKey';
 undo boolean:=c->>'kind'='undo-double-disqualification'; a text:=c->>'playerA'; b text:=c->>'playerB';
 outcome jsonb; champ text; runner text; finished boolean; affected int; planned jsonb; actual jsonb;
BEGIN
 IF p_slug IS DISTINCT FROM 'iron-cup-ukraine' OR p_actor_user_id IS NULL OR p_actor_discord_id IS NULL
 OR p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 0 AND 2147483646
 OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 OR p_reason ~ '[[:cntrl:]]'
 OR coalesce(c->>'kind','') NOT IN ('double-disqualify','undo-double-disqualification')
 OR a IS NULL OR b IS NULL OR a=b OR k IS NULL
 OR jsonb_typeof(p_plan->'removedGames') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_plan->'newGames') IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid DQ request'; END IF;
 PERFORM public.il_verified_request_discord_v53(p_actor_user_id,p_actor_discord_id);
 SELECT * INTO STRICT ev FROM public.il_interseason_tournaments WHERE slug=p_slug AND kind='double_elimination' AND participant_count=64 FOR UPDATE;
 IF ev.revision<>p_expected_revision OR (ev.status<>'active' AND NOT undo) THEN RAISE EXCEPTION 'Stale revision' USING ERRCODE='40001'; END IF;
 PERFORM 1 FROM public.il_interseason_games WHERE tournament_id=ev.id ORDER BY tie_key,leg_number FOR UPDATE;
 IF public.il_interseason_snapshot_v1(p_slug) IS DISTINCT FROM p_expected_snapshot THEN RAISE EXCEPTION 'Stale snapshot' USING ERRCODE='40001'; END IF;
 IF public.il_dq_graph_v1(ev.id) IS DISTINCT FROM (CASE WHEN ev.status='active' THEN 'null'::jsonb ELSE jsonb_build_object('champion_player_id',ev.champion_player_id,'finalist_player_id',ev.finalist_player_id) END)
 THEN RAISE EXCEPTION 'Invalid existing podium'; END IF;
 IF NOT undo AND NOT EXISTS(SELECT 1 FROM public.il_interseason_games g WHERE g.tournament_id=ev.id AND g.tie_key=k AND g.status='scheduled'
 AND g.player_a_id=CASE WHEN g.leg_number=1 THEN a ELSE b END AND g.player_b_id=CASE WHEN g.leg_number=1 THEN b ELSE a END)
 THEN RAISE EXCEPTION 'Pair no longer open'; END IF;
 PERFORM 1 FROM public.il_result_request_revisions r WHERE r.state IN ('pending','reserved')
 AND r.target_key IN (SELECT 'interseason:'||ev.id::text||':'||(x->>'tie_key')||':'||(x->>'leg_number') FROM jsonb_array_elements(p_plan->'removedGames') x)
 ORDER BY r.target_key,r.id FOR UPDATE;
 IF FOUND THEN RAISE EXCEPTION 'Pending request' USING ERRCODE='P2020'; END IF;
 UPDATE public.il_interseason_ties SET disqualified_player_a_id=CASE WHEN NOT undo THEN a END,
 disqualified_player_b_id=CASE WHEN NOT undo THEN b END WHERE tournament_id=ev.id AND tie_key=k AND
 ((undo AND disqualified_player_a_id=a AND disqualified_player_b_id=b) OR (NOT undo AND disqualified_player_a_id IS NULL));
 IF NOT FOUND THEN RAISE EXCEPTION 'DQ mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_plan->'removedGames') x JOIN jsonb_array_elements(p_plan->'newGames') y
 ON x->>'tie_key'=y->>'tie_key' AND x->>'leg_number'=y->>'leg_number' AND x->>'player_a_id'=y->>'player_a_id' AND x->>'player_b_id'=y->>'player_b_id')
 THEN RAISE EXCEPTION 'Unnecessary schedule change'; END IF;
 DELETE FROM public.il_interseason_games g USING jsonb_to_recordset(p_plan->'removedGames') x(tie_key text,leg_number int,player_a_id text,player_b_id text)
 WHERE g.tournament_id=ev.id AND g.status='scheduled' AND (g.tie_key,g.leg_number,g.player_a_id,g.player_b_id)=(x.tie_key,x.leg_number,x.player_a_id,x.player_b_id);
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>jsonb_array_length(p_plan->'removedGames') THEN RAISE EXCEPTION 'Scheduled rows changed'; END IF;
 INSERT INTO public.il_interseason_games(tournament_id,tie_key,leg_number,player_a_id,player_b_id)
 SELECT ev.id,x.tie_key,x.leg_number,x.player_a_id,x.player_b_id FROM jsonb_to_recordset(p_plan->'newGames') x(tie_key text,leg_number smallint,player_a_id text,player_b_id text);
 outcome:=public.il_dq_graph_v1(ev.id); finished:=outcome<>'null'::jsonb;
 champ:=outcome->>'champion_player_id'; runner:=outcome->>'finalist_player_id';
 IF (undo AND finished) OR runner IS NOT NULL OR p_plan->'completion' IS DISTINCT FROM
 jsonb_build_object('status',CASE WHEN finished THEN 'completed' ELSE 'active' END,'champion_player_id',champ,'finalist_player_id',runner)
 THEN RAISE EXCEPTION 'Inconsistent final'; END IF;
 IF ev.status='completed' THEN
  DELETE FROM public.il_interseason_awards WHERE tournament_id=ev.id AND ev.dq_outcome AND award='champion' AND player_id=ev.champion_player_id;
  IF NOT ev.dq_outcome OR (ev.champion_player_id IS NOT NULL AND NOT FOUND) THEN RAISE EXCEPTION 'Protected awards'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.il_interseason_awards WHERE tournament_id=ev.id) THEN RAISE EXCEPTION 'Unexpected awards'; END IF;
 UPDATE public.il_interseason_tournaments SET revision=ev.revision+1,updated_at=now(),dq_outcome=finished,
 status=CASE WHEN finished THEN 'completed' ELSE 'active' END,completed_at=CASE WHEN finished THEN now() END,
 champion_player_id=champ,finalist_player_id=runner WHERE id=ev.id;
 IF champ IS NOT NULL THEN INSERT INTO public.il_interseason_awards(tournament_id,award,player_id) VALUES(ev.id,'champion',champ); END IF;
 actual:=public.il_interseason_snapshot_v1(p_slug); planned:=p_plan->'afterSnapshot';
 IF (actual-'ties'-'games') IS DISTINCT FROM (planned-'ties'-'games') OR
 (SELECT jsonb_agg(x ORDER BY x->>'tie_key') FROM jsonb_array_elements(planned->'ties') x) IS DISTINCT FROM actual->'ties' OR
 (SELECT jsonb_agg(x ORDER BY x->>'tie_key',x->>'leg_number') FROM jsonb_array_elements(planned->'games') x) IS DISTINCT FROM actual->'games'
 THEN RAISE EXCEPTION 'Unexpected DQ state'; END IF;
 INSERT INTO public.il_interseason_audit_events(tournament_id,event_kind,actor_user_id,details)
 VALUES(ev.id,c->>'kind',p_actor_user_id,jsonb_build_object('actor_discord_id',p_actor_discord_id,'reason',btrim(p_reason),'command',c,'revision_before',ev.revision,'revision_after',ev.revision+1,'removed',p_plan->'removedGames','added',p_plan->'newGames','awards_before',p_expected_snapshot->'awards','completion',outcome));
 RETURN ev.revision+1;
END $dq$;
REVOKE ALL ON FUNCTION public.il_interseason_dq_v1(text,integer,jsonb,jsonb,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_interseason_dq_v1(text,integer,jsonb,jsonb,text,uuid,text) TO service_role;
DO $post$
DECLARE s jsonb:=public.il_interseason_snapshot_v1('iron-cup-ukraine');
 f regprocedure:='public.il_interseason_dq_v1(text,integer,jsonb,jsonb,text,uuid,text)'::regprocedure;
BEGIN
 IF s IS NULL OR public.il_dq_graph_v1((s->'tournament'->>'id')::uuid) IS DISTINCT FROM 'null'::jsonb OR
 jsonb_array_length(s->'ties')<>127 OR jsonb_array_length(s->'participants')<>64 OR s->'awards'<>'[]'::jsonb
 OR has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute') OR NOT has_function_privilege('service_role',f,'execute')
 THEN RAISE EXCEPTION 'Postflight failed'; END IF;
END $post$;
NOTIFY pgrst,'reload schema';
SELECT 'PHASE20_SCHEMA_CHECK_OK' AS verification;
ROLLBACK;
