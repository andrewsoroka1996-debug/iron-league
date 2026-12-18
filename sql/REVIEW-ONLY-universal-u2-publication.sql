-- Review only. No deployment, no grants and no production rows.
BEGIN;
DO $hard_stop$ BEGIN RAISE EXCEPTION 'U2 REVIEW ONLY: execution not authorized'; END; $hard_stop$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;

-- Topology is separate from official results. No dummy games for BYEs or TBD.
CREATE TABLE il_universal.bracket_slots (
 organization_id uuid NOT NULL,
 tournament_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 slot_key text NOT NULL CHECK(slot_key ~ '^[a-z0-9-]{1,40}$'),
 round_no integer NOT NULL CHECK(round_no>0),
 position integer NOT NULL CHECK(position>0),
 group_no integer,
 kind text NOT NULL CHECK(kind IN ('knockout','final','bronze','table')),
 series text NOT NULL CHECK(series IN ('single','aggregate_two','best_of_three','best_of_five')),
 home_side text NOT NULL CHECK(home_side IN ('A','B')),
 source_a jsonb NOT NULL CHECK(jsonb_typeof(source_a)='object'),
 source_b jsonb NOT NULL CHECK(jsonb_typeof(source_b)='object'),
 entry_a uuid, entry_b uuid, winner_entry_id uuid, tie_id uuid,
 status text NOT NULL CHECK(status IN ('waiting','bye','ready','open','complete')),
 PRIMARY KEY(organization_id,tournament_id,stage_id,slot_key),
 UNIQUE(organization_id,tournament_id,stage_id,round_no,position),
 UNIQUE(organization_id,tournament_id,stage_id,tie_id),
 FOREIGN KEY(organization_id,tournament_id,stage_id) REFERENCES il_universal.stages(organization_id,tournament_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,tournament_id,stage_id,entry_a) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,tournament_id,stage_id,entry_b) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,tournament_id,stage_id,winner_entry_id) REFERENCES il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,tournament_id,stage_id,tie_id,entry_a,entry_b) REFERENCES il_universal.ties(organization_id,tournament_id,stage_id,id,entry_a,entry_b) ON DELETE RESTRICT,
 CHECK(entry_a IS NULL OR entry_b IS NULL OR entry_a<>entry_b),
 CHECK((CASE WHEN status='waiting' THEN tie_id IS NULL AND winner_entry_id IS NULL
  WHEN status='bye' THEN kind='knockout' AND round_no=1 AND tie_id IS NULL AND (entry_a IS NULL)<>(entry_b IS NULL) AND winner_entry_id=coalesce(entry_a,entry_b)
  WHEN status IN ('ready','open') THEN tie_id IS NOT NULL AND entry_a IS NOT NULL AND entry_b IS NOT NULL AND winner_entry_id IS NULL
  WHEN status='complete' THEN tie_id IS NOT NULL AND entry_a IS NOT NULL AND entry_b IS NOT NULL AND (winner_entry_id IS NULL OR winner_entry_id IN (entry_a,entry_b))
  ELSE false END) IS TRUE)
);
ALTER TABLE il_universal.bracket_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE il_universal.bracket_slots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON il_universal.bracket_slots FROM PUBLIC,anon,authenticated,service_role;

-- Trusted server-only publication boundary. No caller-supplied identity from browser.
-- SQL validates scope and inserts only version one / scheduled games. Never grant
-- before the actual-server and transaction rehearsal + negative ACL tests.
CREATE FUNCTION public.il_universal_publish_v1(p_org uuid,p_user uuid,p_discord text,p_config jsonb,p_stage jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 v_t uuid; v_s uuid; v_format text; v_rules jsonb; v_plan jsonb;
 v_old jsonb; v_player text; v_legacy text; v_dynamic text; v_entry uuid;
 v_group integer; v_group_json jsonb; v_e jsonb; v_n jsonb; v_g jsonb; v_src jsonb;
 v_a uuid; v_b uuid; v_w uuid; v_tie uuid; v_status text; v_series text; v_key text;
 v_expected integer; v_count integer; v_game_count integer; v_member uuid;
 v_source_key text; v_source_round integer; v_source_status text; v_source_winner uuid; v_resolved uuid; v_side integer; v_resolved_a boolean; v_resolved_b boolean;
BEGIN
 IF p_org IS NULL OR p_user IS NULL OR p_discord IS NULL OR jsonb_typeof(p_config) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_stage) IS DISTINCT FROM 'object' OR octet_length(p_config::text)>32768 OR octet_length(p_stage::text)>16777216
 THEN RAISE EXCEPTION 'Invalid publication'; END IF;
 -- Retain shared account-erasure fence until commit; lock the verified identity.
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 -- Serialize publications in the same organization, without waiting on a busy fence.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:universal:publish:'||p_org::text,0)) THEN RAISE EXCEPTION 'Organization busy'; END IF;
 PERFORM 1 FROM il_universal.organizations WHERE id=p_org AND status='active' AND is_hidden FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pilot organization unavailable'; END IF;
 SELECT auth_user_id INTO v_member FROM il_universal.organization_admins WHERE organization_id=p_org AND auth_user_id=p_user
   AND discord_provider_id=p_discord AND NOT revoked AND role IN ('owner','admin') FOR SHARE;
 IF v_member IS NULL OR NOT il_universal.can_manage_organization(p_org,p_user,p_discord,false) THEN RAISE EXCEPTION 'Organization access denied'; END IF;
 v_t:=(p_config->>'requestId')::uuid;
 IF v_t IS NULL OR p_config->>'requestId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Request invalid'; END IF;
 -- Immutable exact request receipt: a retry never creates another tournament.
 SELECT configuration INTO v_old FROM il_universal.tournament_versions WHERE organization_id=p_org AND tournament_id=v_t AND version=1;
 IF FOUND THEN
   IF v_old IS DISTINCT FROM p_config THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
   RETURN v_t;
 END IF;
 v_plan:=p_stage->'plan'; v_s:=(v_plan->>'stageId')::uuid;
 v_rules:=p_config->'rules'; v_format:=v_rules->>'format'; v_count:=(v_rules->>'participantCount')::integer;
 IF (p_stage->>'status'='published' AND p_stage->'revision'='1'::jsonb AND p_stage->'receipts'='[]'::jsonb
    AND p_stage->'finalStandings'='null'::jsonb AND p_stage->'placements'='null'::jsonb
    AND v_plan->>'organizationId'=p_org::text AND v_plan->>'tournamentId'=v_t::text AND v_s IS NOT NULL
    AND v_plan->'rules'=v_rules AND v_plan->>'name'=p_config->>'name' AND v_rules->'version'='1'::jsonb
    AND v_format IN ('single_elimination','league','groups') AND v_count BETWEEN 2 AND 64
    AND jsonb_array_length(v_plan->'entries')=v_count AND jsonb_array_length(p_config->'playerIds')=v_count
    AND jsonb_typeof(p_stage->'nodes')='array') IS NOT TRUE THEN RAISE EXCEPTION 'Invalid stage'; END IF;
 IF v_format='single_elimination' THEN
   IF v_count<4 THEN RAISE EXCEPTION 'Invalid bracket'; END IF;
   v_expected:=1; WHILE v_expected<v_count LOOP v_expected:=v_expected*2; END LOOP;
   v_expected:=v_expected-1+CASE WHEN (v_rules->>'thirdPlace')::boolean THEN 1 ELSE 0 END;
 ELSIF v_format='league' THEN
   v_expected:=v_count*(v_count-1)/2*(v_rules->>'circles')::integer;
 ELSE
   SELECT sum(jsonb_array_length(g)*(jsonb_array_length(g)-1)/2)*(v_rules->>'circles')::integer INTO v_expected FROM jsonb_array_elements(v_plan->'groups') g;
 END IF;
 IF v_expected IS NULL OR v_expected NOT BETWEEN 1 AND 8064 OR jsonb_array_length(p_stage->'nodes')<>v_expected THEN RAISE EXCEPTION 'Wrong calendar cardinality'; END IF;
 INSERT INTO il_universal.tournaments(organization_id,id,slug,title,status,revision)
 VALUES(p_org,v_t,'cup-'||replace(v_t::text,'-',''),p_config->>'title','published',1);
 INSERT INTO il_universal.tournament_versions(organization_id,tournament_id,version,contract_version,configuration)
 VALUES(p_org,v_t,1,1,p_config);
 INSERT INTO il_universal.stages(organization_id,tournament_id,id,ordinal,name,format,status,revision)
 VALUES(p_org,v_t,v_s,1,p_config->>'name',v_format,'published',1);
 INSERT INTO il_universal.stage_versions(organization_id,tournament_id,stage_id,version,tournament_version,format,rules)
 VALUES(p_org,v_t,v_s,1,1,v_format,v_rules);
 -- Exact canonical player reference and existing roster statuses preserved.
 FOR v_e IN SELECT value FROM jsonb_array_elements(v_plan->'entries') LOOP
   v_player:=v_e->>'playerId'; v_entry:=(v_e->>'id')::uuid;
   IF v_player IS NULL OR v_player !~ '^[a-z0-9-]{1,80}$' OR NOT (p_config->'playerIds' ? v_player) THEN RAISE EXCEPTION 'Player invalid'; END IF;
   SELECT id INTO v_legacy FROM public.il_legacy_players WHERE id=v_player FOR KEY SHARE;
   SELECT id INTO v_dynamic FROM public.player_profiles WHERE id=v_player FOR KEY SHARE;
   IF (v_legacy IS NULL)=(v_dynamic IS NULL) THEN RAISE EXCEPTION 'Player source ambiguous or absent'; END IF;
   INSERT INTO il_universal.player_registry(player_id,legacy_id,dynamic_id) VALUES(v_player,v_legacy,v_dynamic) ON CONFLICT(player_id) DO NOTHING;
   IF NOT EXISTS(SELECT 1 FROM il_universal.player_registry WHERE player_id=v_player AND legacy_id IS NOT DISTINCT FROM v_legacy AND dynamic_id IS NOT DISTINCT FROM v_dynamic) THEN RAISE EXCEPTION 'Player provenance mismatch'; END IF;
   INSERT INTO il_universal.organization_players(organization_id,player_id) VALUES(p_org,v_player) ON CONFLICT DO NOTHING;
   INSERT INTO il_universal.entries(organization_id,tournament_id,id,player_id) VALUES(p_org,v_t,v_entry,v_player);
 END LOOP;
 IF v_format='groups' THEN
   v_group:=0;
   FOR v_group_json IN SELECT value FROM jsonb_array_elements(v_plan->'groups') LOOP
     v_group:=v_group+1;
     INSERT INTO il_universal.stage_groups VALUES(p_org,v_t,v_s,v_group,'Група '||v_group);
     FOR v_entry IN SELECT value::uuid FROM jsonb_array_elements_text(v_group_json) LOOP
       INSERT INTO il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id,group_no) VALUES(p_org,v_t,v_s,v_entry,v_group);
     END LOOP;
   END LOOP;
 ELSE
   INSERT INTO il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id)
     SELECT p_org,v_t,v_s,id FROM il_universal.entries WHERE organization_id=p_org AND tournament_id=v_t;
 END IF;
 IF (SELECT count(*) FROM il_universal.stage_entries WHERE organization_id=p_org AND tournament_id=v_t AND stage_id=v_s)<>v_count THEN RAISE EXCEPTION 'Stage roster mismatch'; END IF;
 FOR v_n IN SELECT value FROM jsonb_array_elements(p_stage->'nodes') LOOP
   v_a:=(v_n->>'entryA')::uuid; v_b:=(v_n->>'entryB')::uuid; v_w:=(v_n->>'winner')::uuid;
   v_status:=v_n->>'status'; v_series:=v_n->>'series'; v_key:=v_n->>'key'; v_tie:=NULL;
   IF (v_status IN ('waiting','bye','ready','open') AND v_n->'decider'='null'::jsonb AND v_n->'loser'='null'::jsonb
     AND v_n->'needsDecider'='false'::jsonb AND v_n->'needsDecision'='false'::jsonb
     AND v_n->>'outcome'=CASE WHEN v_status='bye' THEN 'bye' ELSE 'pending' END
     AND jsonb_typeof(v_n->'games')='array') IS NOT TRUE THEN RAISE EXCEPTION 'Official result in publication'; END IF;
   -- All source references belong to earlier slots of this exact stage.
   v_resolved_a:=false; v_resolved_b:=false;
   FOR v_side IN 1..2 LOOP
     v_src:=CASE WHEN v_side=1 THEN v_n->'sourceA' ELSE v_n->'sourceB' END;
     v_resolved:=NULL;
     IF v_src->>'kind'='entry' THEN
       IF NOT (v_src ? 'id') OR (v_src->>'id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM il_universal.stage_entries WHERE organization_id=p_org AND tournament_id=v_t AND stage_id=v_s AND entry_id=(v_src->>'id')::uuid)) THEN RAISE EXCEPTION 'Source entry invalid'; END IF;
       v_resolved:=(v_src->>'id')::uuid;
       IF v_side=1 THEN v_resolved_a:=true; ELSE v_resolved_b:=true; END IF;
     ELSIF v_src->>'kind' IN ('winner','loser') THEN
       v_source_key:=v_src->>'key';
       SELECT round_no,status,winner_entry_id INTO v_source_round,v_source_status,v_source_winner FROM il_universal.bracket_slots WHERE organization_id=p_org AND tournament_id=v_t AND stage_id=v_s AND slot_key=v_source_key;
       IF NOT FOUND OR v_source_round >= (v_n->>'round')::integer THEN RAISE EXCEPTION 'Source scope invalid'; END IF;
       IF v_source_status='bye' THEN
         IF v_src->>'kind'='winner' THEN v_resolved:=v_source_winner; END IF;
         IF v_side=1 THEN v_resolved_a:=true; ELSE v_resolved_b:=true; END IF;
       END IF;
     ELSE RAISE EXCEPTION 'Invalid source';
     END IF;
     IF v_resolved IS DISTINCT FROM (CASE WHEN v_side=1 THEN v_a ELSE v_b END) THEN RAISE EXCEPTION 'Resolved entry mismatch'; END IF;
   END LOOP;
   IF (v_status='waiting') IS DISTINCT FROM (NOT (v_resolved_a AND v_resolved_b)) THEN RAISE EXCEPTION 'Slot readiness mismatch'; END IF;
   v_game_count:=jsonb_array_length(v_n->'games');
   IF v_status IN ('ready','open') THEN
     IF v_game_count<>(CASE WHEN v_series='aggregate_two' THEN 2 ELSE 1 END) THEN RAISE EXCEPTION 'Wrong initial games'; END IF;
     INSERT INTO il_universal.ties(organization_id,tournament_id,stage_id,rules_version,round_no,position,group_no,entry_a,entry_b)
      VALUES(p_org,v_t,v_s,1,(v_n->>'round')::integer,(v_n->>'position')::integer,(v_n->>'groupNo')::integer,v_a,v_b) RETURNING id INTO v_tie;
     FOR v_g IN SELECT value FROM jsonb_array_elements(v_n->'games') LOOP
       IF v_g->'result' IS DISTINCT FROM '{"status":"scheduled","goalsA":null,"goalsB":null,"decider":null,"winnerSide":null}'::jsonb THEN RAISE EXCEPTION 'Invalid initial game'; END IF;
       INSERT INTO il_universal.games(organization_id,tournament_id,stage_id,tie_id,number,entry_a,entry_b,home_side)
       VALUES(p_org,v_t,v_s,v_tie,(v_g->>'number')::integer,v_a,v_b,v_g->>'homeSide');
     END LOOP;
   ELSIF v_game_count<>0 THEN RAISE EXCEPTION 'Unresolved slot has games';
   END IF;
   INSERT INTO il_universal.bracket_slots(organization_id,tournament_id,stage_id,slot_key,round_no,position,group_no,kind,series,home_side,source_a,source_b,entry_a,entry_b,winner_entry_id,tie_id,status)
    VALUES(p_org,v_t,v_s,v_key,(v_n->>'round')::integer,(v_n->>'position')::integer,(v_n->>'groupNo')::integer,v_n->>'kind',v_series,v_n->>'homeSide',v_n->'sourceA',v_n->'sourceB',v_a,v_b,v_w,v_tie,v_status);
 END LOOP;
 INSERT INTO il_universal.audit_events(organization_id,tournament_id,stage_id,actor_user_id,operation,previous_revision,next_revision)
 VALUES(p_org,v_t,v_s,p_user,'publish',0,1);
 RETURN v_t;
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_universal_publish_v1(uuid,uuid,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
-- This artifact does not enable the RPC. Separate approved rehearsal and grant
-- are required, including actual function owner / FORCE RLS bypass verification.
ROLLBACK;
