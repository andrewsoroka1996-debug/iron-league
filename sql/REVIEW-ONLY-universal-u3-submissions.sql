-- REVIEW ONLY. Exact production rehearsal and explicit approval required.
BEGIN;
DO $hard_stop$ BEGIN RAISE EXCEPTION 'U3 R2 REVIEW ONLY'; END; $hard_stop$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;
DO $baseline$
DECLARE tab record; n bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls))
 OR (SELECT count(*) FROM pg_tables WHERE schemaname='il_universal')<>19
 OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>37
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace p ON p.oid=c.connamespace WHERE p.nspname='il_universal' AND c.contype='f')<>42
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='il_universal')
 OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE state<>'completed')
 OR md5(pg_get_functiondef('public.il_result_owner_v2(text,uuid,text)'::regprocedure)) IS DISTINCT FROM '85f062977e79a07fc8fab05d5fc2edaf'
 OR to_regprocedure('public.il_universal_stage_apply_v1(uuid,uuid,text,uuid,uuid,integer,jsonb,jsonb,jsonb)') IS NULL
 OR to_regclass('il_universal.result_submissions') IS NOT NULL
 THEN RAISE EXCEPTION 'U3 R2 baseline mismatch'; END IF;
 FOR tab IN SELECT tablename FROM pg_tables WHERE schemaname='il_universal' LOOP
  EXECUTE format('SELECT count(*) FROM il_universal.%I',tab.tablename) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'U3 R2 requires empty platform'; END IF;
 END LOOP;
END;
$baseline$;

ALTER TABLE il_universal.tournaments ADD COLUMN evidence_required boolean NOT NULL DEFAULT true;
CREATE TABLE il_universal.result_submissions(
 id uuid PRIMARY KEY,
 organization_id uuid NOT NULL,
 tournament_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 -- Deliberately no FK to disposable scheduled games. A reflow may delete a
 -- never-official game, but its immutable request history must remain.
 game_id uuid NOT NULL,
 game_revision integer NOT NULL CHECK(game_revision>=0),
 node_key text NOT NULL CHECK(node_key ~ '^[a-z0-9-]{1,40}$'),
 game_number integer NOT NULL CHECK(game_number BETWEEN 1 AND 5),
 player_a text NOT NULL, player_b text NOT NULL,
 author_player text NOT NULL CHECK(author_player IN (player_a,player_b)),
 author_user uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 previous_id uuid REFERENCES il_universal.result_submissions(id) ON DELETE RESTRICT,
 goals_a integer NOT NULL CHECK(goals_a BETWEEN 0 AND 99),
 goals_b integer NOT NULL CHECK(goals_b BETWEEN 0 AND 99),
 decider text CHECK(decider IN ('penalties','golden_goal','organizer_rule')),
 winner_side text CHECK(winner_side IN ('A','B')),
 required_evidence boolean NOT NULL,
 had_evidence boolean NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','superseded','rejected','approved','stale')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_at timestamptz,
 reviewer_user uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 reason_code text CHECK(reason_code IN ('wrong_score','wrong_match','proof_invalid','other')),
 FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT,
 CHECK(player_a<>player_b),
 CHECK(NOT required_evidence OR had_evidence),
 CHECK(((goals_a<>goals_b AND decider IS NULL AND winner_side=CASE WHEN goals_a>goals_b THEN 'A' ELSE 'B' END)
  OR (goals_a=goals_b AND ((decider IS NULL AND winner_side IS NULL) OR (decider IS NOT NULL AND winner_side IS NOT NULL)))) IS TRUE),
 CHECK((state='rejected')=(reason_code IS NOT NULL))
);
CREATE UNIQUE INDEX u3r2_one_pending ON il_universal.result_submissions(organization_id,game_id) WHERE state='pending';
CREATE INDEX u3r2_org_queue ON il_universal.result_submissions(organization_id,state,created_at DESC,id);
CREATE INDEX u3r2_player_queue ON il_universal.result_submissions(author_user,created_at DESC,id);
CREATE INDEX u3r2_game_history ON il_universal.result_submissions(organization_id,game_id,created_at DESC,id);
CREATE INDEX u3r2_reviewer ON il_universal.result_submissions(reviewer_user);
CREATE INDEX u3r2_previous ON il_universal.result_submissions(previous_id);
CREATE INDEX u3r2_entries_player ON il_universal.entries(player_id,organization_id,tournament_id,id);
CREATE INDEX u3r2_games_a ON il_universal.games(organization_id,tournament_id,entry_a);
CREATE INDEX u3r2_games_b ON il_universal.games(organization_id,tournament_id,entry_b);

-- Private payload is transactional, never an independent Storage object.
-- Account erasure removes it with auth.users even if sports/audit history remains.
CREATE TABLE il_universal.result_private(
 submission_id uuid PRIMARY KEY REFERENCES il_universal.result_submissions(id) ON DELETE CASCADE,
 author_user uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 evidence bytea CHECK(evidence IS NULL OR (octet_length(evidence) BETWEEN 12 AND 524288 AND substring(evidence FROM 1 FOR 4)=decode('52494646','hex') AND substring(evidence FROM 9 FOR 4)=decode('57454250','hex'))),
 comment_text text CHECK(comment_text IS NULL OR char_length(comment_text) BETWEEN 1 AND 1000)
);
CREATE INDEX u3r2_private_author ON il_universal.result_private(author_user);
ALTER TABLE il_universal.result_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE il_universal.result_submissions FORCE ROW LEVEL SECURITY;
ALTER TABLE il_universal.result_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE il_universal.result_private FORCE ROW LEVEL SECURITY;
REVOKE ALL ON il_universal.result_submissions,il_universal.result_private FROM PUBLIC,anon,authenticated,service_role;

-- Account deletion changes only request state; official sports rows remain.
CREATE FUNCTION il_universal.request_author_removed()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF NEW.author_user IS NULL AND OLD.author_user IS NOT NULL AND NEW.state='pending' THEN NEW.state:='stale'; NEW.decided_at:=clock_timestamp(); END IF;
 RETURN NEW;
END;
$fn$;
CREATE TRIGGER u3r2_remove_author BEFORE UPDATE OF author_user ON il_universal.result_submissions
FOR EACH ROW EXECUTE FUNCTION il_universal.request_author_removed();

-- Manual results, corrections, technical decisions and discarded scheduled
-- games invalidate the corresponding pending revision in the same transaction.
CREATE FUNCTION il_universal.request_game_changed()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 UPDATE il_universal.result_submissions SET state='stale',decided_at=clock_timestamp()
 WHERE organization_id=OLD.organization_id AND game_id=OLD.id AND state='pending';
 RETURN NULL;
END;
$fn$;
CREATE TRIGGER u3r2_game_changed AFTER UPDATE OF revision,status OR DELETE ON il_universal.games
FOR EACH ROW EXECUTE FUNCTION il_universal.request_game_changed();

CREATE FUNCTION il_universal.request_target(p_org uuid,p_game uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('orgId',o.id,'organization',o.name,'tournamentId',t.id,'tournament',t.title,
 'stageId',s.id,'stage',s.name,'gameId',g.id,'gameRevision',g.revision,'nodeKey',b.slot_key,'number',g.number,
 'round',b.round_no,'series',b.series,'kind',b.kind,'slotStatus',b.status,'stageStatus',s.status,'tournamentStatus',t.status,
 'tournamentRevision',t.revision,'stageRevision',s.revision,'requiredEvidence',t.evidence_required,
 'playerA',ea.player_id,'playerB',eb.player_id,
 'nameA',coalesce(la.nickname,da.nickname,ea.player_id),'nameB',coalesce(lb.nickname,db.nickname,eb.player_id),
 'homeSide',g.home_side,'status',g.status,'goalsA',g.goals_a,'goalsB',g.goals_b,'decider',g.decider,'winnerSide',g.winner_side,
 'pendingId',p.id,'pendingGoalsA',p.goals_a,'pendingGoalsB',p.goals_b)
 FROM il_universal.games g JOIN il_universal.organizations o ON o.id=g.organization_id
 JOIN il_universal.tournaments t ON t.organization_id=g.organization_id AND t.id=g.tournament_id
 JOIN il_universal.stages s ON s.organization_id=g.organization_id AND s.tournament_id=g.tournament_id AND s.id=g.stage_id
 JOIN il_universal.bracket_slots b ON b.organization_id=g.organization_id AND b.tournament_id=g.tournament_id AND b.stage_id=g.stage_id AND b.tie_id=g.tie_id
 JOIN il_universal.entries ea ON ea.organization_id=g.organization_id AND ea.tournament_id=g.tournament_id AND ea.id=g.entry_a
 JOIN il_universal.entries eb ON eb.organization_id=g.organization_id AND eb.tournament_id=g.tournament_id AND eb.id=g.entry_b
 LEFT JOIN public.il_legacy_players la ON la.id=ea.player_id LEFT JOIN public.player_profiles da ON da.id=ea.player_id
 LEFT JOIN public.il_legacy_players lb ON lb.id=eb.player_id LEFT JOIN public.player_profiles db ON db.id=eb.player_id
 LEFT JOIN il_universal.result_submissions p ON p.organization_id=g.organization_id AND p.game_id=g.id AND p.state='pending'
 WHERE g.organization_id=p_org AND g.id=p_game AND o.status='active' AND o.is_hidden
 AND t.status IN ('published','completed') AND s.status IN ('published','completed');
$fn$;

CREATE FUNCTION il_universal.request_public(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('id',r.id,'orgId',r.organization_id,'organization',o.name,'tournamentId',r.tournament_id,'tournament',t.title,
 'stageId',r.stage_id,'stage',s.name,'gameId',r.game_id,'gameRevision',r.game_revision,'nodeKey',r.node_key,'number',r.game_number,
 'playerA',r.player_a,'playerB',r.player_b,'nameA',coalesce(la.nickname,da.nickname,r.player_a),'nameB',coalesce(lb.nickname,db.nickname,r.player_b),
 'authorPlayer',r.author_player,'goalsA',r.goals_a,'goalsB',r.goals_b,'decider',r.decider,'winnerSide',r.winner_side,
 'state',r.state,'previousId',r.previous_id,'createdAt',r.created_at,'reason',r.reason_code,'hadEvidence',r.had_evidence,
 'evidenceAvailable',coalesce(d.evidence IS NOT NULL,false),'comment',d.comment_text)
 FROM il_universal.result_submissions r JOIN il_universal.organizations o ON o.id=r.organization_id
 JOIN il_universal.tournaments t ON t.organization_id=r.organization_id AND t.id=r.tournament_id
 JOIN il_universal.stages s ON s.organization_id=r.organization_id AND s.tournament_id=r.tournament_id AND s.id=r.stage_id
 LEFT JOIN public.il_legacy_players la ON la.id=r.player_a LEFT JOIN public.player_profiles da ON da.id=r.player_a
 LEFT JOIN public.il_legacy_players lb ON lb.id=r.player_b LEFT JOIN public.player_profiles db ON db.id=r.player_b
 LEFT JOIN il_universal.result_private d ON d.submission_id=r.id AND r.author_user=d.author_user
 AND NOT EXISTS(SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed' AND (j.auth_user_id=r.author_user OR j.player_id=r.author_player))
 WHERE r.id=p_id;
$fn$;

-- Player and organization commands stay in separate authorization branches.
-- The server sends optimized WebP bytes only for submit; never trusts a path.
CREATE FUNCTION public.il_universal_requests_v1(p_user uuid,p_discord text,p_cmd jsonb,p_evidence text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE op text; org uuid; player text; game uuid; rid uuid; tid uuid; page_no integer; targeted jsonb; previous uuid;
 r il_universal.result_submissions%ROWTYPE; payload bytea; ga integer; gb integer; vd text; vw text; vc text;
 response jsonb; required boolean; has_file boolean; expected integer; new_required boolean;
BEGIN
 IF p_user IS NULL OR p_discord IS NULL OR jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>20000
 OR (p_evidence IS NOT NULL AND octet_length(p_evidence)>699052) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Invalid request'; END IF;
 op:=p_cmd->>'op'; player:=p_cmd->>'playerId';
 IF op IN ('matches','history','submit','submit_check','player_evidence') THEN
  PERFORM public.il_account_erasure_guard_v1(p_user,p_discord,player);
  PERFORM public.il_result_owner_v2(player,p_user,p_discord);
 ELSIF op IN ('queue','inspect','admin_evidence','policy_read','policy_set','reject') THEN
  org:=(p_cmd->>'orgId')::uuid;
  PERFORM il_universal.official_actor(org,p_user,p_discord);
 ELSE RAISE EXCEPTION 'Unknown request'; END IF;
 IF op<>'submit' AND p_evidence IS NOT NULL THEN RAISE EXCEPTION 'Unexpected evidence'; END IF;
 IF op IN ('matches','history','queue') THEN
  page_no:=(p_cmd->>'page')::integer;
  IF page_no IS NULL OR page_no NOT BETWEEN 0 AND 9999 THEN RAISE EXCEPTION 'Invalid page'; END IF;
  IF op='matches' THEN
   SELECT coalesce(jsonb_agg(q.item ORDER BY q.active DESC,q.created DESC,q.tid,q.ordinal,q.round_no,q.position,q.number,q.gid),'[]'::jsonb) INTO response FROM (
    SELECT il_universal.request_target(g.organization_id,g.id) item,(g.status='scheduled') active,t.created_at created,t.id tid,s.ordinal,b.round_no,b.position,g.number,g.id gid
    FROM il_universal.games g JOIN il_universal.organizations o ON o.id=g.organization_id
    JOIN il_universal.tournaments t ON t.organization_id=g.organization_id AND t.id=g.tournament_id
    JOIN il_universal.stages s ON s.organization_id=g.organization_id AND s.tournament_id=g.tournament_id AND s.id=g.stage_id
    JOIN il_universal.bracket_slots b ON b.organization_id=g.organization_id AND b.tournament_id=g.tournament_id AND b.stage_id=g.stage_id AND b.tie_id=g.tie_id
    WHERE o.status='active' AND o.is_hidden AND t.status IN ('published','completed') AND s.status IN ('published','completed')
    AND (g.status<>'scheduled' OR (b.status IN ('ready','open') AND t.status='published' AND s.status='published'))
    AND EXISTS(SELECT 1 FROM il_universal.entries e WHERE e.organization_id=g.organization_id AND e.tournament_id=g.tournament_id AND e.id IN (g.entry_a,g.entry_b) AND e.player_id=player)
    ORDER BY active DESC,created DESC,tid,s.ordinal,b.round_no,b.position,g.number,g.id OFFSET page_no*25 LIMIT 26
   ) q;
  ELSIF op='history' THEN
   SELECT coalesce(jsonb_agg(il_universal.request_public(q.id) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO response FROM (
    SELECT x.id,x.created_at FROM il_universal.result_submissions x
    WHERE x.author_user=p_user AND x.author_player=player ORDER BY x.created_at DESC,x.id OFFSET page_no*25 LIMIT 26
   ) q;
  ELSE
   tid:=(p_cmd->>'tournamentId')::uuid;
   IF p_cmd->>'filter' NOT IN ('pending','history') OR p_cmd->>'filter' IS NULL THEN RAISE EXCEPTION 'Invalid filter'; END IF;
   SELECT coalesce(jsonb_agg(il_universal.request_public(q.id) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO response FROM (
    SELECT x.id,x.created_at FROM il_universal.result_submissions x WHERE x.organization_id=org AND (tid IS NULL OR x.tournament_id=tid)
    AND ((p_cmd->>'filter'='pending')=(x.state='pending')) ORDER BY x.created_at DESC,x.id OFFSET page_no*25 LIMIT 26
   ) q;
  END IF;
  RETURN jsonb_build_object('items',response);
 END IF;
 IF op IN ('policy_read','policy_set') THEN
  tid:=(p_cmd->>'tournamentId')::uuid;
  IF op='policy_set' THEN
   expected:=(p_cmd->>'revision')::integer; new_required:=(p_cmd->>'required')::boolean;
   IF expected IS NULL OR new_required IS NULL OR jsonb_typeof(p_cmd->'required') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid policy'; END IF;
   UPDATE il_universal.tournaments SET evidence_required=new_required,revision=revision+1
    WHERE organization_id=org AND id=tid AND status='published' AND revision=expected AND evidence_required<>new_required;
   IF NOT FOUND THEN RAISE EXCEPTION 'Stale or unchanged policy'; END IF;
   INSERT INTO il_universal.audit_events(organization_id,tournament_id,actor_user_id,operation,reason_code,previous_revision,next_revision)
    VALUES(org,tid,p_user,'change_rules',CASE WHEN new_required THEN 'proof_required' ELSE 'proof_optional' END,expected,expected+1);
  END IF;
  SELECT jsonb_build_object('required',t.evidence_required,'revision',t.revision,'status',t.status) INTO response
   FROM il_universal.tournaments t WHERE t.organization_id=org AND t.id=tid AND t.status IN ('published','completed');
  IF response IS NULL THEN RAISE EXCEPTION 'Tournament unavailable'; END IF;
  RETURN response;
 END IF;
 rid:=(p_cmd->>'id')::uuid;
 IF rid IS NULL THEN RAISE EXCEPTION 'Missing request ID'; END IF;
 IF op='submit_check' THEN
  org:=(p_cmd->>'orgId')::uuid; game:=(p_cmd->>'gameId')::uuid; previous:=(p_cmd->>'previousId')::uuid;
  SELECT * INTO r FROM il_universal.result_submissions WHERE id=rid;
  IF FOUND THEN
   IF r.author_user IS DISTINCT FROM p_user OR r.author_player IS DISTINCT FROM player OR r.organization_id IS DISTINCT FROM org OR r.game_id IS DISTINCT FROM game
   THEN RAISE EXCEPTION 'Request identifier changed'; END IF;
   RETURN jsonb_build_object('allowed',true,'required',r.required_evidence);
  END IF;
  targeted:=il_universal.request_target(org,game);
  IF targeted IS NULL OR player NOT IN (targeted->>'playerA',targeted->>'playerB') OR targeted->>'status'<>'scheduled' OR targeted->>'slotStatus'<>'open'
   OR targeted->>'stageStatus'<>'published' OR targeted->>'tournamentStatus'<>'published'
   OR (targeted->>'gameRevision')::integer IS DISTINCT FROM (p_cmd->>'gameRevision')::integer
   OR (targeted->>'pendingId')::uuid IS DISTINCT FROM previous
  THEN RAISE EXCEPTION 'Stale or foreign match'; END IF;
  IF (SELECT count(*) FROM il_universal.result_submissions x WHERE x.author_user=p_user AND x.created_at>clock_timestamp()-interval '24 hours')>=100
  OR (SELECT count(*) FROM il_universal.result_submissions x WHERE x.organization_id=org AND x.game_id=game)>=16
  THEN RAISE EXCEPTION 'Submission quota reached'; END IF;
  RETURN jsonb_build_object('allowed',true,'required',(targeted->>'requiredEvidence')::boolean);
 END IF;
 IF op='submit' THEN
  org:=(p_cmd->>'orgId')::uuid; game:=(p_cmd->>'gameId')::uuid; previous:=(p_cmd->>'previousId')::uuid;
  IF org IS NULL OR game IS NULL OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:universal:submit:'||p_user::text,0))
   OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:universal:publish:'||org::text,0))
  THEN RAISE EXCEPTION 'Request busy'; END IF;
  -- Lock ordering mirrors official_actor. Author identity and scope previously verified.
  PERFORM 1 FROM il_universal.organizations WHERE id=org AND status='active' AND is_hidden FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organization unavailable'; END IF;
  ga:=(p_cmd->>'goalsA')::integer; gb:=(p_cmd->>'goalsB')::integer; vd:=p_cmd->>'decider'; vw:=p_cmd->>'winnerSide'; vc:=p_cmd->>'comment';
  IF ga IS NULL OR gb IS NULL OR ga NOT BETWEEN 0 AND 99 OR gb NOT BETWEEN 0 AND 99
   OR (vc IS NOT NULL AND (char_length(vc) NOT BETWEEN 1 AND 1000 OR vc<>btrim(vc)))
  THEN RAISE EXCEPTION 'Invalid score or comment'; END IF;
  IF p_evidence IS NOT NULL THEN
   payload:=decode(p_evidence,'base64');
   IF octet_length(payload) NOT BETWEEN 12 AND 524288 OR substring(payload FROM 1 FOR 4)<>decode('52494646','hex') OR substring(payload FROM 9 FOR 4)<>decode('57454250','hex') THEN RAISE EXCEPTION 'Invalid evidence'; END IF;
  END IF;
  has_file:=payload IS NOT NULL;
  SELECT * INTO r FROM il_universal.result_submissions WHERE id=rid;
  IF FOUND THEN
   IF r.author_user IS DISTINCT FROM p_user OR r.author_player IS DISTINCT FROM player OR r.organization_id IS DISTINCT FROM org
   OR r.game_id IS DISTINCT FROM game OR r.game_revision IS DISTINCT FROM (p_cmd->>'gameRevision')::integer OR r.previous_id IS DISTINCT FROM previous
   OR r.goals_a IS DISTINCT FROM ga OR r.goals_b IS DISTINCT FROM gb OR r.decider IS DISTINCT FROM vd OR r.winner_side IS DISTINCT FROM vw
   OR r.had_evidence IS DISTINCT FROM has_file OR NOT EXISTS(SELECT 1 FROM il_universal.result_private d WHERE d.submission_id=rid AND d.author_user=p_user AND d.evidence IS NOT DISTINCT FROM payload AND d.comment_text IS NOT DISTINCT FROM vc)
   THEN RAISE EXCEPTION 'Request identifier changed'; END IF;
   RETURN jsonb_build_object('id',rid,'state',r.state);
  END IF;
  targeted:=il_universal.request_target(org,game);
  IF targeted IS NULL OR player NOT IN (targeted->>'playerA',targeted->>'playerB') OR targeted->>'status'<>'scheduled' OR targeted->>'slotStatus'<>'open'
   OR targeted->>'stageStatus'<>'published' OR targeted->>'tournamentStatus'<>'published'
   OR (targeted->>'gameRevision')::integer IS DISTINCT FROM (p_cmd->>'gameRevision')::integer
   OR (targeted->>'pendingId')::uuid IS DISTINCT FROM previous
  THEN RAISE EXCEPTION 'Stale or foreign match'; END IF;
  IF targeted->>'kind'='table' OR targeted->>'series'='aggregate_two' THEN
   IF vd IS NOT NULL THEN RAISE EXCEPTION 'Decider not allowed'; END IF;
  ELSIF ga=gb AND vd IS NULL THEN RAISE EXCEPTION 'Decider required'; END IF;
  required:=(targeted->>'requiredEvidence')::boolean;
  IF required AND NOT has_file THEN RAISE EXCEPTION 'Evidence required'; END IF;
  IF (SELECT count(*) FROM il_universal.result_submissions x WHERE x.author_user=p_user AND x.created_at>clock_timestamp()-interval '24 hours')>=100
  OR (SELECT count(*) FROM il_universal.result_submissions x WHERE x.organization_id=org AND x.game_id=game)>=16
  THEN RAISE EXCEPTION 'Submission quota reached'; END IF;
  IF previous IS NOT NULL THEN
   UPDATE il_universal.result_submissions SET state='superseded',decided_at=clock_timestamp()
    WHERE id=previous AND organization_id=org AND game_id=game AND state='pending';
   IF NOT FOUND THEN RAISE EXCEPTION 'Previous request changed'; END IF;
  END IF;
  INSERT INTO il_universal.result_submissions(id,organization_id,tournament_id,stage_id,game_id,game_revision,node_key,game_number,
   player_a,player_b,author_player,author_user,previous_id,goals_a,goals_b,decider,winner_side,required_evidence,had_evidence)
  VALUES(rid,org,(targeted->>'tournamentId')::uuid,(targeted->>'stageId')::uuid,game,(targeted->>'gameRevision')::integer,targeted->>'nodeKey',(targeted->>'number')::integer,
   targeted->>'playerA',targeted->>'playerB',player,p_user,previous,ga,gb,vd,vw,required,has_file);
  INSERT INTO il_universal.result_private(submission_id,author_user,evidence,comment_text) VALUES(rid,p_user,payload,vc);
  RETURN jsonb_build_object('id',rid,'state','pending');
 END IF;
 SELECT * INTO r FROM il_universal.result_submissions WHERE id=rid AND (
 (op='player_evidence' AND author_user=p_user AND author_player=player) OR (op<>'player_evidence' AND organization_id=org));
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Request scope denied'; END IF;
 IF op='inspect' THEN RETURN il_universal.request_public(rid); END IF;
 IF op IN ('player_evidence','admin_evidence') THEN
  SELECT d.evidence INTO payload FROM il_universal.result_private d WHERE d.submission_id=rid AND d.author_user=r.author_user
  AND NOT EXISTS(SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed' AND (j.auth_user_id=r.author_user OR j.player_id=r.author_player));
  IF payload IS NULL THEN RAISE EXCEPTION 'Evidence unavailable'; END IF;
  RETURN jsonb_build_object('id',rid,'evidence',encode(payload,'base64'));
 END IF;
 IF op='reject' THEN
  vc:=p_cmd->>'reason';
  IF vc IS NULL OR vc NOT IN ('wrong_score','wrong_match','proof_invalid','other') OR r.state<>'pending' THEN RAISE EXCEPTION 'Invalid or stale rejection'; END IF;
  UPDATE il_universal.result_submissions SET state='rejected',reason_code=vc,reviewer_user=p_user,decided_at=clock_timestamp() WHERE id=rid AND state='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Request changed'; END IF;
  RETURN jsonb_build_object('id',rid,'state','rejected');
 END IF;
 RAISE EXCEPTION 'Invalid operation';
END;
$fn$;

-- Approval and official result commit together; no client-selected score or
-- official delta reaches this RPC directly from the browser.
CREATE FUNCTION public.il_universal_request_approve_v1(p_org uuid,p_user uuid,p_discord text,p_id uuid,p_expected integer,p_command jsonb,p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE r il_universal.result_submissions%ROWTYPE; targeted jsonb; author_discord text; required_result jsonb; receipt jsonb;
BEGIN
 PERFORM il_universal.official_actor(p_org,p_user,p_discord);
 SELECT * INTO r FROM il_universal.result_submissions WHERE organization_id=p_org AND id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Request scope denied'; END IF;
 IF r.state='approved' AND r.reviewer_user=p_user THEN RETURN jsonb_build_object('id',p_id,'state','approved'); END IF;
 IF r.state<>'pending' OR r.author_user IS NULL THEN RAISE EXCEPTION 'Request stale'; END IF;
 SELECT discord_user_id INTO author_discord FROM public.player_discord_links WHERE auth_user_id=r.author_user AND player_id=r.author_player;
 PERFORM public.il_account_erasure_guard_v1(r.author_user,author_discord,r.author_player);
 PERFORM public.il_result_owner_v2(r.author_player,r.author_user,author_discord);
 IF r.required_evidence AND NOT EXISTS(SELECT 1 FROM il_universal.result_private d WHERE d.submission_id=r.id AND d.author_user=r.author_user AND d.evidence IS NOT NULL)
 THEN RAISE EXCEPTION 'Evidence unavailable'; END IF;
 targeted:=il_universal.request_target(p_org,r.game_id);
 IF targeted IS NULL OR targeted->>'status'<>'scheduled' OR targeted->>'slotStatus'<>'open'
 OR (targeted->>'gameRevision')::integer IS DISTINCT FROM r.game_revision
 OR targeted->>'playerA' IS DISTINCT FROM r.player_a OR targeted->>'playerB' IS DISTINCT FROM r.player_b
 OR (targeted->>'pendingId')::uuid IS DISTINCT FROM p_id OR (targeted->>'tournamentRevision')::integer IS DISTINCT FROM p_expected
 OR (targeted->>'stageRevision')::integer IS DISTINCT FROM (p_command->>'expectedRevision')::integer
 THEN RAISE EXCEPTION 'Target stale'; END IF;
 required_result:=jsonb_build_object('status','played','goalsA',r.goals_a,'goalsB',r.goals_b,'decider',r.decider,'winnerSide',r.winner_side);
 IF p_command IS DISTINCT FROM jsonb_build_object('id',p_id,'expectedRevision',(targeted->>'stageRevision')::integer,'kind','result','nodeKey',r.node_key,'number',r.game_number,'result',required_result)
 OR EXISTS(SELECT 1 FROM il_universal.stage_commands c WHERE c.organization_id=p_org AND c.tournament_id=r.tournament_id AND c.stage_id=r.stage_id AND c.id=p_id)
 THEN RAISE EXCEPTION 'Approval command mismatch'; END IF;
 receipt:=public.il_universal_stage_apply_v1(p_org,p_user,p_discord,r.tournament_id,r.stage_id,p_expected,p_command,p_changes,NULL);
 IF receipt->'receipt' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Official result not confirmed'; END IF;
 -- Game-change trigger marks pending request stale during official write;
 -- only this exact approval transaction promotes its own immutable revision.
 UPDATE il_universal.result_submissions SET state='approved',reviewer_user=p_user,decided_at=clock_timestamp() WHERE id=p_id AND state='stale';
 IF NOT FOUND THEN RAISE EXCEPTION 'Approval invalidation missing'; END IF;
 RETURN jsonb_build_object('id',p_id,'state','approved');
END;
$fn$;
REVOKE ALL ON FUNCTION il_universal.request_author_removed(),il_universal.request_game_changed(),il_universal.request_target(uuid,uuid),il_universal.request_public(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.il_universal_requests_v1(uuid,text,jsonb,text),public.il_universal_request_approve_v1(uuid,uuid,text,uuid,integer,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $postgate$
DECLARE tab record; f record; api text; n bigint;
BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='il_universal')<>21
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace p ON p.oid=c.connamespace WHERE p.nspname='il_universal' AND c.contype='f')<>48
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='il_universal')<>8
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='il_universal')
 THEN RAISE EXCEPTION 'U3 R2 cardinality mismatch'; END IF;
 FOR tab IN SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='il_universal' AND c.relkind='r' LOOP
  IF NOT tab.relrowsecurity OR NOT tab.relforcerowsecurity THEN RAISE EXCEPTION 'RLS missing'; END IF;
  EXECUTE format('SELECT count(*) FROM il_universal.%I',tab.relname) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'Unexpected rows'; END IF;
  FOREACH api IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_schema_privilege(api,'il_universal','USAGE,CREATE') OR has_table_privilege(api,tab.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected API access'; END IF;
  END LOOP;
 END LOOP;
 FOR f IN SELECT p.*,ns.nspname,r.rolname,r.rolsuper,r.rolbypassrls FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
 WHERE ns.nspname='il_universal' OR (ns.nspname='public' AND p.proname IN ('il_universal_publish_v1','il_universal_manage_v1','il_universal_append_stage_v1','il_universal_stage_read_v1','il_universal_stage_apply_v1','il_universal_requests_v1','il_universal_request_approve_v1')) LOOP
  IF EXISTS(SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') THEN RAISE EXCEPTION 'PUBLIC execute'; END IF;
  IF f.nspname='public' AND (f.prosecdef AND f.proconfig @> ARRAY['search_path=pg_catalog'] AND f.rolname=current_user AND (f.rolsuper OR f.rolbypassrls)) IS NOT TRUE THEN RAISE EXCEPTION 'Unsafe RPC'; END IF;
  FOREACH api IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(api,f.oid,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected execute'; END IF;
  END LOOP;
 END LOOP;
END;
$postgate$;
ROLLBACK;
