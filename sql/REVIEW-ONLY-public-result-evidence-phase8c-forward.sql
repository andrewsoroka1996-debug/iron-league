-- PHASE 8C REVIEW ONLY. Not an executable migration. No grants, no Storage DML.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 8C REVIEW ONLY: actual PostgreSQL/Storage tests, freeze/drain, ACL and explicit approval required'; END $blocked$;
DO $preflight$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)') AND md5(prosrc)='297c01ed1c5e8d6454787c8d617811c2' AND prosecdef) THEN RAISE EXCEPTION '7B decision body changed'; END IF;
 IF to_regclass('public.il_result_request_revisions') IS NULL OR to_regprocedure('public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION '7A/7B required'; END IF;
END $preflight$;
LOCK TABLE public.matches,public.il_interseason_tournaments,public.il_interseason_games,public.il_result_request_revisions IN SHARE ROW EXCLUSIVE MODE;
DO $empty$ BEGIN
 IF EXISTS (SELECT 1 FROM public.il_result_request_revisions) OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2') THEN RAISE EXCEPTION 'Must install before first submission; no inferred historical proof links'; END IF;
END $empty$;
-- Separate from request generations: includes actual Co-op games and is incremented on all row changes.
-- Never delete generation rows on match deletion, even if identical ID/score is recreated.
CREATE TABLE public.il_public_result_generations (
 target_key text PRIMARY KEY CHECK(length(target_key) BETWEEN 1 AND 200),
 generation bigint NOT NULL CHECK(generation>0)
);
CREATE TABLE public.il_public_result_bindings (
 id uuid PRIMARY KEY,
 target_key text NOT NULL CHECK(length(target_key) BETWEEN 1 AND 200),
 generation bigint NOT NULL CHECK(generation>=0),
 source text NOT NULL CHECK(source IN ('submission','manual')),
 request_id uuid UNIQUE REFERENCES public.il_result_request_revisions(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 discord_id text NOT NULL CHECK(discord_id ~ '^[0-9]{17,20}$'),
 participant_type text NOT NULL CHECK(participant_type IN ('player','team')),
 participant_a text NOT NULL,
 participant_b text NOT NULL,
 goals_a integer NOT NULL CHECK(goals_a BETWEEN 0 AND 99),
 goals_b integer NOT NULL CHECK(goals_b BETWEEN 0 AND 99),
 evidence_path text NOT NULL UNIQUE,
 evidence_sha256 text NOT NULL CHECK(evidence_sha256 ~ '^[0-9a-f]{64}$'),
 evidence_bytes integer NOT NULL CHECK(evidence_bytes BETWEEN 1 AND 3145728),
 state text NOT NULL CHECK(state IN ('reserved','ready','abandoned')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ready_at timestamptz,
 resolved_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
 resolved_discord_id text CHECK(resolved_discord_id ~ '^[0-9]{17,20}$'),
 abandoned_at timestamptz,
 CHECK((state='abandoned')=(abandoned_at IS NOT NULL)),
 CHECK((abandoned_at IS NULL AND resolved_by IS NULL AND resolved_discord_id IS NULL) OR (abandoned_at IS NOT NULL AND resolved_by IS NOT NULL AND resolved_discord_id IS NOT NULL)),
 CHECK(participant_a<>participant_b),
 CHECK((state='ready')=(ready_at IS NOT NULL)),
 CHECK((source='submission' AND request_id IS NOT NULL AND request_id=id AND state='ready' AND evidence_path='v2/'||id::text||'.webp') OR (source='manual' AND request_id IS NULL AND evidence_path='manual/'||id::text||'.webp'))
);
CREATE UNIQUE INDEX il_public_result_one_current_v1 ON public.il_public_result_bindings(target_key,generation) WHERE state IN ('reserved','ready');
ALTER TABLE public.il_public_result_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_public_result_generations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_public_result_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_public_result_bindings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_public_result_generations,public.il_public_result_bindings FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
CREATE FUNCTION public.il_public_result_bump_v1(p_key text) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 INSERT INTO public.il_public_result_generations AS g(target_key,generation) VALUES(p_key,1)
 ON CONFLICT(target_key) DO UPDATE SET generation=g.generation+1;
$$;
CREATE FUNCTION public.il_public_result_source_changed_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_key text; new_key text;
BEGIN
 IF TG_OP='UPDATE' THEN IF to_jsonb(OLD)=to_jsonb(NEW) THEN RETURN NULL; END IF; END IF;
 IF TG_TABLE_SCHEMA<>'public' THEN RAISE EXCEPTION 'Unexpected source'; END IF;
 IF TG_TABLE_NAME='matches' THEN
  IF TG_OP<>'INSERT' THEN IF OLD.season=4 THEN old_key:='season:'||OLD.id::text; END IF; END IF;
  IF TG_OP<>'DELETE' THEN IF NEW.season=4 THEN new_key:='season:'||NEW.id::text; END IF; END IF;
 ELSIF TG_TABLE_NAME='il_interseason_games' THEN
  IF TG_OP<>'INSERT' THEN old_key:='interseason:'||OLD.tournament_id::text||':'||OLD.tie_key||':'||OLD.leg_number::text; END IF;
  IF TG_OP<>'DELETE' THEN new_key:='interseason:'||NEW.tournament_id::text||':'||NEW.tie_key||':'||NEW.leg_number::text; END IF;
 ELSE RAISE EXCEPTION 'Unexpected source'; END IF;
 IF old_key IS NOT NULL THEN PERFORM public.il_public_result_bump_v1(old_key); END IF;
 IF new_key IS NOT NULL AND new_key IS DISTINCT FROM old_key THEN PERFORM public.il_public_result_bump_v1(new_key); END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER il_public_result_matches_changed_v1 AFTER INSERT OR UPDATE OR DELETE ON public.matches FOR EACH ROW EXECUTE FUNCTION public.il_public_result_source_changed_v1();
CREATE TRIGGER il_public_result_games_changed_v1 AFTER INSERT OR UPDATE OR DELETE ON public.il_interseason_games FOR EACH ROW EXECUTE FUNCTION public.il_public_result_source_changed_v1();
-- Event status/kind changes that cross the visibility boundary invalidate every affected game.
CREATE FUNCTION public.il_public_result_event_changed_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE game record;
BEGIN
 IF (OLD.kind='double_elimination' AND OLD.status IN ('active','completed')) IS DISTINCT FROM (NEW.kind='double_elimination' AND NEW.status IN ('active','completed')) THEN
  FOR game IN SELECT tie_key,leg_number FROM public.il_interseason_games WHERE tournament_id=NEW.id ORDER BY tie_key,leg_number LOOP
   PERFORM public.il_public_result_bump_v1('interseason:'||NEW.id::text||':'||game.tie_key||':'||game.leg_number::text);
  END LOOP;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER il_public_result_event_changed_v1 AFTER UPDATE OF kind,status ON public.il_interseason_tournaments FOR EACH ROW EXECUTE FUNCTION public.il_public_result_event_changed_v1();
-- Lock current source first. The read-only public RPC below uses the same lock order as manual attachment.
-- Existing finished season 4 rows may have generation 0; subsequent updates/deletes never return to 0.
CREATE FUNCTION public.il_public_result_target_v1(p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text[]; a text; b text; pt text; ga integer; gb integer; g bigint; e uuid;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR p_key IS NULL THEN RAISE EXCEPTION 'Invalid target or isolation'; END IF;
 k:=string_to_array(p_key,':');
 IF cardinality(k)=2 AND k[1]='season' AND k[2] ~ '^[A-Za-z0-9_-]{1,128}$' THEN
  SELECT m.home_id,m.away_id,m.participant_type,m.home_goals,m.away_goals INTO a,b,pt,ga,gb FROM public.matches m
   WHERE m.id::text=k[2] AND m.season=4 AND m.status='finished' AND (m.participant_type='player' OR m.participant_type='team' AND m.competition='iron-coop-cup') FOR UPDATE;
 ELSIF cardinality(k)=4 AND k[1]='interseason' AND k[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND k[3] ~ '^[ULG][1-9][0-9]?-[1-9][0-9]?$' AND k[4] IN ('1','2') THEN
  SELECT t.id INTO e FROM public.il_interseason_tournaments t WHERE t.id=k[2]::uuid AND t.kind='double_elimination' AND t.status IN ('active','completed') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT x.player_a_id,x.player_b_id,'player',x.goals_a,x.goals_b INTO a,b,pt,ga,gb FROM public.il_interseason_games x WHERE x.tournament_id=e AND x.tie_key=k[3] AND x.leg_number=k[4]::smallint AND x.status='approved' FOR UPDATE;
 ELSE RETURN NULL; END IF;
 IF NOT FOUND OR a IS NULL OR b IS NULL OR a=b OR a !~ '^[A-Za-z0-9_-]{1,128}$' OR b !~ '^[A-Za-z0-9_-]{1,128}$' OR ga IS NULL OR gb IS NULL OR ga NOT BETWEEN 0 AND 99 OR gb NOT BETWEEN 0 AND 99 THEN RETURN NULL; END IF;
 SELECT generation INTO g FROM public.il_public_result_generations WHERE target_key=p_key;
 RETURN jsonb_build_object('card',jsonb_build_object('key',p_key,'participantType',pt,'a',a,'b',b,'goalsA',ga,'goalsB',gb),'generation',coalesce(g,0)::text);
END $$;
CREATE FUNCTION public.il_public_result_metadata_ready_v1(p_path text,p_bytes integer) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM storage.buckets b JOIN storage.objects o ON o.bucket_id=b.id WHERE b.id='iron-result-evidence-v2' AND NOT b.public AND b.file_size_limit=3145728 AND b.allowed_mime_types=ARRAY['image/webp']::text[] AND o.name=p_path AND o.metadata->>'size'=p_bytes::text AND o.metadata->>'mimetype'='image/webp');
$$;
-- This wrapper must replace the only service-role decision entry point in the final migration.
-- The existing decision function validates the exact actor/request and writes the official score atomically.
-- This binding is in the SAME transaction, after the generation trigger ran.
CREATE FUNCTION public.il_public_result_decide_v1(p_id uuid,p_action text,p_reason text,p_user uuid,p_discord text,p_slug text,p_expected_revision integer,p_expected_snapshot jsonb,p_plan jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb; r public.il_result_request_revisions%ROWTYPE; t jsonb; c jsonb;
BEGIN
 result:=public.il_result_request_decide_v2(p_id,p_action,p_reason,p_user,p_discord,p_slug,p_expected_revision,p_expected_snapshot,p_plan);
 IF p_action<>'approve' THEN RETURN result; END IF;
 SELECT * INTO STRICT r FROM public.il_result_request_revisions WHERE id=p_id AND state='approved';
 IF r.evidence_path IS NULL THEN RETURN result; END IF;
 t:=public.il_public_result_target_v1(r.target_key); c:=t->'card';
 IF t IS NULL OR (c->>'participantType',c->>'a',c->>'b',c->>'goalsA',c->>'goalsB') IS DISTINCT FROM ('player'::text,r.player_a,r.player_b,r.goals_a::text,r.goals_b::text) OR NOT public.il_result_evidence_ready_v2(r) THEN RAISE EXCEPTION 'Public evidence binding mismatch'; END IF;
 INSERT INTO public.il_public_result_bindings(id,target_key,generation,source,request_id,actor_id,discord_id,participant_type,participant_a,participant_b,goals_a,goals_b,evidence_path,evidence_sha256,evidence_bytes,state,ready_at)
 VALUES(r.id,r.target_key,(t->>'generation')::bigint,'submission',r.id,p_user,p_discord,'player',r.player_a,r.player_b,r.goals_a,r.goals_b,r.evidence_path,r.evidence_sha256,r.evidence_bytes,'ready',clock_timestamp());
 RETURN result;
END $$;
-- Only current generation can be selected; old approved requests are never searched by score.
CREATE FUNCTION public.il_public_result_read_v1(p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t jsonb; c jsonb; b public.il_public_result_bindings%ROWTYPE;
BEGIN
 t:=public.il_public_result_target_v1(p_key); IF t IS NULL THEN RETURN NULL; END IF; c:=t->'card';
 SELECT * INTO b FROM public.il_public_result_bindings WHERE target_key=p_key AND generation=(t->>'generation')::bigint AND state='ready';
 IF NOT FOUND OR (b.participant_type,b.participant_a,b.participant_b,b.goals_a::text,b.goals_b::text) IS DISTINCT FROM (c->>'participantType',c->>'a',c->>'b',c->>'goalsA',c->>'goalsB') OR NOT public.il_public_result_metadata_ready_v1(b.evidence_path,b.evidence_bytes) THEN RETURN NULL; END IF;
 IF b.source='submission' AND NOT EXISTS(SELECT 1 FROM public.il_result_request_revisions r WHERE r.id=b.request_id AND r.state='approved' AND r.target_key=b.target_key AND r.evidence_path=b.evidence_path AND r.evidence_sha256=b.evidence_sha256 AND r.evidence_bytes=b.evidence_bytes AND (r.player_a,r.player_b,r.goals_a,r.goals_b)=(b.participant_a,b.participant_b,b.goals_a,b.goals_b)) THEN RETURN NULL; END IF;
 RETURN t||jsonb_build_object('binding',jsonb_build_object('id',b.id,'source',b.source,'generation',b.generation::text,'state',b.state,'path',b.evidence_path,'metadataReady',true));
END $$;
-- Manual attachment only to a current official game without a proof; no replacement or hide.
-- Server authenticates administrator with verified Discord allowlist AND password before RPC.
-- SQL rechecks the Discord identity, locks the same source and binds generation/card atomically.
CREATE FUNCTION public.il_public_manual_projection_v1(b public.il_public_result_bindings,t jsonb,p_created boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('id',b.id,'userId',b.actor_id,'discordId',b.discord_id,'generation',b.generation::text,
 'card',jsonb_build_object('key',b.target_key,'participantType',b.participant_type,'a',b.participant_a,'b',b.participant_b,'goalsA',b.goals_a,'goalsB',b.goals_b),
 'path',b.evidence_path,'sha256',b.evidence_sha256,'bytes',b.evidence_bytes,'state',b.state,'created',p_created,
 'current',coalesce(t->>'generation'=b.generation::text AND t->'card'=jsonb_build_object('key',b.target_key,'participantType',b.participant_type,'a',b.participant_a,'b',b.participant_b,'goalsA',b.goals_a,'goalsB',b.goals_b),false),
 'metadataReady',public.il_public_result_metadata_ready_v1(b.evidence_path,b.evidence_bytes));
$$;
-- Bounded, read-only selection of real official games. The subsequent snapshot locks
-- the selected source and CAS checks the exact generation; the list never grants an upload.
CREATE FUNCTION public.il_public_manual_list_v1(p_scope text,p_query text,p_after text,p_user uuid,p_discord text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 IF p_scope IS NULL OR p_scope NOT IN ('season','interseason') OR p_query IS NULL OR length(p_query)>100 OR (p_after IS NOT NULL AND (length(p_after)>200 OR split_part(p_after,':',1)<>p_scope)) THEN RAISE EXCEPTION 'Invalid list request'; END IF;
 WITH games AS (
  SELECT 'season:'||m.id::text AS key,m.participant_type AS pt,m.home_id AS a,m.away_id AS b,m.home_goals AS ga,m.away_goals AS gb,
    concat_ws(' · ',m.competition,CASE WHEN m.division IS NOT NULL THEN m.division::text||' Дивізіон' END,m.stage,CASE WHEN m.round IS NOT NULL THEN 'Тур / пара '||m.round::text END,CASE WHEN m.leg IS NOT NULL THEN 'Матч '||m.leg::text END) AS label
  FROM public.matches m WHERE p_scope='season' AND m.season=4 AND m.status='finished' AND (m.participant_type='player' OR m.participant_type='team' AND m.competition='iron-coop-cup')
  UNION ALL
  SELECT 'interseason:'||g.tournament_id::text||':'||g.tie_key||':'||g.leg_number::text,'player',g.player_a_id,g.player_b_id,g.goals_a,g.goals_b,concat_ws(' · ',e.title,g.tie_key,'Матч '||g.leg_number::text)
  FROM public.il_interseason_games g JOIN public.il_interseason_tournaments e ON e.id=g.tournament_id
  WHERE p_scope='interseason' AND e.kind='double_elimination' AND e.status IN ('active','completed') AND g.status='approved'
 ), named AS (
  SELECT g.*,coalesce(CASE WHEN pt='team' THEN (SELECT CASE WHEN count(*)=1 THEN max(t.name) END FROM public.coop_teams t WHERE t.id::text=g.a AND t.season=4) ELSE (SELECT CASE WHEN count(*)=1 THEN max(n.nickname) END FROM (SELECT nickname FROM public.il_legacy_players WHERE id=g.a UNION ALL SELECT nickname FROM public.player_profiles WHERE id=g.a) n) END,g.a) AS name_a,
  coalesce(CASE WHEN pt='team' THEN (SELECT CASE WHEN count(*)=1 THEN max(t.name) END FROM public.coop_teams t WHERE t.id::text=g.b AND t.season=4) ELSE (SELECT CASE WHEN count(*)=1 THEN max(n.nickname) END FROM (SELECT nickname FROM public.il_legacy_players WHERE id=g.b UNION ALL SELECT nickname FROM public.player_profiles WHERE id=g.b) n) END,g.b) AS name_b
  FROM games g WHERE g.a IS NOT NULL AND g.b IS NOT NULL AND g.a<>g.b AND g.ga BETWEEN 0 AND 99 AND g.gb BETWEEN 0 AND 99 AND (p_after IS NULL OR g.key COLLATE "C">p_after COLLATE "C")
 ), picked AS (
  SELECT * FROM named WHERE strpos(lower(concat_ws(' ',key,name_a,name_b,a,b,label)),lower(p_query))>0 OR p_query='' ORDER BY key COLLATE "C" LIMIT 61
 ) SELECT coalesce(jsonb_agg(jsonb_build_object('card',jsonb_build_object('key',key,'participantType',pt,'a',a,'b',b,'goalsA',ga,'goalsB',gb),'nameA',name_a,'nameB',name_b,'label',label) ORDER BY key COLLATE "C"),'[]'::jsonb) INTO result FROM picked;
 RETURN result;
END $$;
CREATE FUNCTION public.il_public_manual_snapshot_v1(p_key text,p_user uuid,p_discord text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t jsonb; b public.il_public_result_bindings%ROWTYPE;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 t:=public.il_public_result_target_v1(p_key); IF t IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO b FROM public.il_public_result_bindings WHERE target_key=p_key AND generation=(t->>'generation')::bigint AND state IN ('reserved','ready');
 RETURN t||jsonb_build_object('attachment',CASE WHEN NOT FOUND THEN 'empty' ELSE b.state END);
END $$;
CREATE FUNCTION public.il_public_manual_reserve_v1(p_id uuid,p_user uuid,p_discord text,p_card jsonb,p_generation text,p_hash text,p_bytes integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t jsonb; b public.il_public_result_bindings%ROWTYPE; k text;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 IF p_id IS NULL OR p_card IS NULL OR p_generation IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 3145728 THEN RAISE EXCEPTION 'Invalid manual reservation'; END IF;
 k:=p_card->>'key'; t:=public.il_public_result_target_v1(k);
 IF t IS NULL OR (t->'card',t->>'generation') IS DISTINCT FROM (p_card,p_generation) THEN RAISE EXCEPTION 'Official result changed' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='iron-result-evidence-v2' AND NOT public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) THEN RAISE EXCEPTION 'Private proof bucket unavailable'; END IF;
 -- A replay is inspection only. Never issue a second grant to upload the same path.
 SELECT * INTO b FROM public.il_public_result_bindings WHERE id=p_id;
 IF FOUND THEN
  IF (b.source,b.actor_id,b.discord_id,b.target_key,b.generation::text,b.evidence_sha256,b.evidence_bytes) IS DISTINCT FROM ('manual'::text,p_user,p_discord,k,p_generation,p_hash,p_bytes) THEN RAISE EXCEPTION 'Reservation mismatch'; END IF;
  RETURN public.il_public_manual_projection_v1(b,t,false);
 END IF;
 IF EXISTS(SELECT 1 FROM public.il_public_result_bindings WHERE target_key=k AND generation=(p_generation)::bigint AND state IN ('reserved','ready')) THEN RAISE EXCEPTION 'Proof exists or reservation unresolved' USING ERRCODE='40001'; END IF;
 INSERT INTO public.il_public_result_bindings(id,target_key,generation,source,actor_id,discord_id,participant_type,participant_a,participant_b,goals_a,goals_b,evidence_path,evidence_sha256,evidence_bytes,state)
 VALUES(p_id,k,p_generation::bigint,'manual',p_user,p_discord,p_card->>'participantType',p_card->>'a',p_card->>'b',(p_card->>'goalsA')::integer,(p_card->>'goalsB')::integer,'manual/'||p_id::text||'.webp',p_hash,p_bytes,'reserved') RETURNING * INTO b;
 RETURN public.il_public_manual_projection_v1(b,t,true);
END $$;
CREATE FUNCTION public.il_public_manual_inspect_v1(p_id uuid,p_user uuid,p_discord text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b public.il_public_result_bindings%ROWTYPE; t jsonb;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 SELECT * INTO b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual' AND actor_id=p_user AND discord_id=p_discord;
 IF NOT FOUND THEN RETURN NULL; END IF;
 t:=public.il_public_result_target_v1(b.target_key);
 SELECT * INTO STRICT b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual' AND actor_id=p_user AND discord_id=p_discord;
 RETURN public.il_public_manual_projection_v1(b,t,false);
END $$;
CREATE FUNCTION public.il_public_manual_finalize_v1(p_id uuid,p_user uuid,p_discord text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b public.il_public_result_bindings%ROWTYPE; t jsonb; v jsonb;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 SELECT * INTO b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual' AND actor_id=p_user AND discord_id=p_discord;
 IF NOT FOUND THEN RETURN NULL; END IF;
 t:=public.il_public_result_target_v1(b.target_key);
 SELECT * INTO STRICT b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual' AND actor_id=p_user AND discord_id=p_discord FOR UPDATE;
 v:=public.il_public_manual_projection_v1(b,t,false);
 IF v->'current' IS DISTINCT FROM 'true'::jsonb OR v->'metadataReady' IS DISTINCT FROM 'true'::jsonb OR b.state NOT IN ('reserved','ready') THEN RAISE EXCEPTION 'Proof is not current and ready' USING ERRCODE='40001'; END IF;
 IF b.state='reserved' THEN UPDATE public.il_public_result_bindings SET state='ready',ready_at=clock_timestamp() WHERE id=p_id RETURNING * INTO b; END IF;
 RETURN public.il_public_manual_projection_v1(b,t,false);
END $$;
-- Recovery draft: release ONLY a reserved operation after externally proved drain and physical absence.
-- Never hide or remove a ready proof; never delete Storage objects or journal rows.
CREATE FUNCTION public.il_public_manual_abandon_v1(p_id uuid,p_user uuid,p_discord text,p_drain_confirmed boolean,p_absent_confirmed boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE b public.il_public_result_bindings%ROWTYPE; t jsonb;
BEGIN
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 IF p_drain_confirmed IS DISTINCT FROM true OR p_absent_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'External evidence required'; END IF;
 SELECT * INTO b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual'; IF NOT FOUND THEN RETURN NULL; END IF;
 t:=public.il_public_result_target_v1(b.target_key);
 SELECT * INTO STRICT b FROM public.il_public_result_bindings WHERE id=p_id AND source='manual' FOR UPDATE;
 IF b.state<>'reserved' OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2' AND name=b.evidence_path) THEN RAISE EXCEPTION 'Cannot abandon proof'; END IF;
 UPDATE public.il_public_result_bindings SET state='abandoned',abandoned_at=clock_timestamp(),resolved_by=p_user,resolved_discord_id=p_discord WHERE id=p_id RETURNING * INTO b;
 RETURN public.il_public_manual_projection_v1(b,t,false);
END $$;
REVOKE ALL ON FUNCTION public.il_public_result_bump_v1(text),public.il_public_result_source_changed_v1(),public.il_public_result_event_changed_v1(),public.il_public_result_target_v1(text),public.il_public_result_metadata_ready_v1(text,integer),public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb),public.il_public_result_read_v1(text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
REVOKE ALL ON FUNCTION public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean),public.il_public_manual_list_v1(text,text,text,uuid,text),public.il_public_manual_snapshot_v1(text,uuid,text),public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer),public.il_public_manual_inspect_v1(uuid,uuid,text),public.il_public_manual_finalize_v1(uuid,uuid,text),public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- Retire direct decision entry: all future result decisions must use the atomic wrapper.
REVOKE ALL ON FUNCTION public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- No external grant until actual PG/Storage tests, ACL/postflight and freeze/drain review.
-- No grants are intentionally provided in this draft. Do not remove the blocker or run in Production.
DO $verify$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_bump_v1(text)') AND md5(prosrc)='eb3fc6b61f2acba2a902f037a358e7fa') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_bump_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_source_changed_v1()') AND md5(prosrc)='99b0dbed1fc8d1204255f368d3306572') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_source_changed_v1()'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_event_changed_v1()') AND md5(prosrc)='732bb33a65ad07a9e51e695831486555') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_event_changed_v1()'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_target_v1(text)') AND md5(prosrc)='6b2a3b66062ca714812ddafbe39e0bf1') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_target_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_metadata_ready_v1(text,integer)') AND md5(prosrc)='d74564fe7ef359ad54da509bacff6c53') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_metadata_ready_v1(text,integer)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)') AND md5(prosrc)='ef7d3220c6a826d5fba2e9c3ee0768b5') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_read_v1(text)') AND md5(prosrc)='1482ba628232084a1af40b1f2e82e7a2') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_read_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean)') AND md5(prosrc)='7acf93f4f4261f75717843dbc4fb8502') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_list_v1(text,text,text,uuid,text)') AND md5(prosrc)='f60e16a110e0f43178fa40942f194b49') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_list_v1(text,text,text,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_snapshot_v1(text,uuid,text)') AND md5(prosrc)='bb773cde9e4b23c8a50d5d9e14bf88dd') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_snapshot_v1(text,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer)') AND md5(prosrc)='419d232fa898506c6022c9f4cfe32b97') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_inspect_v1(uuid,uuid,text)') AND md5(prosrc)='4585216b97fd0d4dee0eea260bc66639') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_inspect_v1(uuid,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_finalize_v1(uuid,uuid,text)') AND md5(prosrc)='5f61df60558df31651a127bd0bc30b4a') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_finalize_v1(uuid,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean)') AND md5(prosrc)='0b6ee002d732e9c76912901508169416') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean)'; END IF;
END $verify$;
DO $acl$ DECLARE f record; t record; role_name text; BEGIN
 FOR f IN SELECT p.oid,p.proname,p.proowner,p.proacl,p.proconfig,p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('il_public_result_bump_v1','il_public_result_source_changed_v1','il_public_result_event_changed_v1','il_public_result_target_v1','il_public_result_metadata_ready_v1','il_public_result_decide_v1','il_public_result_read_v1','il_public_manual_projection_v1','il_public_manual_list_v1','il_public_manual_snapshot_v1','il_public_manual_reserve_v1','il_public_manual_inspect_v1','il_public_manual_finalize_v1','il_public_manual_abandon_v1') LOOP
  IF f.proowner<>(SELECT oid FROM pg_roles WHERE rolname=current_user) OR array_length(f.proconfig,1) IS DISTINCT FROM 1 OR replace(f.proconfig[1],' ','') IS DISTINCT FROM 'search_path=pg_catalog,pg_temp' OR f.prosecdef IS DISTINCT FROM (f.proname NOT IN ('il_public_result_bump_v1','il_public_result_target_v1','il_public_result_metadata_ready_v1','il_public_manual_projection_v1')) THEN RAISE EXCEPTION 'Unexpected routine security: %',f.proname; END IF;
  IF EXISTS(SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee<>f.proowner) THEN RAISE EXCEPTION 'Unexpected routine ACL: %',f.proname; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','supabase_auth_admin'] LOOP IF has_function_privilege(role_name,f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected execute: % %',role_name,f.proname; END IF; END LOOP;
 END LOOP;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'il_public_result_%' OR p.proname LIKE 'il_public_manual_%'))<>14 THEN RAISE EXCEPTION 'Unexpected routine inventory'; END IF;
 FOR t IN SELECT c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c WHERE c.oid IN ('public.il_public_result_bindings'::regclass,'public.il_public_result_generations'::regclass) LOOP
  IF NOT t.relrowsecurity OR NOT t.relforcerowsecurity OR t.relowner<>(SELECT oid FROM pg_roles WHERE rolname=current_user) OR EXISTS(SELECT 1 FROM aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) a WHERE a.grantee<>t.relowner) THEN RAISE EXCEPTION 'Unexpected table ACL/RLS: %',t.relname; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','supabase_auth_admin'] LOOP IF has_table_privilege(role_name,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected table privilege: % %',role_name,t.relname; END IF; END LOOP;
 END LOOP;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','supabase_auth_admin'] LOOP IF has_function_privilege(role_name,'public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Old decision entry still granted'; END IF; END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.matches'::regclass AND tgname='il_public_result_matches_changed_v1' AND tgfoid='public.il_public_result_source_changed_v1()'::regprocedure AND tgtype=29 AND tgenabled='O' AND NOT tgisinternal) OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_interseason_games'::regclass AND tgname='il_public_result_games_changed_v1' AND tgfoid='public.il_public_result_source_changed_v1()'::regprocedure AND tgtype=29 AND tgenabled='O' AND NOT tgisinternal) OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_interseason_tournaments'::regclass AND tgname='il_public_result_event_changed_v1' AND tgfoid='public.il_public_result_event_changed_v1()'::regprocedure AND tgtype=17 AND tgenabled='O' AND NOT tgisinternal) THEN RAISE EXCEPTION 'Unexpected proof triggers'; END IF;
END $acl$;
ROLLBACK;
