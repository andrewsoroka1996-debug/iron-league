-- REVIEW ONLY: extends 7A. Do not execute before Phase 9 preflight, tests and explicit approval.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 7B REVIEW ONLY: real PostgreSQL, Storage, writer and ACL audit required'; END $blocked$;
DO $preflight$ BEGIN
 IF to_regclass('public.il_result_request_revisions') IS NULL OR to_regprocedure('public.il_result_target_v2(text)') IS NULL OR
    to_regprocedure('public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text)') IS NULL THEN RAISE EXCEPTION '7A/5F5 missing'; END IF;
 IF EXISTS(SELECT 1 FROM public.il_result_request_revisions) THEN RAISE EXCEPTION 'Unexpected existing request data'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid='public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text)'::regprocedure AND md5(p.prosrc)='bddcef53c745e528f810fdbc6f107a72' AND NOT p.prosecdef) THEN RAISE EXCEPTION 'Official interseason routine changed'; END IF;
END $preflight$;
LOCK TABLE public.matches,public.il_interseason_tournaments,public.il_interseason_games IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.il_result_request_revisions IN SHARE ROW EXCLUSIVE MODE;
-- Metadata is not proof of physical Storage bytes. No cleanup and no direct Storage DML.
CREATE FUNCTION public.il_result_evidence_ready_v2(r public.il_result_request_revisions)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 SELECT r.evidence_path IS NOT NULL AND r.evidence_path='v2/'||r.id::text||'.webp' AND r.submitted_at IS NOT NULL AND EXISTS (
   SELECT 1 FROM storage.buckets b JOIN storage.objects o ON o.bucket_id=b.id
    WHERE b.id='iron-result-evidence-v2' AND NOT b.public AND b.file_size_limit=3145728
      AND b.allowed_mime_types=ARRAY['image/webp']::text[] AND o.name=r.evidence_path
      AND o.metadata->>'size'=r.evidence_bytes::text AND o.metadata->>'mimetype'='image/webp');
$$;
-- RPC is server-only. Owner is rechecked in DB; admin must first pass server Discord allowlist + password.
-- Never returns opponent's evidence or full history to a player. Bounded 60, 61st row signals truncation.
CREATE FUNCTION public.il_result_request_read_v2(p_scope text,p_player text,p_user uuid,p_discord text,p_id uuid,p_filter text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE rows jsonb;
BEGIN
 IF p_scope='player' THEN
   PERFORM public.il_result_owner_v2(p_player,p_user,p_discord);
   IF p_filter NOT IN ('history','inspect','evidence') THEN RAISE EXCEPTION 'Invalid owner filter'; END IF;
 ELSIF p_scope='admin' AND p_player IS NULL THEN
   PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
   IF p_filter NOT IN ('pending','reserved','history','inspect','evidence') THEN RAISE EXCEPTION 'Invalid admin filter'; END IF;
 ELSE RAISE EXCEPTION 'Invalid scope'; END IF;
 IF p_filter IS NULL OR (p_id IS NOT NULL) IS DISTINCT FROM (p_filter IN ('inspect','evidence')) THEN RAISE EXCEPTION 'Invalid read target'; END IF;
 -- Bounded rows first, then current catalogue labels. Never replace the immutable stored IDs.
 WITH picked AS (
   SELECT r.* FROM public.il_result_request_revisions r
   WHERE (p_scope='admin' OR (r.auth_user_id,r.player_id,r.discord_id)=(p_user,p_player,p_discord))
     AND (p_id IS NULL OR r.id=p_id)
     AND (p_filter IN ('inspect','evidence') OR p_filter='history' AND (p_scope='player' OR r.state NOT IN ('pending','reserved')) OR r.state=p_filter)
   ORDER BY CASE WHEN p_filter IN ('pending','reserved') THEN r.created_at END ASC,
     CASE WHEN p_filter NOT IN ('pending','reserved') THEN r.created_at END DESC,r.id LIMIT 61
 ), labelled AS (
   SELECT r.*,CASE WHEN p_filter='evidence' THEN public.il_result_evidence_ready_v2((SELECT x FROM public.il_result_request_revisions x WHERE x.id=r.id)) ELSE false END AS evidence_ready,
     (SELECT CASE WHEN count(*)=1 THEN max(n.nickname) END FROM (SELECT nickname FROM public.il_legacy_players WHERE id=r.player_a UNION ALL SELECT nickname FROM public.player_profiles WHERE id=r.player_a) n) AS name_a,
     (SELECT CASE WHEN count(*)=1 THEN max(n.nickname) END FROM (SELECT nickname FROM public.il_legacy_players WHERE id=r.player_b UNION ALL SELECT nickname FROM public.player_profiles WHERE id=r.player_b) n) AS name_b,
     CASE WHEN split_part(r.target_key,':',1)='season' THEN (
       SELECT concat_ws(' · ','Сезон '||m.season::text,CASE m.competition WHEN 'division' THEN m.division::text||' Дивізіон' WHEN 'champions-league' THEN 'Ліга чемпіонів' WHEN 'europa-league' THEN 'Ліга Європи' WHEN 'conference-league' THEN 'Ліга конференцій' WHEN 'associations-cup' THEN 'Кубок асоціацій' WHEN 'associations-league' THEN 'Ліга асоціацій' WHEN 'season-qualification' THEN 'Кваліфікація сезону' WHEN 'european-super-cup' THEN 'Суперкубок Європи' ELSE m.competition END,
         CASE m.stage WHEN 'quarterfinal' THEN 'Чвертьфінал' WHEN 'semifinal' THEN 'Півфінал' WHEN 'round-of-16' THEN '1/8 фіналу' WHEN 'final' THEN 'Фінал' ELSE m.stage END,
         CASE WHEN m.round IS NOT NULL THEN 'Тур / пара '||m.round::text END,CASE WHEN m.leg IS NOT NULL THEN 'Матч '||m.leg::text END)
       FROM public.matches m WHERE m.id::text=split_part(r.target_key,':',2) AND m.season=4 AND m.home_id=r.player_a AND m.away_id=r.player_b AND m.participant_type='player'
     ) ELSE (SELECT concat_ws(' · ',e.title,split_part(r.target_key,':',3),'Матч '||split_part(r.target_key,':',4)) FROM public.il_interseason_tournaments e WHERE e.id::text=split_part(r.target_key,':',2)) END AS match_label
   FROM picked r
 )
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY CASE WHEN p_filter IN ('pending','reserved') THEN q.created_at END ASC,CASE WHEN p_filter NOT IN ('pending','reserved') THEN q.created_at END DESC,q.id),'[]'::jsonb) INTO rows FROM labelled q;
 RETURN rows;
END $$;
-- Exact immutable request UUID is the revision token. Actor->source (event then game)->request locks.
-- Mark approved BEFORE official write, in the SAME transaction; 7A triggers close competing reservations.
-- If official result fails, all changes, including approval and downstream changes, roll back.
CREATE FUNCTION public.il_result_request_decide_v2(p_id uuid,p_action text,p_reason text,p_user uuid,p_discord text,p_slug text,p_expected_revision integer,p_expected_snapshot jsonb,p_plan jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r public.il_result_request_revisions%ROWTYPE; t jsonb; k text[]; v_game jsonb; v_count integer; v_revision integer;
BEGIN
 IF p_id IS NULL OR p_action IS NULL OR p_action NOT IN ('approve','reject','cancel') OR
   (p_action='approve' AND p_reason IS NOT NULL) OR (p_action<>'approve' AND (p_reason IS NULL OR p_reason<>btrim(p_reason) OR length(p_reason) NOT BETWEEN 8 AND 500)) THEN RAISE EXCEPTION 'Invalid decision'; END IF;
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 SELECT * INTO r FROM public.il_result_request_revisions WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request missing'; END IF;
 -- Recheck the author BEFORE source locks on approval. Rejection/abandoned-reservation cancellation remain available after an author loses access.
 IF p_action='approve' THEN PERFORM public.il_result_owner_v2(r.player_id,r.auth_user_id,r.discord_id); END IF;
 t:=public.il_result_target_v2(r.target_key);
 SELECT * INTO r FROM public.il_result_request_revisions WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.state IS DISTINCT FROM (CASE WHEN p_action='cancel' THEN 'reserved' ELSE 'pending' END) THEN RAISE EXCEPTION 'Request changed' USING ERRCODE='40001'; END IF;
 IF t IS NULL OR (t->>'generation',t->>'playerA',t->>'playerB') IS DISTINCT FROM (r.generation,r.player_a,r.player_b) THEN RAISE EXCEPTION 'Source changed' USING ERRCODE='40001'; END IF;
 k:=string_to_array(r.target_key,':');
 IF p_action<>'approve' OR k[1]='season' THEN
   IF p_slug IS NOT NULL OR p_expected_revision IS NOT NULL OR p_expected_snapshot IS NOT NULL OR p_plan IS NOT NULL THEN RAISE EXCEPTION 'Unexpected plan'; END IF;
 END IF;
 IF p_action<>'approve' THEN
   UPDATE public.il_result_request_revisions SET state=CASE WHEN p_action='cancel' THEN 'cancelled' ELSE 'rejected' END,
     resolved_at=clock_timestamp(),decided_by=p_user,decided_discord_id=p_discord,decision_reason=p_reason WHERE id=p_id RETURNING * INTO r;
   IF p_action='reject' THEN
     UPDATE public.il_result_request_revisions SET state='superseded',resolved_at=clock_timestamp(),decision_reason='Попередню версію відхилено адміністрацією.' WHERE target_key=r.target_key AND state='reserved' AND previous_id=r.id;
   END IF;
   RETURN to_jsonb(r);
 END IF;
 IF r.evidence_path IS NOT NULL AND NOT public.il_result_evidence_ready_v2(r) THEN RAISE EXCEPTION 'Evidence metadata unavailable'; END IF;
 IF k[1]='interseason' THEN
   v_game:=p_plan->'gameUpdate';
   IF p_slug IS NULL OR p_expected_revision IS NULL OR p_expected_snapshot IS NULL OR p_plan IS NULL OR
      NOT EXISTS(SELECT 1 FROM public.il_interseason_tournaments e WHERE e.id=k[2]::uuid AND e.slug=p_slug AND e.revision=p_expected_revision AND e.status='active') OR
      (v_game->>'tie_key',v_game->>'leg_number',v_game->>'player_a_id',v_game->>'player_b_id',v_game->>'goals_a',v_game->>'goals_b',v_game->>'status')
      IS DISTINCT FROM (k[3],k[4],r.player_a,r.player_b,r.goals_a::text,r.goals_b::text,'approved'::text) THEN RAISE EXCEPTION 'Plan does not match request' USING ERRCODE='40001'; END IF;
 ELSIF k[1]<>'season' THEN RAISE EXCEPTION 'Unknown source'; END IF;
 UPDATE public.il_result_request_revisions SET state='approved',resolved_at=clock_timestamp(),decided_by=p_user,decided_discord_id=p_discord WHERE id=p_id RETURNING * INTO r;
 IF k[1]='season' THEN
   -- Same scheduled->finished row transition as existing /api/admin/match and /api/admin/result.
   -- Existing season-side DB triggers and separate competition advancement/finalization stay authoritative.
   UPDATE public.matches m SET home_goals=r.goals_a,away_goals=r.goals_b,status='finished',played_at=clock_timestamp()
     WHERE m.id::text=k[2] AND m.season=4 AND m.participant_type='player' AND m.status='scheduled'
       AND m.home_id=r.player_a AND m.away_id=r.player_b AND m.home_goals IS NULL AND m.away_goals IS NULL;
   GET DIAGNOSTICS v_count=ROW_COUNT;
   IF v_count<>1 THEN RAISE EXCEPTION 'Official match changed' USING ERRCODE='40001'; END IF;
 ELSE
   v_revision:=public.il_interseason_approve_result_v1(p_slug,p_expected_revision,p_expected_snapshot,p_plan,p_user,p_discord);
   IF v_revision IS DISTINCT FROM p_expected_revision+1 THEN RAISE EXCEPTION 'Unexpected official revision'; END IF;
 END IF;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.il_result_evidence_ready_v2(public.il_result_request_revisions),public.il_result_request_read_v2(text,text,uuid,text,uuid,text),public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
ROLLBACK;
