-- READ ONLY | 5F4 | After creating the six tables, BEFORE 5F5 RPCs or any publication.
-- Not a preflight; missing tables are expected to error before installation.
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
    AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,15)='il_interseason_')) AS inventory_ok,
    (EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.il_interseason_tournaments'::regclass AND a.attname='revision' AND a.attnotnull AND a.atttypid='integer'::regtype AND pg_get_expr(d.adbin,d.adrelid)='0')
    AND NOT EXISTS (SELECT 1 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid=d.adrelid AND a.attnum=d.adnum WHERE d.adrelid='public.il_interseason_tournaments'::regclass AND a.attname='status')
    AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid='public.il_interseason_tournaments'::regclass AND k.conname='il_interseason_tournaments_status_check' AND pg_get_constraintdef(k.oid) LIKE '%active%' AND pg_get_constraintdef(k.oid) LIKE '%completed%' AND pg_get_constraintdef(k.oid) NOT LIKE '%draft%')) AS tournament_shape_ok,
    (NOT EXISTS (SELECT 1 FROM public.il_interseason_tournaments) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_participants) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_ties) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_games) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_awards) AND NOT EXISTS (SELECT 1 FROM public.il_interseason_audit_events)) AS empty_ok
)
SELECT jsonb_build_object('tables',(SELECT jsonb_object_agg(table_name,ok) FROM table_checks),'roles_ok',roles_ok,'catalog_ok',catalog_ok,'inventory_ok',inventory_ok,'tournament_shape_ok',tournament_shape_ok,'empty_ok',empty_ok,
 'all_ok',COALESCE((SELECT bool_and(ok) FROM table_checks) AND roles_ok AND catalog_ok AND inventory_ok AND tournament_shape_ok AND empty_ok,false)) AS phase5f4_postflight FROM checks;
