-- Review only; no execution until separate approved rehearsal and empty DDL.
BEGIN;
DO $hard_stop$ BEGIN RAISE EXCEPTION 'U3 REVIEW ONLY: execution not authorized'; END; $hard_stop$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;
DO $baseline$
BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='il_universal')<>18
 OR EXISTS(SELECT 1 FROM il_universal.organizations)
 OR EXISTS(SELECT 1 FROM il_universal.tournaments)
 OR EXISTS(SELECT 1 FROM il_universal.games)
 OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE state<>'completed')
 OR to_regprocedure('public.il_universal_manage_v1(uuid,text,jsonb)') IS NULL
 OR to_regprocedure('public.il_universal_publish_v1(uuid,uuid,text,jsonb,jsonb)') IS NULL
 OR to_regprocedure('public.il_universal_append_stage_v1(uuid,uuid,text,uuid,integer,uuid[],jsonb,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'U3 baseline mismatch'; END IF;
END;
$baseline$;

ALTER TABLE il_universal.bracket_slots
 ADD COLUMN tie_decider jsonb CHECK(tie_decider IS NULL OR (
 jsonb_typeof(tie_decider)='object' AND tie_decider->>'kind' IN ('penalties','golden_goal','organizer_rule')
 AND tie_decider->>'winnerSide' IN ('A','B') AND status='complete' AND series='aggregate_two') IS TRUE),
 ADD COLUMN needs_decider boolean NOT NULL DEFAULT false,
 ADD COLUMN needs_decision boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT u3_slot_decision_check CHECK((NOT needs_decider AND NOT needs_decision) OR
 (status='open' AND NOT (needs_decider AND needs_decision) AND kind<>'table'));
ALTER TABLE il_universal.stages ADD COLUMN final_summary jsonb,
 ADD CONSTRAINT u3_stage_summary_check CHECK((
 (status='completed' AND jsonb_typeof(final_summary)='object' AND octet_length(final_summary::text)<=262144)
 OR (status<>'completed' AND final_summary IS NULL)) IS TRUE);
ALTER TABLE il_universal.audit_events DROP CONSTRAINT audit_events_operation_check;
ALTER TABLE il_universal.audit_events ADD CONSTRAINT audit_events_operation_check
 CHECK(operation IN ('publish','approve','revert','restore','complete','replace','change_rules','revoke_role','grant_role',
 'create_org','change_org_status','change_org_settings','roster_set','roster_remove','append_stage',
 'open_match','open_round','technical_pass','decide_tie','complete_tournament'));

-- Immutable official command receipt, including only changed sports snapshots.
-- Auth user is nullable for account erasure; no Discord IDs/comments copied.
CREATE TABLE il_universal.stage_commands(
 organization_id uuid NOT NULL,
 tournament_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 id uuid NOT NULL,
 actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 command jsonb NOT NULL CHECK(jsonb_typeof(command)='object' AND octet_length(command::text)<=32768),
 changes jsonb NOT NULL CHECK(jsonb_typeof(changes)='array' AND octet_length(changes::text)<=16777216),
 previous_played_at timestamptz,
 stage_revision integer NOT NULL CHECK(stage_revision>0),
 tournament_revision integer NOT NULL CHECK(tournament_revision>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(organization_id,tournament_id,stage_id,id),
 UNIQUE(organization_id,tournament_id,tournament_revision),
 FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT
);
CREATE INDEX u3_stage_commands_actor ON il_universal.stage_commands(actor_user_id);
CREATE INDEX u3_stage_commands_recent ON il_universal.stage_commands(organization_id,tournament_id,stage_id,tournament_revision DESC);
ALTER TABLE il_universal.stage_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE il_universal.stage_commands FORCE ROW LEVEL SECURITY;
REVOKE ALL ON il_universal.stage_commands FROM PUBLIC,anon,authenticated,service_role;

-- Every read and write shares the R3 order: erasure fence, verified identity,
-- organization lock, active hidden organization and exact sports membership.
CREATE FUNCTION il_universal.official_actor(p_org uuid,p_user uuid,p_discord text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF p_org IS NULL OR p_user IS NULL OR p_discord IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Actor unavailable'; END IF;
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 IF NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:universal:publish:'||p_org::text,0)) THEN RAISE EXCEPTION 'Organization busy'; END IF;
 PERFORM 1 FROM il_universal.organizations WHERE id=p_org AND status='active' AND is_hidden FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization unavailable'; END IF;
 PERFORM 1 FROM il_universal.organization_admins WHERE organization_id=p_org AND auth_user_id=p_user
 AND discord_provider_id=p_discord AND NOT revoked AND role IN ('owner','admin') FOR SHARE;
 IF NOT FOUND OR NOT il_universal.can_manage_organization(p_org,p_user,p_discord,false)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization access denied'; END IF;
END;
$fn$;

CREATE FUNCTION il_universal.official_node(p_org uuid,p_t uuid,p_s uuid,p_key text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('key',b.slot_key,'round',b.round_no,'position',b.position,'groupNo',b.group_no,
 'kind',b.kind,'series',b.series,'homeSide',b.home_side,'sourceA',b.source_a,'sourceB',b.source_b,
 'entryA',b.entry_a,'entryB',b.entry_b,'status',b.status,
 'outcome',CASE WHEN b.status='bye' THEN 'bye' WHEN t.outcome='cancelled' THEN 'closed' ELSE coalesce(t.outcome,'pending') END,
 'winner',b.winner_entry_id,'loser',CASE WHEN b.status='complete' AND b.winner_entry_id IS NOT NULL
 THEN CASE WHEN b.winner_entry_id=b.entry_a THEN b.entry_b ELSE b.entry_a END ELSE NULL END,
 'decider',b.tie_decider,'needsDecider',b.needs_decider,'needsDecision',b.needs_decision,
 'games',coalesce((SELECT jsonb_agg(jsonb_build_object('number',g.number,'homeSide',g.home_side,
 'result',jsonb_build_object('status',g.status,'goalsA',g.goals_a,'goalsB',g.goals_b,'decider',g.decider,'winnerSide',g.winner_side)) ORDER BY g.number)
 FROM il_universal.games g WHERE g.organization_id=p_org AND g.tournament_id=p_t AND g.stage_id=p_s AND g.tie_id=b.tie_id),'[]'::jsonb))
 FROM il_universal.bracket_slots b LEFT JOIN il_universal.ties t
 ON t.organization_id=b.organization_id AND t.tournament_id=b.tournament_id AND t.stage_id=b.stage_id AND t.id=b.tie_id
 WHERE b.organization_id=p_org AND b.tournament_id=p_t AND b.stage_id=p_s AND b.slot_key=p_key;
$fn$;

-- One consistent view under the org fence. Browser receives a bounded page
-- from the server, not this full authoritative state or the command ledger.
CREATE FUNCTION public.il_universal_stage_read_v1(p_org uuid,p_user uuid,p_discord text,p_t uuid,p_s uuid,p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_result jsonb; v_receipt il_universal.stage_commands%ROWTYPE; v_restore jsonb;
BEGIN
 PERFORM il_universal.official_actor(p_org,p_user,p_discord);
 IF p_t IS NULL OR p_s IS NULL OR (p_command IS NOT NULL AND (jsonb_typeof(p_command)<>'object' OR octet_length(p_command::text)>32768)) THEN RAISE EXCEPTION 'Invalid read'; END IF;
 IF p_command IS NOT NULL THEN
  SELECT * INTO v_receipt FROM il_universal.stage_commands WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND id=(p_command->>'id')::uuid;
  IF FOUND THEN
   IF v_receipt.actor_user_id IS DISTINCT FROM p_user OR v_receipt.command IS DISTINCT FROM p_command THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
   RETURN jsonb_build_object('receipt',true,'stageRevision',v_receipt.stage_revision,'tournamentRevision',v_receipt.tournament_revision);
  END IF;
  IF p_command->>'kind'='restore_result' THEN
   SELECT jsonb_build_object('id',c.id,'command',c.command,'changes',c.changes) INTO v_restore
   FROM il_universal.stage_commands c WHERE c.organization_id=p_org AND c.tournament_id=p_t AND c.stage_id=p_s
   AND c.command->>'kind' IN ('result','revert_result','restore_result')
   AND c.command->>'nodeKey'=p_command->>'nodeKey' AND c.command->>'number'=p_command->>'number'
   ORDER BY c.tournament_revision DESC LIMIT 1;
   IF v_restore->>'id' IS DISTINCT FROM p_command->>'eventId' OR v_restore->'command'->>'kind' IS DISTINCT FROM 'revert_result' THEN RAISE EXCEPTION 'Restoration event stale'; END IF;
  END IF;
 END IF;
 SELECT jsonb_build_object('organizationId',p_org,'tournamentId',p_t,'stageId',p_s,
 'status',s.status,'revision',s.revision,'tournamentStatus',t.status,'tournamentRevision',t.revision,
 'configuration',CASE WHEN s.ordinal=1 THEN tv.configuration ELSE tv.configuration->'configuration' END,
 'finalSummary',s.final_summary,'restoreEvent',v_restore,
 'allStagesCompleted',NOT EXISTS(SELECT 1 FROM il_universal.stages q WHERE q.organization_id=p_org AND q.tournament_id=p_t AND q.status<>'completed'),
 'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'playerId',e.player_id) ORDER BY e.id)
 FROM il_universal.stage_entries se JOIN il_universal.entries e ON e.organization_id=se.organization_id AND e.tournament_id=se.tournament_id AND e.id=se.entry_id
 WHERE se.organization_id=p_org AND se.tournament_id=p_t AND se.stage_id=p_s),'[]'::jsonb),
 'nodes',coalesce((SELECT jsonb_agg(il_universal.official_node(p_org,p_t,p_s,b.slot_key) ORDER BY b.round_no,b.position)
 FROM il_universal.bracket_slots b WHERE b.organization_id=p_org AND b.tournament_id=p_t AND b.stage_id=p_s),'[]'::jsonb),
 'reverts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'nodeKey',r.command->>'nodeKey','number',(r.command->>'number')::integer))
 FROM (SELECT DISTINCT ON (c.command->>'nodeKey',c.command->>'number') c.id,c.command
 FROM il_universal.stage_commands c WHERE c.organization_id=p_org AND c.tournament_id=p_t AND c.stage_id=p_s
 AND c.command->>'kind' IN ('result','revert_result','restore_result')
 ORDER BY c.command->>'nodeKey',c.command->>'number',c.tournament_revision DESC) r
 WHERE r.command->>'kind'='revert_result'),'[]'::jsonb))
 INTO v_result FROM il_universal.stages s JOIN il_universal.tournaments t ON t.organization_id=s.organization_id AND t.id=s.tournament_id
 JOIN il_universal.stage_versions sv ON sv.organization_id=s.organization_id AND sv.tournament_id=s.tournament_id AND sv.stage_id=s.id AND sv.version=1
 JOIN il_universal.tournament_versions tv ON tv.organization_id=sv.organization_id AND tv.tournament_id=sv.tournament_id AND tv.version=sv.tournament_version
 WHERE s.organization_id=p_org AND s.tournament_id=p_t AND s.id=p_s AND s.status IN ('published','completed') AND t.status IN ('published','completed');
 IF v_result IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Stage scope denied'; END IF;
 RETURN v_result;
END;
$fn$;

-- Trusted server applies ONLY engine-computed changes. The browser never
-- submits p_changes or p_summary. SQL independently checks scope, CAS,
-- exact before snapshots, topology, playable rows and deletion blockers.
CREATE FUNCTION public.il_universal_stage_apply_v1(p_org uuid,p_user uuid,p_discord text,p_t uuid,p_s uuid,p_expected integer,p_command jsonb,p_changes jsonb,p_summary jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_tournament il_universal.tournaments%ROWTYPE; v_stage il_universal.stages%ROWTYPE;
 v_receipt il_universal.stage_commands%ROWTYPE; v_slot il_universal.bracket_slots%ROWTYPE;
 v_change jsonb; v_before jsonb; v_after jsonb; v_g jsonb; v_r jsonb; v_key text; v_kind text; v_op text;
 v_request uuid; v_target_result jsonb; v_a uuid; v_b uuid; v_w uuid; v_tie uuid; v_game uuid; v_audit_game uuid;
 v_status text; v_outcome text; v_number integer; v_next integer; v_existing_status text; v_game_count integer; v_previous_played_at timestamptz; v_restore_played_at timestamptz; v_source jsonb; v_source_slot il_universal.bracket_slots%ROWTYPE;
 v_side integer; v_resolved boolean; v_id uuid;
 v_dynamic_keys text[]:=ARRAY['entryA','entryB','status','outcome','winner','loser','decider','needsDecider','needsDecision','games'];
BEGIN
 PERFORM il_universal.official_actor(p_org,p_user,p_discord);
 IF p_t IS NULL OR p_s IS NULL OR p_expected IS NULL OR p_expected<1
 OR jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR octet_length(p_command::text)>32768
 OR jsonb_typeof(p_changes) IS DISTINCT FROM 'array' OR octet_length(p_changes::text)>16777216
 OR jsonb_array_length(p_changes)>8064 THEN RAISE EXCEPTION 'Invalid mutation'; END IF;
 v_request:=(p_command->>'id')::uuid; v_kind:=p_command->>'kind';
 v_op:=CASE v_kind WHEN 'result' THEN 'approve' WHEN 'open' THEN 'open_match' WHEN 'open_round' THEN 'open_round'
 WHEN 'decide_tie' THEN 'decide_tie' WHEN 'technical_pass' THEN 'technical_pass' WHEN 'revert_result' THEN 'revert'
 WHEN 'restore_result' THEN 'restore' WHEN 'finalize' THEN 'complete' WHEN 'complete_tournament' THEN 'complete_tournament' ELSE NULL END;
 IF v_request IS NULL OR v_op IS NULL THEN RAISE EXCEPTION 'Unknown command'; END IF;
 SELECT * INTO v_receipt FROM il_universal.stage_commands WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND id=v_request;
 IF FOUND THEN
  IF v_receipt.actor_user_id IS DISTINCT FROM p_user OR v_receipt.command IS DISTINCT FROM p_command THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
  RETURN jsonb_build_object('receipt',true,'stageRevision',v_receipt.stage_revision,'tournamentRevision',v_receipt.tournament_revision);
 END IF;
 SELECT * INTO v_tournament FROM il_universal.tournaments WHERE organization_id=p_org AND id=p_t FOR UPDATE;
 IF NOT FOUND OR v_tournament.status<>'published' OR v_tournament.revision<>p_expected THEN RAISE EXCEPTION 'Stale tournament'; END IF;
 SELECT * INTO v_stage FROM il_universal.stages WHERE organization_id=p_org AND tournament_id=p_t AND id=p_s FOR UPDATE;
 IF NOT FOUND OR v_stage.revision IS DISTINCT FROM (p_command->>'expectedRevision')::integer
 OR (v_kind='complete_tournament' AND v_stage.status<>'completed')
 OR (v_kind<>'complete_tournament' AND v_stage.status<>'published') THEN RAISE EXCEPTION 'Stale stage'; END IF;
 IF (v_kind IN ('finalize','complete_tournament')) IS DISTINCT FROM (jsonb_array_length(p_changes)=0)
 OR (v_kind='finalize') IS DISTINCT FROM (p_summary IS NOT NULL AND p_summary<>'null'::jsonb)
 OR (v_kind='finalize' AND jsonb_typeof(p_summary) IS DISTINCT FROM 'object') THEN RAISE EXCEPTION 'Invalid finalization'; END IF;
 -- No duplicate changed slots; a forward flow is applied in topology order.
 IF (SELECT count(DISTINCT c->'before'->>'key') FROM jsonb_array_elements(p_changes) c)<>jsonb_array_length(p_changes) THEN RAISE EXCEPTION 'Duplicate slot'; END IF;
 IF v_kind='restore_result' AND NOT EXISTS(
 SELECT 1 FROM (SELECT id,command FROM il_universal.stage_commands WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s
 AND command->>'nodeKey'=p_command->>'nodeKey' AND command->>'number'=p_command->>'number'
 AND command->>'kind' IN ('result','revert_result','restore_result') ORDER BY tournament_revision DESC LIMIT 1) last_event
 WHERE last_event.id=(p_command->>'eventId')::uuid AND last_event.command->>'kind'='revert_result') THEN RAISE EXCEPTION 'Stale restore'; END IF;
 IF v_kind='result' THEN
  v_target_result:=p_command->'result';
 ELSIF v_kind='revert_result' THEN
  v_target_result:='{"status":"scheduled","goalsA":null,"goalsB":null,"decider":null,"winnerSide":null}'::jsonb;
 ELSIF v_kind='restore_result' THEN
  SELECT g.value->'result' INTO v_target_result FROM il_universal.stage_commands c
   CROSS JOIN LATERAL jsonb_array_elements(c.changes) x
   CROSS JOIN LATERAL jsonb_array_elements(x.value->'before'->'games') g
   WHERE c.organization_id=p_org AND c.tournament_id=p_t AND c.stage_id=p_s AND c.id=(p_command->>'eventId')::uuid
   AND x.value->'before'->>'key'=p_command->>'nodeKey' AND g.value->>'number'=p_command->>'number';
  IF v_target_result IS NULL THEN RAISE EXCEPTION 'Restore result missing'; END IF;
  SELECT previous_played_at INTO v_restore_played_at FROM il_universal.stage_commands WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND id=(p_command->>'eventId')::uuid;
 END IF;
 FOR v_change IN SELECT value FROM jsonb_array_elements(p_changes) ORDER BY (value->'before'->>'round')::integer,(value->'before'->>'position')::integer LOOP
  v_before:=v_change->'before'; v_after:=v_change->'after'; v_key:=v_before->>'key';
  SELECT * INTO v_slot FROM il_universal.bracket_slots WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND slot_key=v_key FOR UPDATE;
  IF NOT FOUND OR il_universal.official_node(p_org,p_t,p_s,v_key) IS DISTINCT FROM v_before
  OR (v_before-v_dynamic_keys) IS DISTINCT FROM (v_after-v_dynamic_keys)
  OR jsonb_typeof(v_after->'games') IS DISTINCT FROM 'array'
  OR jsonb_array_length(v_after->'games')>5 THEN RAISE EXCEPTION 'Changed slot mismatch'; END IF;
  v_a:=(v_after->>'entryA')::uuid; v_b:=(v_after->>'entryB')::uuid; v_w:=(v_after->>'winner')::uuid;
  v_status:=v_after->>'status'; v_outcome:=v_after->>'outcome'; v_tie:=v_slot.tie_id;
  IF v_slot.status='bye' OR v_status='bye' OR v_status NOT IN ('waiting','ready','open','complete')
  OR (v_status='complete' AND v_outcome NOT IN ('played','technical','closed'))
  OR (v_status<>'complete' AND v_outcome<>'pending') THEN RAISE EXCEPTION 'Invalid slot transition'; END IF;
  -- Source resolution must agree with the already-persisted predecessor.
  FOR v_side IN 1..2 LOOP
   v_source:=CASE WHEN v_side=1 THEN v_slot.source_a ELSE v_slot.source_b END; v_id:=NULL; v_resolved:=false;
   IF v_source->>'kind'='entry' THEN v_resolved:=true; v_id:=(v_source->>'id')::uuid;
   ELSE
    SELECT * INTO v_source_slot FROM il_universal.bracket_slots WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND slot_key=v_source->>'key';
    IF NOT FOUND OR v_source_slot.round_no>=v_slot.round_no THEN RAISE EXCEPTION 'Invalid predecessor'; END IF;
    IF v_source_slot.status IN ('complete','bye') THEN
     v_resolved:=true;
     IF v_source->>'kind'='winner' THEN v_id:=v_source_slot.winner_entry_id;
     ELSIF v_source_slot.status='complete' AND v_source_slot.winner_entry_id IS NOT NULL THEN
      v_id:=CASE WHEN v_source_slot.winner_entry_id=v_source_slot.entry_a THEN v_source_slot.entry_b ELSE v_source_slot.entry_a END;
     END IF;
    END IF;
   END IF;
   IF v_id IS DISTINCT FROM (CASE WHEN v_side=1 THEN v_a ELSE v_b END) OR (v_resolved=false AND v_status<>'waiting')
   THEN RAISE EXCEPTION 'Pair source mismatch'; END IF;
  END LOOP;
  -- Reflow may discard only NEVER-official scheduled rows. FK from audit
  -- blocks an earlier reverted game's deletion as an additional safeguard.
  IF v_tie IS NOT NULL AND (v_slot.entry_a IS DISTINCT FROM v_a OR v_slot.entry_b IS DISTINCT FROM v_b OR v_status='waiting') THEN
   IF EXISTS(SELECT 1 FROM il_universal.games g WHERE g.organization_id=p_org AND g.tournament_id=p_t AND g.stage_id=p_s AND g.tie_id=v_tie AND (g.status<>'scheduled' OR g.revision<>0))
   THEN RAISE EXCEPTION 'Downstream history exists'; END IF;
   UPDATE il_universal.bracket_slots SET status='waiting',entry_a=NULL,entry_b=NULL,winner_entry_id=NULL,tie_id=NULL,tie_decider=NULL,needs_decision=false,needs_decider=false
   WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND slot_key=v_key;
   DELETE FROM il_universal.games WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND tie_id=v_tie;
   DELETE FROM il_universal.ties WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND id=v_tie;
   v_tie:=NULL;
  END IF;
  IF v_status='waiting' THEN
   IF v_tie IS NOT NULL OR jsonb_array_length(v_after->'games')<>0 THEN RAISE EXCEPTION 'Waiting slot has games'; END IF;
  ELSE
   IF v_a IS NULL OR v_b IS NULL OR v_a=v_b THEN RAISE EXCEPTION 'Invalid pair'; END IF;
   IF v_tie IS NULL THEN
    INSERT INTO il_universal.ties(organization_id,tournament_id,stage_id,rules_version,round_no,position,group_no,entry_a,entry_b)
    VALUES(p_org,p_t,p_s,1,v_slot.round_no,v_slot.position,v_slot.group_no,v_a,v_b) RETURNING id INTO v_tie;
   END IF;
   v_game_count:=jsonb_array_length(v_after->'games');
   IF v_game_count<1 OR (v_slot.series='single' AND v_game_count<>1) OR (v_slot.series='aggregate_two' AND v_game_count<>2)
   OR (v_slot.series='best_of_three' AND v_game_count>3) THEN RAISE EXCEPTION 'Invalid game count'; END IF;
   IF EXISTS(SELECT 1 FROM il_universal.games g WHERE g.organization_id=p_org AND g.tournament_id=p_t AND g.stage_id=p_s AND g.tie_id=v_tie AND g.number>v_game_count AND (g.status<>'scheduled' OR g.revision<>0))
   THEN RAISE EXCEPTION 'Later game history exists'; END IF;
   DELETE FROM il_universal.games WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND tie_id=v_tie AND number>v_game_count;
   v_number:=0;
   FOR v_g IN SELECT value FROM jsonb_array_elements(v_after->'games') LOOP
    v_number:=v_number+1; v_r:=v_g->'result';
    IF (v_g->>'number')::integer IS DISTINCT FROM v_number OR v_g->>'homeSide' IS DISTINCT FROM (CASE WHEN v_number%2=1 THEN v_slot.home_side ELSE CASE WHEN v_slot.home_side='A' THEN 'B' ELSE 'A' END END)
    THEN RAISE EXCEPTION 'Game identity mismatch'; END IF;
    SELECT id,status INTO v_game,v_existing_status FROM il_universal.games WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND tie_id=v_tie AND number=v_number;
    IF NOT FOUND THEN
     IF v_r->>'status' IS DISTINCT FROM 'scheduled' THEN RAISE EXCEPTION 'New game is not scheduled'; END IF;
     INSERT INTO il_universal.games(organization_id,tournament_id,stage_id,tie_id,number,entry_a,entry_b,home_side)
     VALUES(p_org,p_t,p_s,v_tie,v_number,v_a,v_b,v_g->>'homeSide') RETURNING id INTO v_game;
    END IF;
    IF v_key=p_command->>'nodeKey' AND v_number=(p_command->>'number')::integer THEN
     IF v_r IS DISTINCT FROM v_target_result THEN RAISE EXCEPTION 'Target result mismatch'; END IF;
     SELECT played_at INTO v_previous_played_at FROM il_universal.games WHERE organization_id=p_org AND id=v_game;
    END IF;
    UPDATE il_universal.games SET status=v_r->>'status',goals_a=(v_r->>'goalsA')::integer,goals_b=(v_r->>'goalsB')::integer,
    decider=v_r->>'decider',winner_side=v_r->>'winnerSide',revision=revision+1,
    played_at=CASE WHEN v_r->>'status'='played' THEN CASE WHEN v_kind='restore_result' AND v_key=p_command->>'nodeKey' AND v_number=(p_command->>'number')::integer THEN v_restore_played_at ELSE coalesce(played_at,clock_timestamp()) END ELSE NULL END
    WHERE organization_id=p_org AND id=v_game
    AND jsonb_build_object('status',status,'goalsA',goals_a,'goalsB',goals_b,'decider',decider,'winnerSide',winner_side) IS DISTINCT FROM v_r;
    IF FOUND AND v_key=p_command->>'nodeKey' AND v_number=(p_command->>'number')::integer THEN v_audit_game:=v_game; END IF;
   END LOOP;
   UPDATE il_universal.ties SET outcome=CASE WHEN v_outcome='closed' THEN 'cancelled' ELSE v_outcome END,winner_entry_id=v_w,revision=revision+1
   WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND id=v_tie;
  END IF;
  UPDATE il_universal.bracket_slots SET entry_a=v_a,entry_b=v_b,winner_entry_id=v_w,tie_id=v_tie,status=v_status,
   tie_decider=NULLIF(v_after->'decider','null'::jsonb),needs_decider=(v_after->>'needsDecider')::boolean,needs_decision=(v_after->>'needsDecision')::boolean
  WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND slot_key=v_key;
  IF il_universal.official_node(p_org,p_t,p_s,v_key) IS DISTINCT FROM v_after THEN RAISE EXCEPTION 'Projection mismatch'; END IF;
 END LOOP;
 IF v_kind IN ('result','revert_result','restore_result') AND v_audit_game IS NULL THEN RAISE EXCEPTION 'No target game change'; END IF;
 IF v_kind='finalize' THEN
  IF EXISTS(SELECT 1 FROM il_universal.bracket_slots WHERE organization_id=p_org AND tournament_id=p_t AND stage_id=p_s AND status NOT IN ('complete','bye'))
  THEN RAISE EXCEPTION 'Stage incomplete'; END IF;
 END IF;
 IF v_kind='complete_tournament' THEN
  IF EXISTS(SELECT 1 FROM il_universal.stages WHERE organization_id=p_org AND tournament_id=p_t AND status<>'completed') THEN RAISE EXCEPTION 'Tournament incomplete'; END IF;
  v_next:=v_stage.revision;
 ELSE
  v_next:=v_stage.revision+1;
  UPDATE il_universal.stages SET revision=v_next,status=CASE WHEN v_kind='finalize' THEN 'completed' ELSE status END,
   final_summary=CASE WHEN v_kind='finalize' THEN p_summary ELSE final_summary END
  WHERE organization_id=p_org AND tournament_id=p_t AND id=p_s;
 END IF;
 UPDATE il_universal.tournaments SET revision=p_expected+1,status=CASE WHEN v_kind='complete_tournament' THEN 'completed' ELSE status END
 WHERE organization_id=p_org AND id=p_t;
 INSERT INTO il_universal.stage_commands(organization_id,tournament_id,stage_id,id,actor_user_id,command,changes,previous_played_at,stage_revision,tournament_revision)
 VALUES(p_org,p_t,p_s,v_request,p_user,p_command,p_changes,v_previous_played_at,v_next,p_expected+1);
 INSERT INTO il_universal.audit_events(organization_id,tournament_id,stage_id,actor_user_id,game_id,operation,reason_code,previous_revision,next_revision)
 VALUES(p_org,p_t,p_s,p_user,v_audit_game,v_op,p_command->>'reason',v_stage.revision,v_next);
 RETURN jsonb_build_object('receipt',true,'stageRevision',v_next,'tournamentRevision',p_expected+1);
END;
$fn$;
REVOKE ALL ON FUNCTION il_universal.official_actor(uuid,uuid,text),il_universal.official_node(uuid,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.il_universal_stage_read_v1(uuid,uuid,text,uuid,uuid,jsonb),
 public.il_universal_stage_apply_v1(uuid,uuid,text,uuid,uuid,integer,jsonb,jsonb,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;

-- No grants or switch activation. Independent SQL rehearsal is required.
DO $postgate$
DECLARE table_row record; func_row record; api_role text; row_total bigint;
BEGIN
 IF (SELECT count(*) FROM pg_tables WHERE schemaname='il_universal')<>19
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace ns ON ns.oid=c.connamespace WHERE ns.nspname='il_universal' AND c.contype='f')<>42
 THEN RAISE EXCEPTION 'Unexpected U3 schema cardinality'; END IF;
 FOR table_row IN SELECT c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c
 JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='il_universal' AND c.relkind='r' LOOP
  IF NOT table_row.relrowsecurity OR NOT table_row.relforcerowsecurity THEN RAISE EXCEPTION 'RLS missing'; END IF;
  EXECUTE format('SELECT count(*) FROM il_universal.%I',table_row.relname) INTO row_total;
  IF row_total<>0 THEN RAISE EXCEPTION 'Unexpected rows'; END IF;
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_schema_privilege(api_role,'il_universal','USAGE,CREATE') OR has_table_privilege(api_role,table_row.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected API access'; END IF;
  END LOOP;
 END LOOP;
 FOR func_row IN SELECT p.oid,p.proacl,p.prosecdef,p.proconfig,r.rolname,r.rolsuper,r.rolbypassrls
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
 WHERE n.nspname='il_universal' OR (n.nspname='public' AND p.proname IN ('il_universal_publish_v1','il_universal_manage_v1','il_universal_append_stage_v1','il_universal_stage_read_v1','il_universal_stage_apply_v1')) LOOP
  IF EXISTS(SELECT 1 FROM aclexplode(coalesce(func_row.proacl,acldefault('f', (SELECT proowner FROM pg_proc WHERE oid=func_row.oid)))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') THEN RAISE EXCEPTION 'PUBLIC execute'; END IF;
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(api_role,func_row.oid,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected execute'; END IF;
  END LOOP;
 END LOOP;
 IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
 WHERE n.nspname='public' AND p.proname IN ('il_universal_publish_v1','il_universal_manage_v1','il_universal_append_stage_v1','il_universal_stage_read_v1','il_universal_stage_apply_v1')
 AND p.prosecdef AND p.proconfig @> ARRAY['search_path=pg_catalog'] AND r.rolname=current_user AND (r.rolsuper OR r.rolbypassrls))<>5
 THEN RAISE EXCEPTION 'Unexpected RPC security'; END IF;
END;
$postgate$;
ROLLBACK;
