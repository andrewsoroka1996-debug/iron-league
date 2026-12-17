-- Only aggregate/schema metadata. No private account values, writes or locks.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='15s';
SELECT jsonb_build_object(
 'server_version',current_setting('server_version'),
 'universal_schema_exists',to_regnamespace('il_universal') IS NOT NULL,
 'required_relations',jsonb_build_object(
  'legacy_players',to_regclass('public.il_legacy_players') IS NOT NULL,
  'dynamic_players',to_regclass('public.player_profiles') IS NOT NULL,
  'auth_users',to_regclass('auth.users') IS NOT NULL,
  'auth_identities',to_regclass('auth.identities') IS NOT NULL,
  'erasure_jobs',to_regclass('public.il_account_erasure_jobs') IS NOT NULL),
 'legacy_count',(SELECT count(*) FROM public.il_legacy_players),
 'dynamic_count',(SELECT count(*) FROM public.player_profiles),
 'casefold_id_collisions',(SELECT count(*) FROM public.il_legacy_players l JOIN public.player_profiles p ON lower(l.id)=lower(p.id)),
 'ids_outside_contract',(SELECT count(*) FROM (SELECT id FROM public.il_legacy_players UNION ALL SELECT id FROM public.player_profiles) q WHERE id !~ '^[a-z0-9-]{1,80}$'),
 'links_without_exact_single_source',(SELECT count(*) FROM public.player_discord_links x WHERE
   (EXISTS(SELECT 1 FROM public.il_legacy_players l WHERE l.id=x.player_id)) =
   (EXISTS(SELECT 1 FROM public.player_profiles p WHERE p.id=x.player_id))),
 'identity_columns',(SELECT jsonb_object_agg(attname,format_type(atttypid,atttypmod)) FROM pg_attribute WHERE attrelid='auth.identities'::regclass AND attnum>0 AND NOT attisdropped AND attname IN ('user_id','provider','provider_id','identity_data')),
 'erasure_in_progress',(SELECT count(*) FROM public.il_account_erasure_jobs WHERE state<>'completed')
) AS u1_preflight;
ROLLBACK;
