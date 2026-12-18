-- REVIEW ONLY: no grant or production bootstrap. Rehearse and approve separately.
BEGIN;
DO $hard_stop$ BEGIN RAISE EXCEPTION 'U2 R3 REVIEW ONLY'; END; $hard_stop$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;

DO $baseline$
DECLARE table_row record; api_role text; row_total bigint;
BEGIN
 IF current_user<>'postgres' OR NOT EXISTS(SELECT 1 FROM pg_roles role_info WHERE role_info.rolname=current_user AND (role_info.rolsuper OR role_info.rolbypassrls))
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='il_universal' AND c.relkind='r')<>17
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace ns ON ns.oid=c.connamespace WHERE ns.nspname='il_universal' AND c.contype='f')<>37
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='il_universal')<>2
 OR to_regclass('il_universal.platform_owners') IS NOT NULL
 OR to_regprocedure('public.il_universal_manage_v1(uuid,uuid,text,jsonb)') IS NOT NULL
 OR to_regprocedure('public.il_universal_append_stage_v1(uuid,uuid,text,uuid,integer,uuid[],jsonb,jsonb)') IS NOT NULL
 OR to_regprocedure('public.il_universal_publish_v1(uuid,uuid,text,jsonb,jsonb)') IS NULL
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='il_universal')
 OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE state<>'completed')
 THEN RAISE EXCEPTION 'U2 R2 baseline mismatch'; END IF;
 FOR table_row IN SELECT c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='il_universal' AND c.relkind='r' LOOP
   IF NOT table_row.relrowsecurity OR NOT table_row.relforcerowsecurity THEN RAISE EXCEPTION 'RLS mismatch'; END IF;
   EXECUTE format('SELECT count(*) FROM il_universal.%I',table_row.relname) INTO row_total;
   IF row_total<>0 THEN RAISE EXCEPTION 'Expected empty schema'; END IF;
   FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_schema_privilege(api_role,'il_universal','USAGE,CREATE') OR has_table_privilege(api_role,table_row.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_function_privilege(api_role,'public.il_universal_publish_v1(uuid,uuid,text,jsonb,jsonb)','EXECUTE')
    THEN RAISE EXCEPTION 'U2 R2 grant mismatch'; END IF;
   END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) AS api(role_name)
   WHERE ns.nspname='il_universal' AND has_function_privilege(api.role_name,p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Internal function grant mismatch'; END IF;
END;
$baseline$;

CREATE TABLE il_universal.platform_owners (
 auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 discord_provider_id text NOT NULL UNIQUE CHECK(discord_provider_id ~ '^[0-9]{17,20}$')
);
ALTER TABLE il_universal.platform_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE il_universal.platform_owners FORCE ROW LEVEL SECURITY;
REVOKE ALL ON il_universal.platform_owners FROM PUBLIC,anon,authenticated,service_role;

CREATE UNIQUE INDEX u2r3_org_admin_active_discord_idx ON il_universal.organization_admins(organization_id,discord_provider_id) WHERE NOT revoked;

ALTER TABLE il_universal.audit_events DROP CONSTRAINT audit_events_operation_check;
ALTER TABLE il_universal.audit_events ADD CONSTRAINT audit_events_operation_check
 CHECK(operation IN ('publish','approve','revert','restore','complete','replace','change_rules','revoke_role','grant_role',
 'create_org','change_org_status','change_org_settings','roster_set','roster_remove','append_stage'));
ALTER TABLE il_universal.audit_events ADD COLUMN subject_player_id text REFERENCES il_universal.player_registry(player_id) ON DELETE RESTRICT;
ALTER TABLE il_universal.audit_events ADD COLUMN subject_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX u2r3_audit_subject_user_idx ON il_universal.audit_events(subject_user_id);

-- Private server-only entry point. Caller is verified again in the transaction.
-- Platform ownership is a distinct DB binding, not the old admin allowlist.
CREATE FUNCTION public.il_universal_manage_v1(p_user uuid,p_discord text,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $manage$
DECLARE
 v_op text; v_org uuid; v_t uuid; v_platform boolean; v_member text;
 v_status text; v_rev integer; v_target uuid; v_target_discord text;
 v_player text; v_legacy text; v_dynamic text; v_activity text; v_event text;
 v_result jsonb; v_fields text[]; v_role_row text; v_target_revoked boolean;
BEGIN
 IF p_user IS NULL OR p_discord IS NULL OR jsonb_typeof(p_cmd) IS DISTINCT FROM 'object'
 OR octet_length(p_cmd::text)>32768 THEN RAISE EXCEPTION 'Invalid command'; END IF;
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 SELECT EXISTS(SELECT 1 FROM il_universal.platform_owners po WHERE po.auth_user_id=p_user
   AND po.discord_provider_id=p_discord FOR SHARE) INTO v_platform;
 v_op:=p_cmd->>'op';
 v_fields:=CASE v_op
 WHEN 'list' THEN ARRAY['op']
 WHEN 'detail' THEN ARRAY['op','orgId']
 WHEN 'context' THEN ARRAY['op','orgId','tournamentId']
 WHEN 'create' THEN ARRAY['op','slug','name','ownerDiscord']
 WHEN 'status' THEN ARRAY['op','orgId','revision','status']
 WHEN 'recovery_owner' THEN ARRAY['op','orgId','revision','targetDiscord']
 WHEN 'revoke_owner' THEN ARRAY['op','orgId','revision','targetDiscord']
 WHEN 'settings' THEN ARRAY['op','orgId','revision','name','ratingsEnabled']
 WHEN 'roster_set' THEN ARRAY['op','orgId','revision','playerId','activity']
 WHEN 'roster_remove' THEN ARRAY['op','orgId','revision','playerId']
 WHEN 'role_set' THEN ARRAY['op','orgId','revision','targetDiscord','revoked']
 ELSE NULL END;
 IF v_fields IS NULL OR NOT (p_cmd ?& v_fields) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_cmd) AS keys(key_name) WHERE NOT (keys.key_name=ANY(v_fields)))
 THEN RAISE EXCEPTION 'Invalid command'; END IF;

 IF v_op='list' THEN
   RETURN jsonb_build_object('platform',v_platform,'organizations',coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',o.id,'slug',o.slug,'name',o.name,'status',o.status,
      'revision',o.revision,'ratingsEnabled',o.ratings_enabled,'role',CASE WHEN o.status='active' AND NOT a.revoked AND a.discord_provider_id=p_discord THEN a.role END) ORDER BY o.name,o.id)
    FROM il_universal.organizations o LEFT JOIN il_universal.organization_admins a ON a.organization_id=o.id AND a.auth_user_id=p_user
    WHERE v_platform OR (o.status='active' AND a.discord_provider_id=p_discord AND NOT a.revoked)
   ),'[]'::jsonb));
 END IF;
 IF v_op IN ('create','status','recovery_owner','revoke_owner') AND NOT v_platform THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Platform scope denied'; END IF;
 IF v_op='create' THEN
   IF (p_cmd->>'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(p_cmd->>'slug') BETWEEN 2 AND 63
    AND length(p_cmd->>'name') BETWEEN 1 AND 120 AND btrim(p_cmd->>'name')=p_cmd->>'name' AND p_cmd->>'name' !~ '[[:cntrl:]]') IS NOT TRUE
    THEN RAISE EXCEPTION 'Invalid organization'; END IF;
   v_target_discord:=p_cmd->>'ownerDiscord';
   SELECT i.user_id INTO STRICT v_target FROM auth.identities i WHERE i.provider='discord' AND i.provider_id=v_target_discord;
   PERFORM public.il_verified_request_discord_v53(v_target,v_target_discord);
   INSERT INTO il_universal.organizations(slug,name) VALUES(p_cmd->>'slug',p_cmd->>'name') RETURNING id INTO v_org;
   INSERT INTO il_universal.organization_admins(organization_id,auth_user_id,discord_provider_id,role)
    VALUES(v_org,v_target,v_target_discord,'owner');
   INSERT INTO il_universal.audit_events(organization_id,actor_user_id,operation,subject_user_id,previous_revision,next_revision)
    VALUES(v_org,p_user,'create_org',v_target,0,0);
   RETURN jsonb_build_object('orgId',v_org,'revision',0);
 END IF;

 v_org:=(p_cmd->>'orgId')::uuid;
 IF v_org IS NULL THEN RAISE EXCEPTION 'Invalid organization'; END IF;
 IF NOT v_platform AND NOT il_universal.can_manage_organization(v_org,p_user,p_discord,false)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization scope denied'; END IF;
 -- Same per-org advisory fence as publication and future result/transition writes.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:universal:publish:'||v_org::text,0))
 THEN RAISE EXCEPTION 'Organization busy'; END IF;
 SELECT o.status,o.revision INTO v_status,v_rev FROM il_universal.organizations o WHERE o.id=v_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization scope denied'; END IF;
 SELECT a.role INTO v_member FROM il_universal.organization_admins a
  WHERE a.organization_id=v_org AND a.auth_user_id=p_user AND a.discord_provider_id=p_discord AND NOT a.revoked FOR SHARE;
 IF v_status<>'active' OR NOT il_universal.can_manage_organization(v_org,p_user,p_discord,false) THEN v_member:=NULL; END IF;
 IF v_op='detail' THEN
   IF v_member IS NULL AND NOT v_platform THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization scope denied'; END IF;
   SELECT jsonb_build_object('id',o.id,'slug',o.slug,'name',o.name,'status',o.status,'revision',o.revision,
     'ratingsEnabled',o.ratings_enabled,'role',v_member,
     'roster',coalesce((SELECT jsonb_agg(jsonb_build_object('playerId',r.player_id,'activity',r.activity) ORDER BY r.player_id)
       FROM il_universal.organization_players r WHERE r.organization_id=v_org),'[]'::jsonb),
     'admins',CASE WHEN v_member='owner' OR v_platform THEN coalesce((SELECT jsonb_agg(jsonb_build_object('discordId',a.discord_provider_id,'role',a.role,'revoked',a.revoked) ORDER BY a.role,a.discord_provider_id)
       FROM il_universal.organization_admins a WHERE a.organization_id=v_org),'[]'::jsonb) ELSE '[]'::jsonb END,
     'tournaments',coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'revision',t.revision)
       ORDER BY t.created_at DESC,t.id) FROM il_universal.tournaments t WHERE t.organization_id=v_org),'[]'::jsonb))
    INTO v_result FROM il_universal.organizations o WHERE o.id=v_org;
   RETURN v_result;
 END IF;
 IF v_op='context' THEN
   IF v_member IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization scope denied'; END IF;
   v_t:=(p_cmd->>'tournamentId')::uuid;
   SELECT jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'revision',t.revision,
    'entries',coalesce((SELECT jsonb_object_agg(e.player_id,e.id) FROM il_universal.entries e WHERE e.organization_id=v_org AND e.tournament_id=v_t),'{}'::jsonb),
    'stages',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'status',s.status,
     'playerIds',coalesce((SELECT jsonb_agg(e.player_id ORDER BY e.player_id) FROM il_universal.stage_entries se
     JOIN il_universal.entries e ON e.organization_id=se.organization_id AND e.tournament_id=se.tournament_id AND e.id=se.entry_id
     WHERE se.organization_id=v_org AND se.tournament_id=v_t AND se.stage_id=s.id),'[]'::jsonb)) ORDER BY s.ordinal)
     FROM il_universal.stages s WHERE s.organization_id=v_org AND s.tournament_id=v_t),'[]'::jsonb))
    INTO v_result FROM il_universal.tournaments t WHERE t.organization_id=v_org AND t.id=v_t;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tournament scope denied'; END IF;
   RETURN v_result;
 END IF;

 IF v_op NOT IN ('status','recovery_owner','revoke_owner') AND v_member IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Organization scope denied'; END IF;
 IF v_op IN ('settings','role_set') AND v_member IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Owner required'; END IF;
 IF jsonb_typeof(p_cmd->'revision') IS DISTINCT FROM 'number' OR (p_cmd->>'revision')::integer IS DISTINCT FROM v_rev THEN RAISE EXCEPTION 'Stale organization revision'; END IF;
 IF v_status='archived' THEN RAISE EXCEPTION 'Archived organization immutable'; END IF;

 CASE v_op
 WHEN 'status' THEN
   IF (p_cmd->>'status' IN ('active','suspended','archived')) IS NOT TRUE THEN RAISE EXCEPTION 'Invalid status'; END IF;
   UPDATE il_universal.organizations SET status=p_cmd->>'status' WHERE id=v_org;
   v_event:='change_org_status';
 WHEN 'settings' THEN
   IF (length(p_cmd->>'name') BETWEEN 1 AND 120 AND btrim(p_cmd->>'name')=p_cmd->>'name'
     AND p_cmd->>'name' !~ '[[:cntrl:]]' AND jsonb_typeof(p_cmd->'ratingsEnabled')='boolean') IS NOT TRUE THEN RAISE EXCEPTION 'Invalid settings'; END IF;
   UPDATE il_universal.organizations SET name=p_cmd->>'name',ratings_enabled=(p_cmd->>'ratingsEnabled')::boolean WHERE id=v_org;
   v_event:='change_org_settings';
 WHEN 'roster_set' THEN
   v_player:=p_cmd->>'playerId'; v_activity:=p_cmd->>'activity';
   IF (v_player ~ '^[a-z0-9-]{1,80}$' AND v_activity IN ('active','reserve','inactive')) IS NOT TRUE THEN RAISE EXCEPTION 'Invalid player'; END IF;
   SELECT id INTO v_legacy FROM public.il_legacy_players WHERE id=v_player FOR KEY SHARE;
   SELECT id INTO v_dynamic FROM public.player_profiles WHERE id=v_player FOR KEY SHARE;
   IF (v_legacy IS NULL)=(v_dynamic IS NULL) THEN RAISE EXCEPTION 'Player source ambiguous or absent'; END IF;
   INSERT INTO il_universal.player_registry(player_id,legacy_id,dynamic_id) VALUES(v_player,v_legacy,v_dynamic) ON CONFLICT DO NOTHING;
   IF NOT EXISTS(SELECT 1 FROM il_universal.player_registry WHERE player_id=v_player AND legacy_id IS NOT DISTINCT FROM v_legacy AND dynamic_id IS NOT DISTINCT FROM v_dynamic) THEN RAISE EXCEPTION 'Player provenance mismatch'; END IF;
   INSERT INTO il_universal.organization_players(organization_id,player_id,activity) VALUES(v_org,v_player,v_activity)
    ON CONFLICT(organization_id,player_id) DO UPDATE SET activity=excluded.activity;
   v_event:='roster_set';
 WHEN 'roster_remove' THEN
   v_player:=p_cmd->>'playerId';
   DELETE FROM il_universal.organization_players WHERE organization_id=v_org AND player_id=v_player;
   IF NOT FOUND THEN RAISE EXCEPTION 'Player not in roster'; END IF;
   v_event:='roster_remove';
 WHEN 'role_set','recovery_owner','revoke_owner' THEN
   v_target_discord:=p_cmd->>'targetDiscord';
   IF v_op='role_set' AND jsonb_typeof(p_cmd->'revoked') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid role action'; END IF;
   v_target_revoked:=v_op='revoke_owner' OR (v_op='role_set' AND (p_cmd->>'revoked')::boolean);
   IF v_target_revoked THEN
     -- Can revoke a stale Discord binding even if its current auth identity changed.
     SELECT a.auth_user_id,a.role INTO STRICT v_target,v_role_row FROM il_universal.organization_admins a
      WHERE a.organization_id=v_org AND a.discord_provider_id=v_target_discord AND NOT a.revoked FOR UPDATE;
     IF v_op='revoke_owner' THEN
       IF v_role_row<>'owner' OR NOT EXISTS(SELECT 1 FROM il_universal.organization_admins a
         JOIN auth.identities i ON i.user_id=a.auth_user_id AND i.provider='discord' AND i.provider_id=a.discord_provider_id
         WHERE a.organization_id=v_org AND a.role='owner' AND NOT a.revoked AND a.auth_user_id<>v_target)
       THEN RAISE EXCEPTION 'Another bound owner required'; END IF;
     ELSIF v_role_row<>'admin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Owner role protected'; END IF;
     UPDATE il_universal.organization_admins SET revoked=true WHERE organization_id=v_org AND auth_user_id=v_target;
     v_event:='revoke_role';
   ELSE
     SELECT i.user_id INTO STRICT v_target FROM auth.identities i WHERE i.provider='discord' AND i.provider_id=v_target_discord;
     PERFORM public.il_verified_request_discord_v53(v_target,v_target_discord);
     SELECT a.role INTO v_role_row FROM il_universal.organization_admins a WHERE a.organization_id=v_org AND a.auth_user_id=v_target FOR UPDATE;
     IF v_op='role_set' AND v_role_row='owner' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Owner role protected'; END IF;
     IF EXISTS(SELECT 1 FROM il_universal.organization_admins a WHERE a.organization_id=v_org AND a.discord_provider_id=v_target_discord AND a.auth_user_id<>v_target AND NOT a.revoked)
     THEN RAISE EXCEPTION 'Discord role already bound'; END IF;
     INSERT INTO il_universal.organization_admins(organization_id,auth_user_id,discord_provider_id,role,revoked)
      VALUES(v_org,v_target,v_target_discord,CASE WHEN v_op='recovery_owner' THEN 'owner' ELSE 'admin' END,false)
      ON CONFLICT(organization_id,auth_user_id) DO UPDATE SET discord_provider_id=excluded.discord_provider_id,role=excluded.role,revoked=false;
     v_event:='grant_role';
   END IF;
 ELSE RAISE EXCEPTION 'Invalid command';
 END CASE;
 UPDATE il_universal.organizations SET revision=revision+1 WHERE id=v_org;
 INSERT INTO il_universal.audit_events(organization_id,actor_user_id,operation,subject_player_id,subject_user_id,previous_revision,next_revision)
  VALUES(v_org,p_user,v_event,v_player,v_target,v_rev,v_rev+1);
 RETURN jsonb_build_object('orgId',v_org,'revision',v_rev+1);
END;
$manage$;
REVOKE ALL ON FUNCTION public.il_universal_manage_v1(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Append a new, immutable stage only. Prior official records are never updated.
CREATE FUNCTION public.il_universal_append_stage_v1(p_org uuid,p_user uuid,p_discord text,p_tournament uuid,p_expected integer,p_sources uuid[],p_config jsonb,p_stage jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE
 v_t uuid; v_s uuid; v_revision integer; v_ordinal integer; v_version integer; v_title text; v_receipt jsonb; v_source uuid; v_format text; v_rules jsonb; v_plan jsonb;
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
 v_t:=p_tournament; v_s:=(p_config->>'requestId')::uuid;
 IF v_t IS NULL OR v_s IS NULL OR p_config->>'requestId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
 OR p_expected IS NULL OR p_expected<0 OR p_sources IS NULL OR cardinality(p_sources)>32
 OR (SELECT count(DISTINCT ids.source_id) FROM unnest(p_sources) AS ids(source_id))<>cardinality(p_sources) THEN RAISE EXCEPTION 'Append request invalid'; END IF;
 v_receipt:=jsonb_build_object('configuration',p_config,'sourceIds',to_jsonb(p_sources),'expectedRevision',p_expected);
 SELECT t.revision,t.title INTO v_revision,v_title FROM il_universal.tournaments t WHERE t.organization_id=p_org AND t.id=v_t AND t.status='published' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Tournament unavailable'; END IF;
 SELECT tv.configuration INTO v_old FROM il_universal.stage_versions sv JOIN il_universal.tournament_versions tv
  ON tv.organization_id=sv.organization_id AND tv.tournament_id=sv.tournament_id AND tv.version=sv.tournament_version
  WHERE sv.organization_id=p_org AND sv.tournament_id=v_t AND sv.stage_id=v_s AND sv.version=1;
 IF FOUND THEN
   IF v_old IS DISTINCT FROM v_receipt THEN RAISE EXCEPTION 'Request identifier already used'; END IF;
   RETURN v_s;
 END IF;
 IF v_revision<>p_expected OR v_title IS DISTINCT FROM p_config->>'title' THEN RAISE EXCEPTION 'Stale tournament'; END IF;
 PERFORM 1 FROM il_universal.stages WHERE organization_id=p_org AND tournament_id=v_t AND id=ANY(p_sources) AND status='completed' FOR SHARE;
 IF (SELECT count(*) FROM il_universal.stages WHERE organization_id=p_org AND tournament_id=v_t AND id=ANY(p_sources) AND status='completed')<>cardinality(p_sources)
 THEN RAISE EXCEPTION 'Source stage scope or status invalid'; END IF;
 SELECT coalesce(max(ordinal),0)+1 INTO v_ordinal FROM il_universal.stages WHERE organization_id=p_org AND tournament_id=v_t;
 IF v_ordinal NOT BETWEEN 2 AND 64 THEN RAISE EXCEPTION 'Stage count invalid'; END IF;
 SELECT coalesce(max(version),0)+1 INTO v_version FROM il_universal.tournament_versions WHERE organization_id=p_org AND tournament_id=v_t;
 v_plan:=p_stage->'plan';
 IF v_plan->>'stageId' IS DISTINCT FROM v_s::text THEN RAISE EXCEPTION 'Stage identity mismatch'; END IF;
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
 INSERT INTO il_universal.tournament_versions(organization_id,tournament_id,version,contract_version,configuration)
 VALUES(p_org,v_t,v_version,1,v_receipt);
 INSERT INTO il_universal.stages(organization_id,tournament_id,id,ordinal,name,format,status,revision)
 VALUES(p_org,v_t,v_s,v_ordinal,p_config->>'name',v_format,'published',1);
 INSERT INTO il_universal.stage_versions(organization_id,tournament_id,stage_id,version,tournament_version,format,rules)
 VALUES(p_org,v_t,v_s,1,v_version,v_format,v_rules);
 FOREACH v_source IN ARRAY p_sources LOOP
   INSERT INTO il_universal.stage_sources(organization_id,tournament_id,stage_id,version,source_tournament_id,source_stage_id)
   VALUES(p_org,v_t,v_s,1,v_t,v_source);
 END LOOP;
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
   IF cardinality(p_sources)>0 AND NOT EXISTS(SELECT 1 FROM il_universal.stage_entries se JOIN il_universal.entries e
      ON e.organization_id=se.organization_id AND e.tournament_id=se.tournament_id AND e.id=se.entry_id
      WHERE se.organization_id=p_org AND se.tournament_id=v_t AND se.stage_id=ANY(p_sources) AND e.player_id=v_player)
   THEN RAISE EXCEPTION 'Player outside completed source stages'; END IF;
   INSERT INTO il_universal.entries(organization_id,tournament_id,id,player_id) VALUES(p_org,v_t,v_entry,v_player)
    ON CONFLICT(organization_id,tournament_id,player_id) DO NOTHING;
   IF NOT EXISTS(SELECT 1 FROM il_universal.entries WHERE organization_id=p_org AND tournament_id=v_t AND id=v_entry AND player_id=v_player)
   THEN RAISE EXCEPTION 'Entry identity mismatch'; END IF;
 END LOOP;
 IF v_format='groups' THEN
   v_group:=0;
   FOR v_group_json IN SELECT value FROM jsonb_array_elements(v_plan->'groups') LOOP
     v_group:=v_group+1;
     INSERT INTO il_universal.stage_groups VALUES(p_org,v_t,v_s,v_group,'Група '||v_group);
     FOR v_entry IN SELECT value::uuid FROM jsonb_array_elements_text(v_group_json) LOOP
       IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_plan->'entries') AS es(entry_data) WHERE es.entry_data->>'id'=v_entry::text)
       THEN RAISE EXCEPTION 'Group entry outside stage roster'; END IF;
       INSERT INTO il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id,group_no) VALUES(p_org,v_t,v_s,v_entry,v_group);
     END LOOP;
   END LOOP;
 ELSE
   INSERT INTO il_universal.stage_entries(organization_id,tournament_id,stage_id,entry_id)
     SELECT p_org,v_t,v_s,(value->>'id')::uuid FROM jsonb_array_elements(v_plan->'entries');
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
 UPDATE il_universal.tournaments SET revision=revision+1 WHERE organization_id=p_org AND id=v_t;
 INSERT INTO il_universal.audit_events(organization_id,tournament_id,stage_id,actor_user_id,operation,previous_revision,next_revision)
 VALUES(p_org,v_t,v_s,p_user,'append_stage',v_revision,v_revision+1);
 RETURN v_s;
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_universal_append_stage_v1(uuid,uuid,text,uuid,integer,uuid[],jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Exact dormant-schema gate before any future approved commit.
DO $postgate$
DECLARE table_row record; func_row record; api_role text; row_total bigint;
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='il_universal' AND c.relkind='r')<>18
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace ns ON ns.oid=c.connamespace WHERE ns.nspname='il_universal' AND c.contype='f')<>40
 OR (SELECT count(*) FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='il_universal')<>2
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='il_universal')
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relkind='r')<>37
 OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE state<>'completed')
 THEN RAISE EXCEPTION 'U2 R3 schema mismatch'; END IF;
 FOR table_row IN SELECT c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='il_universal' AND c.relkind='r' LOOP
   IF NOT table_row.relrowsecurity OR NOT table_row.relforcerowsecurity THEN RAISE EXCEPTION 'RLS mismatch'; END IF;
   EXECUTE format('SELECT count(*) FROM il_universal.%I',table_row.relname) INTO row_total;
   IF row_total<>0 THEN RAISE EXCEPTION 'Expected empty schema'; END IF;
   FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_schema_privilege(api_role,'il_universal','USAGE,CREATE') OR has_table_privilege(api_role,table_row.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    THEN RAISE EXCEPTION 'API access leaked'; END IF;
   END LOOP;
 END LOOP;
 FOR func_row IN SELECT p.oid,p.proacl,p.proowner,p.prosecdef,p.proconfig,role_info.rolname,role_info.rolbypassrls,role_info.rolsuper
 FROM pg_proc p JOIN pg_roles role_info ON role_info.oid=p.proowner
 WHERE p.oid IN ('public.il_universal_manage_v1(uuid,uuid,text,jsonb)'::regprocedure,
  'public.il_universal_append_stage_v1(uuid,uuid,text,uuid,integer,uuid[],jsonb,jsonb)'::regprocedure,
  'public.il_universal_publish_v1(uuid,uuid,text,jsonb,jsonb)'::regprocedure)
 LOOP
  IF (func_row.prosecdef AND func_row.rolname=current_user AND (func_row.rolsuper OR func_row.rolbypassrls) AND func_row.proconfig @> ARRAY['search_path=pg_catalog']) IS NOT TRUE
  OR EXISTS(SELECT 1 FROM aclexplode(coalesce(func_row.proacl,acldefault('f',func_row.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
  THEN RAISE EXCEPTION 'RPC owner or public ACL mismatch'; END IF;
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_function_privilege(api_role,func_row.oid,'EXECUTE') THEN RAISE EXCEPTION 'RPC grant leaked'; END IF;
  END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) AS api(role_name)
 WHERE ns.nspname='il_universal' AND has_function_privilege(api.role_name,p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Internal function grant mismatch'; END IF;
END;
$postgate$;
ROLLBACK;
