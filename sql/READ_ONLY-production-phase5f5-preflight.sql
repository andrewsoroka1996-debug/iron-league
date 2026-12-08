-- READ ONLY | 5F5 | Before 5F4+5F5. No private IDs.
-- All checks must be true.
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
 'all_ok',COALESCE((schema_preflight->>'all_ok')::boolean AND catalog_read_ok,false)) AS phase5f5_preflight FROM checks;
