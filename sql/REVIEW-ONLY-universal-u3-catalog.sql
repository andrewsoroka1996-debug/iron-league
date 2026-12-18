-- REVIEW ONLY. No grants, no public links, no data mutations. Rehearse first.
BEGIN;
DO $hard_stop$ BEGIN RAISE EXCEPTION 'U3 R3 REVIEW ONLY'; END; $hard_stop$;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog;
DO $baseline$
DECLARE tab record; n bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls))
 OR (SELECT count(*) FROM pg_tables WHERE schemaname='il_universal')<>21
 OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>37
 OR (SELECT count(*) FROM pg_constraint c JOIN pg_namespace p ON p.oid=c.connamespace WHERE p.nspname='il_universal' AND c.contype='f')<>48
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='il_universal')
 OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE state<>'completed')
 OR md5(pg_get_functiondef('il_universal.can_manage_organization(uuid,uuid,text,boolean)'::regprocedure)) IS DISTINCT FROM '39230204a3e73e4637c287d0ee338bd4'
 OR md5(pg_get_functiondef('il_universal.official_actor(uuid,uuid,text)'::regprocedure)) IS DISTINCT FROM '20ae331f217f4a4607eeb85209c7ad6e'
 OR md5(pg_get_functiondef('il_universal.official_node(uuid,uuid,uuid,text)'::regprocedure)) IS DISTINCT FROM 'a566ce2d13debe3f593676e5cbce71eb'
 OR to_regprocedure('public.il_universal_catalog_v1(uuid,text,jsonb)') IS NOT NULL
 OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='il_universal' AND table_name='organizations' AND column_name='public_read_enabled')
 THEN RAISE EXCEPTION 'U3 R3 baseline mismatch'; END IF;
 FOR tab IN SELECT tablename FROM pg_tables WHERE schemaname='il_universal' LOOP
  EXECUTE format('SELECT count(*) FROM il_universal.%I',tab.tablename) INTO n;
  IF n<>0 THEN RAISE EXCEPTION 'U3 R3 requires empty platform'; END IF;
 END LOOP;
END;
$baseline$;

-- Independent from is_hidden (which is still the official writer pilot guard).
ALTER TABLE il_universal.organizations ADD COLUMN public_read_enabled boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.il_universal_catalog_v1(p_user uuid,p_discord text,p_cmd jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $catalog$
DECLARE v_preview boolean:=false; v_op text; v_fields text[]; v_page integer;
 v_org il_universal.organizations%ROWTYPE; v_t il_universal.tournaments%ROWTYPE; v_s uuid;
 v_raw jsonb; v_names jsonb; v_items jsonb; v_result jsonb; v_stages jsonb; v_total bigint; v_nick text; v_stats jsonb;
BEGIN
 IF p_user IS NOT NULL OR p_discord IS NOT NULL THEN
  IF p_user IS NULL OR p_discord IS NULL OR p_discord !~ '^[0-9]{17,20}$'
   OR NOT EXISTS(SELECT 1 FROM il_universal.platform_owners po WHERE po.auth_user_id=p_user AND po.discord_provider_id=p_discord)
   OR (SELECT count(*) FROM auth.identities i WHERE i.user_id=p_user AND i.provider='discord')<>1
   OR NOT EXISTS(SELECT 1 FROM auth.identities i WHERE i.user_id=p_user AND i.provider='discord' AND i.provider_id=p_discord
    AND (i.identity_data IS NULL OR jsonb_typeof(i.identity_data)='object')
    AND (NOT (coalesce(i.identity_data,'{}'::jsonb)?'provider_id') OR i.identity_data->'provider_id'=to_jsonb(p_discord))
    AND (NOT (coalesce(i.identity_data,'{}'::jsonb)?'sub') OR i.identity_data->'sub'=to_jsonb(p_discord)))
   OR EXISTS(SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed' AND (j.auth_user_id=p_user OR j.discord_id=p_discord))
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Catalog access denied'; END IF;
  v_preview:=true;
 END IF;
 IF jsonb_typeof(p_cmd) IS DISTINCT FROM 'object' OR octet_length(p_cmd::text)>2048 THEN RAISE EXCEPTION 'Invalid catalog command'; END IF;
 v_op:=p_cmd->>'op';
 v_fields:=CASE v_op WHEN 'org' THEN ARRAY['op','org','page'] WHEN 'tournament' THEN ARRAY['op','org','tournament','stage','page'] WHEN 'player' THEN ARRAY['op','playerId','page'] ELSE NULL END;
 IF v_fields IS NULL OR NOT p_cmd ?& v_fields OR (SELECT count(*) FROM jsonb_object_keys(p_cmd))<>cardinality(v_fields)
 OR jsonb_typeof(p_cmd->'page') IS DISTINCT FROM 'number' OR (p_cmd->>'page') !~ '^[0-9]{1,4}$' THEN RAISE EXCEPTION 'Invalid catalog command'; END IF;
 v_page:=(p_cmd->>'page')::integer;
 IF v_op IN ('org','tournament') THEN
  IF jsonb_typeof(p_cmd->'org') IS DISTINCT FROM 'string' OR length(p_cmd->>'org') NOT BETWEEN 2 AND 63 OR (p_cmd->>'org') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RAISE EXCEPTION 'Invalid organization'; END IF;
  SELECT * INTO v_org FROM il_universal.organizations o WHERE o.slug=p_cmd->>'org' AND (v_preview OR o.public_read_enabled);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_op='org' THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('slug',q.slug,'title',q.title,'status',q.status,'createdAt',q.created_at) ORDER BY q.created_at DESC,q.id),'[]'::jsonb)
   INTO v_items FROM (SELECT t.id,t.slug,t.title,t.status,t.created_at FROM il_universal.tournaments t
    WHERE t.organization_id=v_org.id AND t.status IN ('published','completed') ORDER BY t.created_at DESC,t.id LIMIT 21 OFFSET v_page*20) q;
   RETURN jsonb_build_object('organization',jsonb_build_object('slug',v_org.slug,'name',v_org.name,'status',v_org.status),
    'tournaments',v_items-20,'more',jsonb_array_length(v_items)>20);
  END IF;
  IF jsonb_typeof(p_cmd->'tournament') IS DISTINCT FROM 'string' OR length(p_cmd->>'tournament') NOT BETWEEN 2 AND 100 OR (p_cmd->>'tournament') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
   OR NOT (p_cmd->'stage'='null'::jsonb OR (jsonb_typeof(p_cmd->'stage')='string' AND (p_cmd->>'stage')~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) THEN RAISE EXCEPTION 'Invalid tournament'; END IF;
  SELECT * INTO v_t FROM il_universal.tournaments t WHERE t.organization_id=v_org.id AND t.slug=p_cmd->>'tournament' AND t.status IN ('published','completed');
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'status',s.status,'format',s.format,'ordinal',s.ordinal) ORDER BY s.ordinal),'[]'::jsonb)
   INTO v_stages FROM il_universal.stages s WHERE s.organization_id=v_org.id AND s.tournament_id=v_t.id AND s.status IN ('published','completed');
  v_s:=coalesce((p_cmd->>'stage')::uuid,(v_stages->0->>'id')::uuid);
  IF v_s IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('organizationId',v_org.id,'tournamentId',v_t.id,'stageId',s.id,
   'status',s.status,'revision',s.revision,'tournamentStatus',v_t.status,'tournamentRevision',v_t.revision,
   'configuration',CASE WHEN s.ordinal=1 THEN tv.configuration ELSE tv.configuration->'configuration' END,
   'finalSummary',s.final_summary,
   'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'playerId',e.player_id) ORDER BY e.id)
     FROM il_universal.stage_entries se JOIN il_universal.entries e ON e.organization_id=se.organization_id AND e.tournament_id=se.tournament_id AND e.id=se.entry_id
     WHERE se.organization_id=v_org.id AND se.tournament_id=v_t.id AND se.stage_id=s.id),'[]'::jsonb),
   'nodes',coalesce((SELECT jsonb_agg(il_universal.official_node(v_org.id,v_t.id,s.id,b.slot_key) ORDER BY b.round_no,b.position)
     FROM il_universal.bracket_slots b WHERE b.organization_id=v_org.id AND b.tournament_id=v_t.id AND b.stage_id=s.id),'[]'::jsonb))
  INTO v_raw FROM il_universal.stages s
  JOIN il_universal.stage_versions sv ON sv.organization_id=s.organization_id AND sv.tournament_id=s.tournament_id AND sv.stage_id=s.id AND sv.version=1
  JOIN il_universal.tournament_versions tv ON tv.organization_id=sv.organization_id AND tv.tournament_id=sv.tournament_id AND tv.version=sv.tournament_version
  WHERE s.organization_id=v_org.id AND s.tournament_id=v_t.id AND s.id=v_s AND s.status IN ('published','completed');
  IF v_raw IS NULL THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'playerId',e.player_id,'nickname',coalesce(l.nickname,d.nickname,e.player_id)) ORDER BY e.id),'[]'::jsonb) INTO v_names
   FROM il_universal.stage_entries se JOIN il_universal.entries e ON e.organization_id=se.organization_id AND e.tournament_id=se.tournament_id AND e.id=se.entry_id
   JOIN il_universal.player_registry pr ON pr.player_id=e.player_id
   LEFT JOIN public.il_legacy_players l ON l.id=pr.legacy_id LEFT JOIN public.player_profiles d ON d.id=pr.dynamic_id
   WHERE se.organization_id=v_org.id AND se.tournament_id=v_t.id AND se.stage_id=v_s;
  RETURN jsonb_build_object('organization',jsonb_build_object('slug',v_org.slug,'name',v_org.name,'status',v_org.status),
   'tournament',jsonb_build_object('slug',v_t.slug,'title',v_t.title,'status',v_t.status,'createdAt',v_t.created_at),
   'stages',v_stages,'stageId',v_s,'raw',v_raw,'names',v_names);
 END IF;
 IF jsonb_typeof(p_cmd->'playerId') IS DISTINCT FROM 'string' OR (p_cmd->>'playerId') !~ '^[a-z0-9-]{1,80}$' THEN RAISE EXCEPTION 'Invalid player'; END IF;
 SELECT coalesce(l.nickname,d.nickname,pr.player_id) INTO v_nick FROM il_universal.player_registry pr
 LEFT JOIN public.il_legacy_players l ON l.id=pr.legacy_id LEFT JOIN public.player_profiles d ON d.id=pr.dynamic_id WHERE pr.player_id=p_cmd->>'playerId';
 IF NOT FOUND THEN RETURN NULL; END IF;
 WITH eligible AS MATERIALIZED (
  SELECT e.id AS entry_id,t.id AS tournament_id,t.organization_id,t.slug,t.title,t.status,t.created_at,o.slug AS org_slug,o.name AS org_name,o.status AS org_status
  FROM il_universal.entries e JOIN il_universal.tournaments t ON t.organization_id=e.organization_id AND t.id=e.tournament_id
  JOIN il_universal.organizations o ON o.id=t.organization_id
  WHERE e.player_id=p_cmd->>'playerId' AND t.status IN ('published','completed') AND (v_preview OR o.public_read_enabled)
 ), scored AS (
  SELECT e.organization_id,e.tournament_id,g.status,CASE WHEN g.entry_a=e.entry_id THEN g.goals_a ELSE g.goals_b END gf,
   CASE WHEN g.entry_a=e.entry_id THEN g.goals_b ELSE g.goals_a END ga
  FROM eligible e JOIN il_universal.games g ON g.organization_id=e.organization_id AND g.tournament_id=e.tournament_id AND (g.entry_a=e.entry_id OR g.entry_b=e.entry_id)
  JOIN il_universal.stages s ON s.organization_id=g.organization_id AND s.tournament_id=g.tournament_id AND s.id=g.stage_id
  WHERE s.status IN ('published','completed') AND g.status IN ('played','technical_score')
 ), totals AS (
  SELECT organization_id,tournament_id,count(*) played,count(*) FILTER(WHERE status='played') real_played,count(*) FILTER(WHERE gf>ga) wins,
   count(*) FILTER(WHERE gf=ga) draws,count(*) FILTER(WHERE gf<ga) losses,sum(gf) gf,sum(ga) ga FROM scored GROUP BY organization_id,tournament_id
 ), all_totals AS (
  SELECT coalesce(sum(played),0) played,coalesce(sum(real_played),0) real_played,coalesce(sum(wins),0) wins,coalesce(sum(draws),0) draws,
   coalesce(sum(losses),0) losses,coalesce(sum(gf),0) gf,coalesce(sum(ga),0) ga FROM totals
 ), page_entries AS (
  SELECT e.* FROM eligible e ORDER BY e.created_at DESC,e.organization_id,e.tournament_id LIMIT 21 OFFSET v_page*20
 )
 SELECT (SELECT count(*) FROM eligible),
  (SELECT jsonb_build_object('played',a.played,'realPlayed',a.real_played,'wins',a.wins,'draws',a.draws,'losses',a.losses,'goalsFor',a.gf,'goalsAgainst',a.ga) FROM all_totals a),
  coalesce(jsonb_agg(jsonb_build_object('slug',e.slug,'title',e.title,'status',e.status,'createdAt',e.created_at,
   'organization',jsonb_build_object('slug',e.org_slug,'name',e.org_name,'status',e.org_status),
   'stats',jsonb_build_object('played',coalesce(t.played,0),'realPlayed',coalesce(t.real_played,0),'wins',coalesce(t.wins,0),'draws',coalesce(t.draws,0),'losses',coalesce(t.losses,0),'goalsFor',coalesce(t.gf,0),'goalsAgainst',coalesce(t.ga,0)),
   'honours',coalesce((SELECT jsonb_agg(jsonb_build_object('stage',h.name,'rank',h.rank) ORDER BY h.ordinal,h.rank)
    FROM (
     SELECT s.name,s.ordinal,CASE WHEN s.final_summary->'placements'->>'champion'=e.entry_id::text THEN 1 WHEN s.final_summary->'placements'->>'runnerUp'=e.entry_id::text THEN 2 WHEN s.final_summary->'placements'->>'third'=e.entry_id::text THEN 3 ELSE 4 END AS rank
     FROM il_universal.stages s WHERE s.organization_id=e.organization_id AND s.tournament_id=e.tournament_id AND s.status='completed'
     AND e.entry_id::text IN (s.final_summary->'placements'->>'champion',s.final_summary->'placements'->>'runnerUp',s.final_summary->'placements'->>'third',s.final_summary->'placements'->>'fourth')
     UNION ALL
     SELECT s.name||CASE WHEN grp.val->>'groupNo' IS NOT NULL THEN ' · Група '||(grp.val->>'groupNo') ELSE '' END,s.ordinal,(row_data.val->>'rank')::integer
     FROM il_universal.stages s
     CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.final_summary->'standings')='array' THEN s.final_summary->'standings' ELSE '[]'::jsonb END) grp(val)
     CROSS JOIN LATERAL jsonb_array_elements(grp.val->'rows') row_data(val)
     WHERE s.organization_id=e.organization_id AND s.tournament_id=e.tournament_id AND s.status='completed' AND row_data.val->>'entryId'=e.entry_id::text
    ) h),'[]'::jsonb))
    ORDER BY e.created_at DESC,e.organization_id,e.tournament_id),'[]'::jsonb)
 INTO v_total,v_stats,v_items FROM page_entries e LEFT JOIN totals t ON t.organization_id=e.organization_id AND t.tournament_id=e.tournament_id;
 IF v_total=0 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('playerId',p_cmd->>'playerId','nickname',v_nick,'total',v_total,'stats',v_stats,'items',v_items-20,'more',jsonb_array_length(v_items)>20);
END;
$catalog$;
REVOKE ALL ON FUNCTION public.il_universal_catalog_v1(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $verify$
DECLARE fn record; api text; tab record;
BEGIN
 SELECT p.oid,p.proacl,p.prosecdef,p.proconfig,r.rolname,r.rolbypassrls,r.rolsuper INTO STRICT fn
 FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid='public.il_universal_catalog_v1(uuid,text,jsonb)'::regprocedure;
 IF NOT fn.prosecdef OR fn.rolname<>current_user OR NOT (fn.rolbypassrls OR fn.rolsuper) OR NOT fn.proconfig @> ARRAY['search_path=pg_catalog']
 OR EXISTS(SELECT 1 FROM aclexplode(coalesce(fn.proacl,acldefault('f', (SELECT proowner FROM pg_proc WHERE oid=fn.oid)))) a WHERE a.grantee=0)
 THEN RAISE EXCEPTION 'Unsafe catalog function'; END IF;
 FOREACH api IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(api,fn.oid,'EXECUTE') OR has_schema_privilege(api,'il_universal','USAGE,CREATE') THEN RAISE EXCEPTION 'Unexpected catalog grant'; END IF;
  FOR tab IN SELECT c.oid,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='il_universal' AND c.relkind='r' LOOP
   IF NOT tab.relrowsecurity OR NOT tab.relforcerowsecurity OR has_table_privilege(api,tab.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected table access'; END IF;
  END LOOP;
 END LOOP;
 IF public.il_universal_catalog_v1(NULL,NULL,'{"op":"org","org":"not-published","page":0}') IS NOT NULL THEN RAISE EXCEPTION 'Unexpected data'; END IF;
END;
$verify$;
ROLLBACK;
