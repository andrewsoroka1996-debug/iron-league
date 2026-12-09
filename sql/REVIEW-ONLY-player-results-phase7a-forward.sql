-- REVIEW ONLY. Requires Phase 5F2/F3 + 5F4/F5 and reviewed private evidence bucket.
-- No activation, legacy result-table replacement, official score mutation or Storage DML.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 7A REVIEW ONLY: approval integration, real PG17, Storage and ACL checks required'; END $blocked$;

-- Fresh namespace. Do not silently migrate test-only submissions into Production.
DO $preflight$
BEGIN
  IF to_regclass('public.matches') IS NULL OR to_regclass('public.il_interseason_games') IS NULL OR
     to_regclass('public.il_interseason_tournaments') IS NULL OR
     to_regprocedure('public.il_verified_request_discord_v53(uuid,text)') IS NULL OR
     to_regclass('public.player_result_submissions') IS NOT NULL OR
     to_regclass('public.player_result_submission_versions') IS NOT NULL OR
     to_regclass('public.player_result_submission_decisions') IS NOT NULL OR
     to_regprocedure('public.submit_player_result_requests(uuid,text,jsonb)') IS NOT NULL OR
     to_regprocedure('public.admin_decide_player_result_submission(uuid,text,integer,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected source or legacy submission schema: review first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='iron-result-evidence-v2' AND NOT public
    AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
    EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2') THEN
    RAISE EXCEPTION 'Exact empty private evidence bucket required';
  END IF;
END $preflight$;
LOCK TABLE public.matches, public.il_interseason_tournaments, public.il_interseason_games IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE public.il_result_target_generations (
  target_key text PRIMARY KEY CHECK (length(target_key) BETWEEN 1 AND 200),
  generation bigint NOT NULL CHECK (generation > 0)
);
-- Every attempt is durable BEFORE external upload. Each amendment is a new UUID.
-- The old pending version remains valid until a new version is finalized atomically.
CREATE TABLE public.il_result_request_revisions (
  id uuid PRIMARY KEY,
  target_key text NOT NULL CHECK (length(target_key) BETWEEN 1 AND 200),
  generation text NOT NULL CHECK (generation ~ '^(0|[1-9][0-9]{0,18})$'),
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  discord_id text NOT NULL CHECK (discord_id ~ '^[0-9]{17,20}$'),
  player_id text NOT NULL CHECK (player_id ~ '^[a-z0-9-]{1,80}$'),
  player_a text NOT NULL CHECK (player_a ~ '^[a-z0-9-]{1,80}$'),
  player_b text NOT NULL CHECK (player_b ~ '^[a-z0-9-]{1,80}$'),
  goals_a integer NOT NULL CHECK (goals_a BETWEEN 0 AND 99),
  goals_b integer NOT NULL CHECK (goals_b BETWEEN 0 AND 99),
  previous_id uuid REFERENCES public.il_result_request_revisions(id) ON DELETE RESTRICT,
  previous_state text CHECK (previous_state IN ('pending','rejected')),
  evidence_path text UNIQUE,
  evidence_sha256 text,
  evidence_bytes integer,
  no_evidence_reason text,
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','pending','amended','rejected','approved','superseded','cancelled')),
  decision_reason text,
  decided_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_discord_id text CHECK (decided_discord_id ~ '^[0-9]{17,20}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  submitted_at timestamptz,
  resolved_at timestamptz,
  CHECK (player_a<>player_b AND player_id IN (player_a,player_b)),
  CHECK ((previous_id IS NULL)=(previous_state IS NULL)),
  CHECK (previous_id IS NULL OR previous_id<>id),
  CHECK ((evidence_path IS NOT NULL AND evidence_path='v2/'||id::text||'.webp' AND evidence_sha256 IS NOT NULL AND evidence_sha256 ~ '^[0-9a-f]{64}$' AND evidence_bytes IS NOT NULL AND evidence_bytes BETWEEN 1 AND 3145728 AND no_evidence_reason IS NULL)
    OR (evidence_path IS NULL AND evidence_sha256 IS NULL AND evidence_bytes IS NULL AND no_evidence_reason IS NOT NULL AND length(btrim(no_evidence_reason)) BETWEEN 12 AND 1000)),
  CHECK ((state='reserved' AND submitted_at IS NULL AND resolved_at IS NULL) OR
    (state='pending' AND submitted_at IS NOT NULL AND resolved_at IS NULL) OR
    (state IN ('approved','rejected','amended') AND submitted_at IS NOT NULL AND resolved_at IS NOT NULL) OR
    (state IN ('superseded','cancelled') AND resolved_at IS NOT NULL)),
  CHECK ((decided_by IS NULL)=(decided_discord_id IS NULL)),
  CHECK (state NOT IN ('approved','rejected') OR decided_by IS NOT NULL),
  CHECK (state<>'rejected' OR (decision_reason IS NOT NULL AND length(btrim(decision_reason)) BETWEEN 8 AND 500))
);
CREATE UNIQUE INDEX il_result_one_pending ON public.il_result_request_revisions(target_key) WHERE state='pending';
CREATE UNIQUE INDEX il_result_one_reserved ON public.il_result_request_revisions(target_key) WHERE state='reserved';
CREATE INDEX il_result_request_author ON public.il_result_request_revisions(auth_user_id,created_at DESC);
CREATE INDEX il_result_request_target_history ON public.il_result_request_revisions(target_key,created_at DESC,id DESC);
ALTER TABLE public.il_result_target_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_result_target_generations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_result_request_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_result_request_revisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_result_target_generations,public.il_result_request_revisions FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

-- The exact authenticated owner is rechecked in SQL; no editable metadata or client actor.
CREATE FUNCTION public.il_result_owner_v2(p_player text,p_user uuid,p_discord text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF p_player IS NULL OR p_player !~ '^[a-z0-9-]{1,80}$' OR p_user IS NULL OR
     ((EXISTS(SELECT 1 FROM public.il_legacy_players WHERE id=p_player))=(EXISTS(SELECT 1 FROM public.player_profiles WHERE id=p_player))) THEN
    RAISE EXCEPTION 'Invalid or ambiguous player';
  END IF;
  PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
  PERFORM 1 FROM public.player_discord_links WHERE auth_user_id=p_user AND player_id=p_player AND discord_user_id=p_discord FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ownership changed'; END IF;
END $$;

-- Lock order for result commands: source row (event then game for interseason), then request rows.
-- Generation survives delete/recreate and ABA, unlike comparing only the current participants.
-- Only real current-season personal fixtures or actual scheduled interseason games qualify.
CREATE FUNCTION public.il_result_target_v2(p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text[]; a text; b text; g text; e uuid;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' OR p_key IS NULL THEN RAISE EXCEPTION 'Invalid transaction or target'; END IF;
  k:=string_to_array(p_key,':');
  IF cardinality(k)=2 AND k[1]='season' AND k[2] ~ '^[A-Za-z0-9_-]{1,128}$' THEN
    SELECT m.home_id,m.away_id INTO a,b FROM public.matches m WHERE m.id::text=k[2] AND m.season=4 AND m.participant_type='player'
      AND m.status='scheduled' AND m.home_goals IS NULL AND m.away_goals IS NULL FOR UPDATE;
  ELSIF cardinality(k)=4 AND k[1]='interseason' AND k[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND k[3] ~ '^[ULG][1-9][0-9]?-[1-9][0-9]?$' AND k[4] IN ('1','2') THEN
    SELECT t.id INTO e FROM public.il_interseason_tournaments t WHERE t.id=k[2]::uuid AND t.kind='double_elimination' AND t.status='active' FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT x.player_a_id,x.player_b_id INTO a,b FROM public.il_interseason_games x WHERE x.tournament_id=e AND x.tie_key=k[3] AND x.leg_number=k[4]::smallint
      AND x.status='scheduled' AND x.goals_a IS NULL AND x.goals_b IS NULL FOR UPDATE;
  ELSE RETURN NULL;
  END IF;
  IF NOT FOUND OR a IS NULL OR b IS NULL OR a=b OR a !~ '^[a-z0-9-]{1,80}$' OR b !~ '^[a-z0-9-]{1,80}$' THEN RETURN NULL; END IF;
  SELECT generation::text INTO g FROM public.il_result_target_generations WHERE target_key=p_key;
  RETURN jsonb_build_object('key',p_key,'generation',coalesce(g,'0'),'playerA',a,'playerB',b);
END $$;

-- Manual official result, administrative closure, replacement, withdrawal, recreation or revert
-- invalidates both reserved and pending versions in the SAME source transaction.
-- Approved history is not erased. No result changes are made by these triggers.
CREATE FUNCTION public.il_result_invalidate_v2(p_key text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO public.il_result_target_generations AS g(target_key,generation) VALUES(p_key,1)
    ON CONFLICT(target_key) DO UPDATE SET generation=g.generation+1;
  UPDATE public.il_result_request_revisions SET state='superseded',resolved_at=clock_timestamp(),decision_reason='Матч або його офіційний стан змінився.'
    WHERE target_key=p_key AND state IN ('reserved','pending');
END $$;
CREATE FUNCTION public.il_result_source_changed_v2()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_key text; new_key text;
BEGIN
  IF TG_OP='UPDATE' THEN IF to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NULL; END IF; END IF;
  IF TG_TABLE_SCHEMA<>'public' THEN RAISE EXCEPTION 'Unexpected result trigger source'; END IF;
  IF TG_TABLE_NAME='matches' THEN
    IF TG_OP<>'INSERT' THEN IF OLD.season=4 AND OLD.participant_type='player' THEN old_key:='season:'||OLD.id::text; END IF; END IF;
    IF TG_OP<>'DELETE' THEN IF NEW.season=4 AND NEW.participant_type='player' THEN new_key:='season:'||NEW.id::text; END IF; END IF;
  ELSIF TG_TABLE_NAME='il_interseason_games' THEN
    IF TG_OP<>'INSERT' THEN old_key:='interseason:'||OLD.tournament_id::text||':'||OLD.tie_key||':'||OLD.leg_number::text; END IF;
    IF TG_OP<>'DELETE' THEN new_key:='interseason:'||NEW.tournament_id::text||':'||NEW.tie_key||':'||NEW.leg_number::text; END IF;
  ELSE RAISE EXCEPTION 'Unexpected result trigger source';
  END IF;
  IF old_key IS NOT NULL THEN PERFORM public.il_result_invalidate_v2(old_key); END IF;
  IF new_key IS NOT NULL AND new_key IS DISTINCT FROM old_key THEN PERFORM public.il_result_invalidate_v2(new_key); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER il_result_matches_changed_v2 AFTER INSERT OR UPDATE OR DELETE ON public.matches FOR EACH ROW EXECUTE FUNCTION public.il_result_source_changed_v2();
CREATE TRIGGER il_result_interseason_changed_v2 AFTER INSERT OR UPDATE OR DELETE ON public.il_interseason_games FOR EACH ROW EXECUTE FUNCTION public.il_result_source_changed_v2();

-- Owner-only target/status. The opponent sees only busy/pending, never the evidence, author or score.
CREATE FUNCTION public.il_result_request_snapshot_v2(p_player text,p_user uuid,p_discord text,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t jsonb; p public.il_result_request_revisions%ROWTYPE; r public.il_result_request_revisions%ROWTYPE;
BEGIN
  PERFORM public.il_result_owner_v2(p_player,p_user,p_discord);
  t:=public.il_result_target_v2(p_key);
  IF t IS NULL OR p_player NOT IN (t->>'playerA',t->>'playerB') THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.il_result_request_revisions WHERE target_key=p_key AND state='pending';
  SELECT * INTO r FROM public.il_result_request_revisions WHERE target_key=p_key AND state='reserved';
  IF p.id IS NULL THEN
    SELECT * INTO p FROM public.il_result_request_revisions WHERE target_key=p_key AND generation=t->>'generation'
      AND auth_user_id=p_user AND player_id=p_player AND discord_id=p_discord AND state='rejected' ORDER BY created_at DESC,id DESC LIMIT 1;
  END IF;
  RETURN t||jsonb_build_object('pending',coalesce(p.state='pending',false),'busy',r.id IS NOT NULL,
    'previousId',CASE WHEN (p.auth_user_id,p.player_id,p.discord_id)=(p_user,p_player,p_discord) THEN p.id ELSE NULL END,
    'ownReservedId',CASE WHEN (r.auth_user_id,r.player_id,r.discord_id)=(p_user,p_player,p_discord) THEN r.id ELSE NULL END);
END $$;

CREATE FUNCTION public.il_result_request_reserve_v2(p_id uuid,p_player text,p_user uuid,p_discord text,p_key text,p_generation text,p_a text,p_b text,p_ga integer,p_gb integer,p_previous uuid,p_hash text,p_bytes integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t jsonb; p public.il_result_request_revisions%ROWTYPE; r public.il_result_request_revisions%ROWTYPE; path text;
BEGIN
  IF p_id IS NULL OR p_ga IS NULL OR p_gb IS NULL OR p_ga NOT BETWEEN 0 AND 99 OR p_gb NOT BETWEEN 0 AND 99 OR
    NOT ((p_hash IS NOT NULL AND p_hash ~ '^[0-9a-f]{64}$' AND p_bytes IS NOT NULL AND p_bytes BETWEEN 1 AND 3145728 AND p_reason IS NULL) OR
         (p_hash IS NULL AND p_bytes IS NULL AND p_reason IS NOT NULL AND length(btrim(p_reason)) BETWEEN 12 AND 1000)) THEN RAISE EXCEPTION 'Invalid result payload'; END IF;
  PERFORM public.il_result_owner_v2(p_player,p_user,p_discord);
  -- Preserve prior 100/hour per author limit, counting every reserved version, including uncertain attempts.
  PERFORM pg_advisory_xact_lock(hashtextextended('il_result_author:'||p_user::text,0));
  IF (SELECT count(*) FROM public.il_result_request_revisions WHERE auth_user_id=p_user AND created_at>clock_timestamp()-interval '1 hour')>=100 THEN RAISE EXCEPTION 'Result request quota'; END IF;
  t:=public.il_result_target_v2(p_key);
  IF t IS NULL OR (t->>'generation',t->>'playerA',t->>'playerB') IS DISTINCT FROM (p_generation,p_a,p_b) OR p_player NOT IN (p_a,p_b) THEN RAISE EXCEPTION 'Stale or foreign match'; END IF;
  IF EXISTS (SELECT 1 FROM public.il_result_request_revisions WHERE target_key=p_key AND state='reserved') THEN RAISE EXCEPTION 'Result request busy'; END IF;
  SELECT * INTO p FROM public.il_result_request_revisions WHERE target_key=p_key AND state='pending' FOR UPDATE;
  IF FOUND AND (p.auth_user_id,p.player_id,p.discord_id,p.generation) IS DISTINCT FROM (p_user,p_player,p_discord,p_generation) THEN RAISE EXCEPTION 'Other author or stale request'; END IF;
  IF NOT FOUND THEN
    SELECT * INTO p FROM public.il_result_request_revisions WHERE target_key=p_key AND generation=p_generation
      AND auth_user_id=p_user AND player_id=p_player AND discord_id=p_discord AND state='rejected' ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
  END IF;
  IF p.id IS DISTINCT FROM p_previous THEN RAISE EXCEPTION 'Stale request revision'; END IF;
  IF p_hash IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='iron-result-evidence-v2' AND NOT public
      AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) THEN RAISE EXCEPTION 'Private evidence bucket changed'; END IF;
    path:='v2/'||p_id::text||'.webp';
    IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2' AND name=path) THEN RAISE EXCEPTION 'Evidence path already used'; END IF;
  END IF;
  INSERT INTO public.il_result_request_revisions(id,target_key,generation,auth_user_id,discord_id,player_id,player_a,player_b,goals_a,goals_b,previous_id,previous_state,evidence_path,evidence_sha256,evidence_bytes,no_evidence_reason)
    VALUES(p_id,p_key,p_generation,p_user,p_discord,p_player,p_a,p_b,p_ga,p_gb,p_previous,p.state,path,p_hash,p_bytes,p_reason) RETURNING * INTO r;
  -- A duplicate ID fails the insert; no replay can grant another upload.
  RETURN jsonb_build_object('created',true,'row',to_jsonb(r));
END $$;

CREATE FUNCTION public.il_result_request_finalize_v2(p_id uuid,p_player text,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r public.il_result_request_revisions%ROWTYPE; p public.il_result_request_revisions%ROWTYPE; t jsonb;
BEGIN
  PERFORM public.il_result_owner_v2(p_player,p_user,p_discord);
  SELECT * INTO r FROM public.il_result_request_revisions WHERE id=p_id AND auth_user_id=p_user AND player_id=p_player AND discord_id=p_discord;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.state<>'reserved' THEN RETURN to_jsonb(r); END IF;
  t:=public.il_result_target_v2(r.target_key);
  SELECT * INTO r FROM public.il_result_request_revisions WHERE id=p_id AND auth_user_id=p_user AND player_id=p_player AND discord_id=p_discord FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.state<>'reserved' THEN RETURN to_jsonb(r); END IF;
  IF t IS NULL OR (t->>'generation',t->>'playerA',t->>'playerB') IS DISTINCT FROM (r.generation,r.player_a,r.player_b) THEN RAISE EXCEPTION 'Stale source'; END IF;
  IF r.previous_id IS NOT NULL THEN
    SELECT * INTO p FROM public.il_result_request_revisions WHERE id=r.previous_id FOR UPDATE;
    IF NOT FOUND OR (p.target_key,p.generation,p.auth_user_id,p.player_id,p.discord_id,p.state) IS DISTINCT FROM
      (r.target_key,r.generation,p_user,p_player,p_discord,r.previous_state) THEN RAISE EXCEPTION 'Previous request changed'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_result_request_revisions WHERE target_key=r.target_key AND state='pending' AND id IS DISTINCT FROM r.previous_id) THEN RAISE EXCEPTION 'Pending request changed'; END IF;
  IF r.evidence_path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='iron-result-evidence-v2' AND NOT public
    AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) THEN RAISE EXCEPTION 'Private evidence bucket changed'; END IF;
  IF r.evidence_path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='iron-result-evidence-v2' AND o.name=r.evidence_path
      AND o.metadata->>'size'=r.evidence_bytes::text AND o.metadata->>'mimetype'='image/webp') THEN RAISE EXCEPTION 'Unconfirmed evidence metadata'; END IF;
  IF r.previous_state='pending' THEN UPDATE public.il_result_request_revisions SET state='amended',resolved_at=clock_timestamp() WHERE id=r.previous_id; END IF;
  UPDATE public.il_result_request_revisions SET state='pending',submitted_at=clock_timestamp() WHERE id=p_id RETURNING * INTO r;
  RETURN to_jsonb(r);
END $$;

-- Exact author recovery. Cancellation closes only an unfinished reservation, never a pending request.
-- No evidence is deleted: a late upload can still complete but cannot become an official submission.
CREATE FUNCTION public.il_result_request_inspect_v2(p_id uuid,p_player text,p_user uuid,p_discord text,p_cancel boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE r public.il_result_request_revisions%ROWTYPE;
BEGIN
  IF p_cancel IS NULL THEN RAISE EXCEPTION 'Explicit inspect or cancel required'; END IF;
  PERFORM public.il_result_owner_v2(p_player,p_user,p_discord);
  SELECT * INTO r FROM public.il_result_request_revisions WHERE id=p_id AND auth_user_id=p_user AND player_id=p_player AND discord_id=p_discord FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_cancel AND r.state='reserved' THEN
    UPDATE public.il_result_request_revisions SET state='cancelled',resolved_at=clock_timestamp(),decision_reason='Автор скасував незавершене подання.' WHERE id=p_id RETURNING * INTO r;
  END IF;
  RETURN to_jsonb(r);
END $$;

-- No executable public/service_role RPC until Phase 7B integration and Phase 9 approval.
REVOKE ALL ON FUNCTION public.il_result_owner_v2(text,uuid,text),public.il_result_target_v2(text),public.il_result_invalidate_v2(text),public.il_result_source_changed_v2(),
 public.il_result_request_snapshot_v2(text,uuid,text,text),public.il_result_request_reserve_v2(uuid,text,uuid,text,text,text,text,text,integer,integer,uuid,text,integer,text),
 public.il_result_request_finalize_v2(uuid,text,uuid,text),public.il_result_request_inspect_v2(uuid,text,uuid,text,boolean)
 FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
ROLLBACK;
