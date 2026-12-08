-- REVIEW ONLY | Phase 5F6C | reverse 5F4+5F5 interseason migration
-- Never execute this file or selected statements. No approval to remove blockers.
-- Phase 9: fresh backup, exact live catalog diff, closed write gates, isolated rehearsal,
-- compatible deployed code, no new dependencies, and separate owner approval required.
BEGIN;
DO $review_only$ BEGIN
  RAISE EXCEPTION 'STOP: REVIEW ONLY reverse migration; execution not approved';
END; $review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle TO 'ISO, MDY';
SET LOCAL IntervalStyle TO 'postgres';
SET LOCAL extra_float_digits TO 0;
-- Deliberate second blocker: SQL cannot verify external Vercel/Auth gates or fresh backup.
DO $phase9_external_gate$ BEGIN
  RAISE EXCEPTION 'STOP: Phase 9 must create a separately approved execution candidate';
END; $phase9_external_gate$;
LOCK TABLE public.il_prod_discord_signup_control_v2, public.il_interseason_tournaments, public.il_interseason_participants, public.il_interseason_ties, public.il_interseason_games, public.il_interseason_awards, public.il_interseason_audit_events IN ACCESS EXCLUSIVE MODE;
DO $phase5f5_postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f5_postflight INTO v_result FROM (
    WITH schema_check AS (
    WITH expected(table_name,columns,privileges,fk_count,named_checks) AS (VALUES
        ('il_interseason_tournaments',ARRAY['id','slug','title','kind','participant_count','status','schema_version','revision','champion_player_id','finalist_player_id','source_url','original_format','details','created_at','updated_at','completed_at'],ARRAY['SELECT','INSERT','UPDATE']::text[],2,ARRAY['il_interseason_tournaments_slug_check','il_interseason_tournaments_title_check','il_interseason_tournaments_format_check','il_interseason_tournaments_distinct_finalists_check','il_interseason_tournaments_completed_check']::text[]),
        ('il_interseason_participants',ARRAY['tournament_id','player_id','initial_slot','display_name_snapshot','created_at'],ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[],1,ARRAY['il_interseason_participants_player_check','il_interseason_participants_slot_check','il_interseason_participants_name_check']::text[]),
        ('il_interseason_ties',ARRAY['tournament_id','tie_key','bracket','round_no','position_no','legs_required','source_a_kind','source_a_player_id','source_a_tie_key','source_b_kind','source_b_player_id','source_b_tie_key','special','tie_break_winner_player_id','created_at'],ARRAY['SELECT','INSERT','UPDATE']::text[],6,ARRAY['il_interseason_ties_key_check','il_interseason_ties_source_a_shape','il_interseason_ties_source_b_shape','il_interseason_ties_distinct_seeds_check','il_interseason_ties_not_self_a_check','il_interseason_ties_not_self_b_check']::text[]),
        ('il_interseason_games',ARRAY['tournament_id','tie_key','leg_number','player_a_id','player_b_id','goals_a','goals_b','status','approved_at','created_at','updated_at'],ARRAY['SELECT','INSERT','UPDATE','DELETE']::text[],3,ARRAY['il_interseason_games_distinct_players_check','il_interseason_games_score_range_check','il_interseason_games_approval_check']::text[]),
        ('il_interseason_awards',ARRAY['tournament_id','award','player_id','awarded_at'],ARRAY['SELECT','INSERT']::text[],1,ARRAY[]::text[]),
        ('il_interseason_audit_events',ARRAY['id','tournament_id','event_kind','actor_user_id','details','created_at'],ARRAY['SELECT','INSERT']::text[],1,ARRAY[]::text[])
    ), table_checks AS (
     SELECT e.table_name, COALESCE(c.relkind='r' AND pg_get_userbyid(c.relowner)='postgres'
        AND c.relrowsecurity AND c.relforcerowsecurity
        AND (SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=e.columns
        AND (SELECT count(*) FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='f')=e.fk_count
        AND NOT EXISTS (SELECT 1 FROM unnest(e.named_checks) x(name) WHERE NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='c' AND k.conname=x.name))
        AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype='p')
        AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid=c.oid AND NOT k.convalidated)
        AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND (NOT i.indisvalid OR NOT i.indisready))
        AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid)
        AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal)
        AND c.relacl IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee<>c.relowner AND
          (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable OR NOT a.privilege_type=ANY(e.privileges)))
        AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated'),('supabase_auth_admin'),('service_role')) r(role_name)
          CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('TRIGGER'),('REFERENCES'),('MAINTAIN')) v(priv)
          WHERE has_table_privilege(r.role_name,c.oid,v.priv) IS DISTINCT FROM (r.role_name='service_role' AND v.priv=ANY(e.privileges)))
        AND NOT EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated'),('supabase_auth_admin'),('service_role')) r(role_name)
          CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) v(priv)
          WHERE has_any_column_privilege(r.role_name,c.oid,v.priv) IS DISTINCT FROM (r.role_name='service_role' AND v.priv=ANY(e.privileges)))
        AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND a.attacl IS NOT NULL)
        ,false) AS ok
     FROM expected e LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||e.table_name)
    ), checks AS (
     SELECT (current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
        AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','supabase_auth_admin'))=5
        AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolsuper)
        AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','supabase_auth_admin') AND (rolbypassrls OR rolsuper))
        AND has_schema_privilege('service_role','public','USAGE')) AS roles_ok,
        ((SELECT count(*) FROM public.il_legacy_players)=105
        AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
        AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
        AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
        AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p ON p.id=l.id)
        AND NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players p WHERE p.id=l.player_id) AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=l.player_id))) AS catalog_ok,
        ((SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_' AND c.relkind NOT IN ('i','I'))=6
        AND (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')=5) AS inventory_ok,
        (EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.il_interseason_tournaments'::regclass AND a.attname='revision' AND a.attnotnull AND a.atttypid='integer'::regtype AND pg_get_expr(d.adbin,d.adrelid)='0')
        AND NOT EXISTS (SELECT 1 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum WHERE d.adrelid='public.il_interseason_tournaments'::regclass AND a.attname='status')
        AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid='public.il_interseason_tournaments'::regclass AND k.conname='il_interseason_tournaments_status_check' AND pg_get_constraintdef(k.oid) LIKE '%active%' AND pg_get_constraintdef(k.oid) LIKE '%completed%' AND pg_get_constraintdef(k.oid) NOT LIKE '%draft%')) AS tournament_shape_ok,
        (NOT EXISTS (SELECT 1 FROM public.il_interseason_tournaments) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_participants) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_ties) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_games) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_awards) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_audit_events)) AS empty_ok
    )
    SELECT jsonb_build_object('tables',(SELECT jsonb_object_agg(table_name,ok) FROM table_checks),'roles_ok',roles_ok,'catalog_ok',catalog_ok,'inventory_ok',inventory_ok,'tournament_shape_ok',tournament_shape_ok,'empty_ok',empty_ok,
     'all_ok',COALESCE((SELECT bool_and(ok) FROM table_checks) AND roles_ok AND catalog_ok AND inventory_ok AND tournament_shape_ok AND empty_ok,false)) AS phase5f4_postflight FROM checks
    ), expected(name,signature,args,result_type,volatility,language_name,body_md5,config) AS (VALUES
        ('il_interseason_publish_draw_v1','public.il_interseason_publish_draw_v1(jsonb)',ARRAY['p_payload']::text[],'uuid','v','plpgsql','19f3d881df8e919caa39822c0409fe28',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
        ('il_interseason_snapshot_v1','public.il_interseason_snapshot_v1(text)',ARRAY['p_slug']::text[],'jsonb','s','sql','db22f1fb7a2e12ae87d4e516840e48ad',ARRAY['search_path=pg_catalog, pg_temp','timezone=UTC']::text[]),
        ('il_interseason_approve_result_v1','public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','bddcef53c745e528f810fdbc6f107a72',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
        ('il_interseason_revert_result_v1','public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_reason','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','51e547d386ac92a0124a8ea1e782f94e',ARRAY['search_path=pg_catalog, pg_temp']::text[]),
        ('il_interseason_replace_player_v1','public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text)',ARRAY['p_slug','p_expected_revision','p_expected_snapshot','p_plan','p_reason','p_actor_user_id','p_actor_discord_id']::text[],'integer','v','plpgsql','82775c1d85982968be12b78f56537e1c',ARRAY['search_path=pg_catalog, pg_temp']::text[])
    ), checked AS (
     SELECT e.name, COALESCE(p.oid IS NOT NULL AND pg_get_userbyid(p.proowner)='postgres'
       AND p.prokind='f' AND NOT p.prosecdef AND NOT p.proretset AND NOT p.proleakproof AND NOT p.proisstrict
       AND p.pronargdefaults=0 AND p.provariadic=0 AND p.proargmodes IS NULL AND p.proargnames=e.args
       AND p.prorettype=to_regtype(e.result_type) AND p.provolatile::text=e.volatility
       AND (SELECT lanname FROM pg_language WHERE oid=p.prolang)=e.language_name
       AND ARRAY(SELECT lower(split_part(c,'=',1))||'='||substring(c from position('=' in c)+1) FROM unnest(p.proconfig) WITH ORDINALITY x(c,i) ORDER BY i)=e.config
       AND md5(replace(p.prosrc,chr(13)||chr(10),chr(10)))=e.body_md5
       AND p.proacl IS NOT NULL
       AND has_function_privilege('service_role',p.oid,'EXECUTE')
       AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
       AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
       AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
       AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner AND
          (a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='service_role') OR a.is_grantable OR a.privilege_type<>'EXECUTE'))
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'),false) AS ok
     FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
    ), checks AS (
     SELECT phase5f4_postflight AS schema_postflight, (has_column_privilege('service_role','public.il_legacy_players','id','SELECT')
        AND has_column_privilege('service_role','public.player_profiles','id','SELECT')
        AND has_schema_privilege('service_role','public','USAGE')) AS catalog_read_ok FROM schema_check
    )
    SELECT jsonb_build_object('schema_postflight',schema_postflight,'catalog_read_ok',catalog_read_ok,
     'functions',(SELECT jsonb_object_agg(name,ok) FROM checked),
     'all_ok',COALESCE((schema_postflight->>'all_ok')::boolean AND catalog_read_ok AND (SELECT bool_and(ok) FROM checked),false)) AS phase5f5_postflight FROM checks
  ) q;
  IF (v_result->>'all_ok')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'STOP: phase5f5_postflight failed: %',v_result;
  END IF;
END
$phase5f5_postflight$;

-- Forward postflight requires all six tables empty; repeat independently after locks.
DO $empty_guard$ BEGIN
  IF EXISTS (SELECT 1 FROM public.il_interseason_tournaments) OR
     EXISTS (SELECT 1 FROM public.il_interseason_participants) OR
     EXISTS (SELECT 1 FROM public.il_interseason_ties) OR
     EXISTS (SELECT 1 FROM public.il_interseason_games) OR
     EXISTS (SELECT 1 FROM public.il_interseason_awards) OR
     EXISTS (SELECT 1 FROM public.il_interseason_audit_events) THEN
    RAISE EXCEPTION 'STOP: interseason data exists; preserve all tournament history';
  END IF;
END; $empty_guard$;
DROP FUNCTION public.il_interseason_publish_draw_v1(jsonb) RESTRICT;
DROP FUNCTION public.il_interseason_snapshot_v1(text) RESTRICT;
DROP FUNCTION public.il_interseason_approve_result_v1(text,integer,jsonb,jsonb,uuid,text) RESTRICT;
DROP FUNCTION public.il_interseason_revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_interseason_replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) RESTRICT;
DROP TABLE public.il_interseason_tournaments,
  public.il_interseason_participants,
  public.il_interseason_ties,
  public.il_interseason_games,
  public.il_interseason_awards,
  public.il_interseason_audit_events RESTRICT;
DO $reverse45_postflight$
DECLARE v_result jsonb;
BEGIN
  SELECT q.phase5f5_preflight INTO v_result FROM (
WITH base AS (
WITH checks AS (
 SELECT (current_user='postgres' AND current_setting('server_version_num')::int / 10000=17
    AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role','supabase_auth_admin'))=5
    AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND rolbypassrls AND NOT rolsuper)
    AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','supabase_auth_admin') AND (rolbypassrls OR rolsuper))
    AND has_schema_privilege('service_role','public','USAGE')) AS roles_ok,
    (NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND left(c.relname,15)='il_interseason_')
    AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')
    AND NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND (left(t.typname,15)='il_interseason_' OR left(t.typname,16)='_il_interseason_'))) AS namespace_ok,
    ((SELECT count(*) FROM public.il_legacy_players)=105
    AND (SELECT md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) FROM public.il_legacy_players)='1878d40a25fa21a10055cb7fb4ac0aea'
    AND (SELECT count(*) FROM public.il_prod_discord_signup_control_v2)=1
    AND (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) IS FALSE
    AND NOT EXISTS (SELECT 1 FROM public.il_legacy_players l JOIN public.player_profiles p ON p.id=l.id)
    AND NOT EXISTS (SELECT 1 FROM public.player_discord_links l WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players p WHERE p.id=l.player_id) AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id=l.player_id))) AS catalog_ok
)
SELECT jsonb_build_object('roles_ok',roles_ok,'namespace_ok',namespace_ok,'catalog_ok',catalog_ok,'all_ok',COALESCE(roles_ok AND namespace_ok AND catalog_ok,false)) AS phase5f4_preflight FROM checks
), checks AS (
  SELECT phase5f4_preflight AS schema_preflight, (has_column_privilege('service_role','public.il_legacy_players','id','SELECT')
    AND has_column_privilege('service_role','public.player_profiles','id','SELECT')
    AND has_schema_privilege('service_role','public','USAGE')) AS catalog_read_ok FROM base
)
SELECT jsonb_build_object('schema_preflight',schema_preflight,'catalog_read_ok',catalog_read_ok,
 'all_ok',COALESCE((schema_preflight->>'all_ok')::boolean AND catalog_read_ok,false)) AS phase5f5_preflight FROM checks
  ) q;
  IF (v_result->>'all_ok') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'STOP: reverse45_postflight failed: %', v_result;
  END IF;
END; $reverse45_postflight$;
ROLLBACK;
