-- Production verified body hash f8276feb4923a6f0fcba7c173a35c54d. Do not execute.
-- U4 CABINET READ REHEARSAL ONLY. Runs against existing pilot data; always ROLLBACK.
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $review$ BEGIN RAISE EXCEPTION 'U4 CABINET READ REVIEW ONLY — already committed in Production'; END; $review$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='45s';
SET LOCAL search_path=pg_catalog;
DO $guard$
DECLARE f record;
BEGIN
 SELECT * INTO STRICT f FROM pg_proc WHERE oid='public.il_universal_requests_v1(uuid,text,jsonb,text)'::regprocedure;
 IF md5(replace(f.prosrc,E'\r\n',E'\n')) IS DISTINCT FROM '84c152705d031bffcfefdbab823141ea'
 OR NOT f.prosecdef OR f.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
 OR has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE')
 OR NOT has_function_privilege('service_role',f.oid,'EXECUTE')
 OR EXISTS(SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee=0)
 THEN RAISE EXCEPTION 'Unexpected cabinet RPC baseline'; END IF;
END;
$guard$;
CREATE OR REPLACE FUNCTION public.il_universal_requests_v1(p_user uuid,p_discord text,p_cmd jsonb,p_evidence text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE op text; org uuid; player text; game uuid; rid uuid; tid uuid; page_no integer; targeted jsonb; previous uuid;
 r il_universal.result_submissions%ROWTYPE; payload bytea; ga integer; gb integer; vd text; vw text; vc text;
 response jsonb; required boolean; has_file boolean; expected integer; new_required boolean;
BEGIN
 IF p_user IS NULL OR p_discord IS NULL OR jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>20000
 OR (p_evidence IS NOT NULL AND octet_length(p_evidence)>699052) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Invalid request'; END IF;
 op:=p_cmd->>'op'; player:=p_cmd->>'playerId';
 IF op IN ('matches','history','submit','submit_check','player_evidence','cabinet_organizations','cabinet_matches','cabinet_history') THEN
  PERFORM public.il_account_erasure_guard_v1(p_user,p_discord,player);
  PERFORM public.il_result_owner_v2(player,p_user,p_discord);
 ELSIF op IN ('queue','inspect','admin_evidence','policy_read','policy_set','reject') THEN
  org:=(p_cmd->>'orgId')::uuid;
  PERFORM il_universal.official_actor(org,p_user,p_discord);
 ELSE RAISE EXCEPTION 'Unknown request'; END IF;
 IF op<>'submit' AND p_evidence IS NOT NULL THEN RAISE EXCEPTION 'Unexpected evidence'; END IF;
 -- U4 cabinet selector: new owner-only read commands; old commands below are unchanged.
 IF op='cabinet_organizations' THEN
  IF NOT (p_cmd ?& ARRAY['op','playerId']) OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>2 THEN RAISE EXCEPTION 'Invalid cabinet request'; END IF;
  WITH accessible AS (
   SELECT DISTINCT g.organization_id,g.tournament_id,true has_matches,false has_history
   FROM il_universal.games g JOIN il_universal.organizations o ON o.id=g.organization_id
   JOIN il_universal.tournaments t ON t.organization_id=g.organization_id AND t.id=g.tournament_id
   JOIN il_universal.stages s ON s.organization_id=g.organization_id AND s.tournament_id=g.tournament_id AND s.id=g.stage_id
   JOIN il_universal.bracket_slots b ON b.organization_id=g.organization_id AND b.tournament_id=g.tournament_id AND b.stage_id=g.stage_id AND b.tie_id=g.tie_id
   WHERE o.status='active' AND o.is_hidden AND t.status IN ('published','completed') AND s.status IN ('published','completed')
   AND (g.status<>'scheduled' OR (b.status IN ('ready','open') AND t.status='published' AND s.status='published'))
   AND EXISTS(SELECT 1 FROM il_universal.entries e WHERE e.organization_id=g.organization_id AND e.tournament_id=g.tournament_id AND e.id IN (g.entry_a,g.entry_b) AND e.player_id=player)
   UNION ALL
   SELECT DISTINCT r0.organization_id,r0.tournament_id,false,true FROM il_universal.result_submissions r0
   WHERE r0.author_user=p_user AND r0.author_player=player
  ), competitions AS (
   SELECT a.organization_id,a.tournament_id,o.name organization,
    CASE WHEN t.is_technical THEN '[Технічний] '||t.title ELSE t.title END tournament,
    bool_or(a.has_matches) has_matches,bool_or(a.has_history) has_history
   FROM accessible a JOIN il_universal.organizations o ON o.id=a.organization_id
   JOIN il_universal.tournaments t ON t.organization_id=a.organization_id AND t.id=a.tournament_id
   GROUP BY a.organization_id,a.tournament_id,o.name,t.title,t.is_technical
  ), grouped AS (
   SELECT organization_id,organization,bool_or(has_matches) has_matches,bool_or(has_history) has_history,
    jsonb_agg(jsonb_build_object('tournamentId',tournament_id,'tournament',tournament,'hasMatches',has_matches,'hasHistory',has_history) ORDER BY tournament,tournament_id) items
   FROM competitions GROUP BY organization_id,organization
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('orgId',organization_id,'organization',organization,'hasMatches',has_matches,'hasHistory',has_history,'tournaments',items) ORDER BY organization,organization_id),'[]'::jsonb) INTO response FROM grouped;
  RETURN jsonb_build_object('items',response);
 END IF;
 IF op='cabinet_matches' THEN
  IF NOT (p_cmd ?& ARRAY['op','playerId','orgId','page','tournamentId','status','opponent']) OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>7
   OR jsonb_typeof(p_cmd->'orgId') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'page') IS DISTINCT FROM 'number'
   OR jsonb_typeof(p_cmd->'tournamentId') NOT IN ('string','null') OR jsonb_typeof(p_cmd->'status') IS DISTINCT FROM 'string'
   OR jsonb_typeof(p_cmd->'opponent') IS DISTINCT FROM 'string' OR length(p_cmd->>'opponent')>100
   OR p_cmd->>'status' NOT IN ('all','scheduled','played','technical_score','closed_unplayed','cancelled')
   THEN RAISE EXCEPTION 'Invalid cabinet request'; END IF;
  org:=(p_cmd->>'orgId')::uuid; tid:=(p_cmd->>'tournamentId')::uuid; page_no:=(p_cmd->>'page')::integer;
  IF org IS NULL OR page_no IS NULL OR page_no NOT BETWEEN 0 AND 9999 THEN RAISE EXCEPTION 'Invalid cabinet page'; END IF;
  WITH available AS MATERIALIZED (
   SELECT g.organization_id,g.tournament_id,g.stage_id,g.tie_id,g.id gid,g.number,g.status,
    t.created_at created,s.ordinal,b.round_no,b.position,
    CASE WHEN ea.player_id=player THEN eb.player_id ELSE ea.player_id END opponent_id,
    CASE WHEN ea.player_id=player THEN coalesce(lb.nickname,db.nickname,eb.player_id) ELSE coalesce(la.nickname,da.nickname,ea.player_id) END opponent_name
   FROM il_universal.games g JOIN il_universal.organizations o ON o.id=g.organization_id
   JOIN il_universal.tournaments t ON t.organization_id=g.organization_id AND t.id=g.tournament_id
   JOIN il_universal.stages s ON s.organization_id=g.organization_id AND s.tournament_id=g.tournament_id AND s.id=g.stage_id
   JOIN il_universal.bracket_slots b ON b.organization_id=g.organization_id AND b.tournament_id=g.tournament_id AND b.stage_id=g.stage_id AND b.tie_id=g.tie_id
   JOIN il_universal.entries ea ON ea.organization_id=g.organization_id AND ea.tournament_id=g.tournament_id AND ea.id=g.entry_a
   JOIN il_universal.entries eb ON eb.organization_id=g.organization_id AND eb.tournament_id=g.tournament_id AND eb.id=g.entry_b
   LEFT JOIN public.il_legacy_players la ON la.id=ea.player_id LEFT JOIN public.player_profiles da ON da.id=ea.player_id
   LEFT JOIN public.il_legacy_players lb ON lb.id=eb.player_id LEFT JOIN public.player_profiles db ON db.id=eb.player_id
   WHERE g.organization_id=org AND (tid IS NULL OR g.tournament_id=tid)
   AND o.status='active' AND o.is_hidden AND t.status IN ('published','completed') AND s.status IN ('published','completed')
   AND (g.status<>'scheduled' OR (b.status IN ('ready','open') AND t.status='published' AND s.status='published'))
   AND player IN (ea.player_id,eb.player_id)
  ), grouped AS (
   SELECT organization_id,tournament_id,stage_id,tie_id,created,ordinal,round_no,position,bool_or(status='scheduled') active
   FROM available
   GROUP BY organization_id,tournament_id,stage_id,tie_id,created,ordinal,round_no,position
   HAVING bool_or(p_cmd->>'status'='all' OR status=p_cmd->>'status')
   AND bool_or(strpos(lower(opponent_id),lower(p_cmd->>'opponent'))>0 OR strpos(lower(opponent_name),lower(p_cmd->>'opponent'))>0 OR p_cmd->>'opponent'='')
  ), paged AS (
   SELECT * FROM grouped ORDER BY active DESC,created DESC,tournament_id,ordinal,round_no,position,tie_id OFFSET page_no*25 LIMIT 26
  ), chosen AS (
   SELECT * FROM paged ORDER BY active DESC,created DESC,tournament_id,ordinal,round_no,position,tie_id LIMIT 25
  ), cards AS (
   SELECT c.*, (SELECT jsonb_agg(il_universal.request_target(a.organization_id,a.gid) ORDER BY a.number,a.gid)
    FROM available a WHERE a.organization_id=c.organization_id AND a.tournament_id=c.tournament_id AND a.stage_id=c.stage_id AND a.tie_id=c.tie_id) games
   FROM chosen c
  )
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object('orgId',organization_id,'tournamentId',tournament_id,'stageId',stage_id,'tieId',tie_id,'games',games) ORDER BY active DESC,created DESC,tournament_id,ordinal,round_no,position,tie_id),'[]'::jsonb),'more',(SELECT count(*)>25 FROM paged)) INTO response FROM cards;
  RETURN response;
 END IF;
 IF op='cabinet_history' THEN
  IF NOT (p_cmd ?& ARRAY['op','playerId','orgId','page']) OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>4
   OR jsonb_typeof(p_cmd->'orgId') IS DISTINCT FROM 'string' OR jsonb_typeof(p_cmd->'page') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid cabinet history'; END IF;
  org:=(p_cmd->>'orgId')::uuid; page_no:=(p_cmd->>'page')::integer;
  IF org IS NULL OR page_no IS NULL OR page_no NOT BETWEEN 0 AND 9999 THEN RAISE EXCEPTION 'Invalid cabinet page'; END IF;
  WITH paged AS (SELECT x.id,x.created_at FROM il_universal.result_submissions x
   WHERE x.organization_id=org AND x.author_user=p_user AND x.author_player=player ORDER BY x.created_at DESC,x.id OFFSET page_no*25 LIMIT 26),
  chosen AS (SELECT * FROM paged ORDER BY created_at DESC,id LIMIT 25)
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(il_universal.request_public(id) ORDER BY created_at DESC,id),'[]'::jsonb),'more',(SELECT count(*)>25 FROM paged)) INTO response FROM chosen;
  RETURN response;
 END IF;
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
ROLLBACK;
