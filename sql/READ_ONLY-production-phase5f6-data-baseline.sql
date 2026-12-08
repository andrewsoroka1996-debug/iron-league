-- Iron League | Phase 5F6A.3 | Data integrity evidence only.
-- Expected Production project: mrihbcbmpzenhepaglcm (verify in dashboard).
-- One SELECT; no mutations, no RPC, no raw records or Auth tokens in output.
-- Hash v1: SHA-256 of UTF8 JSONB array, sorted by canonical row text COLLATE C.
-- Compare only with the same algorithm, projections and serialization settings.
-- Requests exclude the planned discord_user_id column; verify its backfill separately.
-- Auth hashes cover stable IDs/bindings, not sessions, tokens or user metadata.
-- Storage hashes cover database metadata only, not physical object bytes.
WITH targets(dataset) AS (VALUES
  ('public.association_league_finalizations'),
  ('public.association_seed_ranks'),
  ('public.coefficient_adjustment_events'),
  ('public.coop_teams'),
  ('public.featured_matches'),
  ('public.il_legacy_players'),
  ('public.il_pending_player_request_slots'),
  ('public.il_prod_discord_allowlist_v1'),
  ('public.il_prod_discord_signup_control_v2'),
  ('public.match_result_revert_log'),
  ('public.match_unplayed_close_log'),
  ('public.matches'),
  ('public.news'),
  ('public.player_discord_link_requests'),
  ('public.player_discord_links'),
  ('public.player_emblems'),
  ('public.player_profile_creation_requests'),
  ('public.player_profiles'),
  ('public.player_replacements'),
  ('public.weekly_featured_matches'),
  ('public.coefficient_adjustments_current'),
  ('auth.users:ids'),
  ('auth.identities:binding'),
  ('storage.buckets:config'),
  ('storage.objects:stable_metadata')
), row_payload AS (
  SELECT 'public.association_league_finalizations'::text AS dataset, to_jsonb(t) AS payload FROM public.association_league_finalizations t
  UNION ALL
  SELECT 'public.association_seed_ranks'::text AS dataset, to_jsonb(t) AS payload FROM public.association_seed_ranks t
  UNION ALL
  SELECT 'public.coefficient_adjustment_events'::text AS dataset, to_jsonb(t) AS payload FROM public.coefficient_adjustment_events t
  UNION ALL
  SELECT 'public.coop_teams'::text AS dataset, to_jsonb(t) AS payload FROM public.coop_teams t
  UNION ALL
  SELECT 'public.featured_matches'::text AS dataset, to_jsonb(t) AS payload FROM public.featured_matches t
  UNION ALL
  SELECT 'public.il_legacy_players'::text AS dataset, to_jsonb(t) AS payload FROM public.il_legacy_players t
  UNION ALL
  SELECT 'public.il_pending_player_request_slots'::text AS dataset, to_jsonb(t) AS payload FROM public.il_pending_player_request_slots t
  UNION ALL
  SELECT 'public.il_prod_discord_allowlist_v1'::text AS dataset, to_jsonb(t) AS payload FROM public.il_prod_discord_allowlist_v1 t
  UNION ALL
  SELECT 'public.il_prod_discord_signup_control_v2'::text AS dataset, to_jsonb(t) AS payload FROM public.il_prod_discord_signup_control_v2 t
  UNION ALL
  SELECT 'public.match_result_revert_log'::text AS dataset, to_jsonb(t) AS payload FROM public.match_result_revert_log t
  UNION ALL
  SELECT 'public.match_unplayed_close_log'::text AS dataset, to_jsonb(t) AS payload FROM public.match_unplayed_close_log t
  UNION ALL
  SELECT 'public.matches'::text AS dataset, to_jsonb(t) AS payload FROM public.matches t
  UNION ALL
  SELECT 'public.news'::text AS dataset, to_jsonb(t) AS payload FROM public.news t
  UNION ALL
  SELECT 'public.player_discord_link_requests'::text AS dataset, to_jsonb(t) - 'discord_user_id' AS payload FROM public.player_discord_link_requests t
  UNION ALL
  SELECT 'public.player_discord_links'::text AS dataset, to_jsonb(t) AS payload FROM public.player_discord_links t
  UNION ALL
  SELECT 'public.player_emblems'::text AS dataset, to_jsonb(t) AS payload FROM public.player_emblems t
  UNION ALL
  SELECT 'public.player_profile_creation_requests'::text AS dataset, to_jsonb(t) - 'discord_user_id' AS payload FROM public.player_profile_creation_requests t
  UNION ALL
  SELECT 'public.player_profiles'::text AS dataset, to_jsonb(t) AS payload FROM public.player_profiles t
  UNION ALL
  SELECT 'public.player_replacements'::text AS dataset, to_jsonb(t) AS payload FROM public.player_replacements t
  UNION ALL
  SELECT 'public.weekly_featured_matches'::text AS dataset, to_jsonb(t) AS payload FROM public.weekly_featured_matches t
  UNION ALL
  SELECT 'public.coefficient_adjustments_current'::text AS dataset, to_jsonb(t) AS payload FROM public.coefficient_adjustments_current t
  UNION ALL
  SELECT 'auth.users:ids'::text AS dataset, jsonb_build_array(t.id) AS payload FROM auth.users t
  UNION ALL
  SELECT 'auth.identities:binding'::text AS dataset, jsonb_build_array(t.user_id,t.provider,t.provider_id) AS payload FROM auth.identities t
  UNION ALL
  SELECT 'storage.buckets:config'::text AS dataset, to_jsonb(t) - 'updated_at' AS payload FROM storage.buckets t
  UNION ALL
  SELECT 'storage.objects:stable_metadata'::text AS dataset, jsonb_build_object('id',t.id,'bucket_id',t.bucket_id,'name',t.name,'version',to_jsonb(t)->'version','metadata',to_jsonb(t)->'metadata','user_metadata',to_jsonb(t)->'user_metadata','created_at',t.created_at,'updated_at',t.updated_at) AS payload FROM storage.objects t
), digests AS (
  SELECT d.dataset, count(r.payload) AS row_count,
    encode(sha256(convert_to(COALESCE(jsonb_agg(r.payload ORDER BY r.payload::text COLLATE "C")
      FILTER (WHERE r.payload IS NOT NULL),'[]'::jsonb)::text,'UTF8')),'hex') AS sha256
  FROM targets d LEFT JOIN row_payload r USING(dataset) GROUP BY d.dataset
), match_seasons AS (
  SELECT season, count(*) AS row_count,
    encode(sha256(convert_to(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C")::text,'UTF8')),'hex') AS sha256
  FROM public.matches t GROUP BY season
), legacy AS (
  SELECT count(*) AS row_count, count(DISTINCT id) AS unique_ids,
    md5(string_agg(encode(convert_to(id,'UTF8'),'hex')||':'||encode(convert_to(nickname,'UTF8'),'hex'),chr(10) ORDER BY id COLLATE "C")) AS registry_md5,
    count(*) FILTER (WHERE nickname_key IS DISTINCT FROM lower(normalize(btrim(nickname),NFC))) AS invalid_nickname_keys
  FROM public.il_legacy_players
), account_baseline AS (
  SELECT
    (SELECT count(*) FROM auth.users) AS auth_users,
    (SELECT count(*) FROM auth.identities) AS auth_identities,
    (SELECT count(*) FROM public.player_discord_links) AS links,
    (SELECT count(*) FROM public.player_discord_link_requests) AS link_requests,
    (SELECT count(*) FROM public.player_profile_creation_requests) AS profile_requests,
    (SELECT count(*) FROM public.player_profiles) AS dynamic_profiles,
    (SELECT count(*) FROM public.il_pending_player_request_slots) AS pending_slots,
    (SELECT count(*) FROM public.il_prod_discord_allowlist_v1) AS allowlist_rows,
    (SELECT count(*) FROM public.il_prod_discord_signup_control_v2) AS signup_control_rows,
    (SELECT public_signup_enabled FROM public.il_prod_discord_signup_control_v2 WHERE singleton_id=1) AS public_signup_enabled,
    (SELECT count(*) FROM public.player_discord_link_requests r
      JOIN public.player_discord_links l ON l.auth_user_id=r.auth_user_id AND l.player_id=r.player_id
      JOIN public.il_legacy_players p ON p.id=l.player_id
      JOIN auth.users u ON u.id=l.auth_user_id
      JOIN auth.identities i ON i.user_id=u.id AND i.provider='discord' AND i.provider_id=l.discord_user_id
      JOIN public.il_prod_discord_allowlist_v1 a ON a.discord_user_id=l.discord_user_id
      WHERE p.id='andrew-sm' AND p.nickname='Andrew_SM' AND r.status='approved'
        AND r.decided_at IS NOT NULL AND r.decision_reason IS NULL
        AND l.discord_user_id ~ '^[0-9]{17,20}$'
        AND (i.identity_data IS NULL OR jsonb_typeof(i.identity_data) IN ('object','null'))
        AND (NOT COALESCE(i.identity_data ? 'provider_id',false) OR i.identity_data->'provider_id'=to_jsonb(l.discord_user_id))
        AND (NOT COALESCE(i.identity_data ? 'sub',false) OR i.identity_data->'sub'=to_jsonb(l.discord_user_id))
    ) AS verified_existing_binding
), sequence_state AS (
  SELECT 'public.association_seed_ranks_id_seq'::text AS name,last_value::text,is_called FROM public.association_seed_ranks_id_seq
  UNION ALL SELECT 'public.coefficient_adjustment_events_id_seq',last_value::text,is_called FROM public.coefficient_adjustment_events_id_seq
  UNION ALL SELECT 'public.weekly_featured_matches_id_seq',last_value::text,is_called FROM public.weekly_featured_matches_id_seq
), sections AS (
  SELECT '00_environment'::text AS section,'environment'::text AS object_key,
    jsonb_build_object('captured_at',statement_timestamp(),'database',current_database(),
      'current_user',current_user,'server_version',current_setting('server_version'),
      'expected_environment',current_user='postgres' AND current_setting('server_version_num')::int/10000=17,
      'timezone',current_setting('TimeZone'),'datestyle',current_setting('DateStyle'),
      'intervalstyle',current_setting('IntervalStyle'),'extra_float_digits',current_setting('extra_float_digits'),
      'server_encoding',current_setting('server_encoding'),'hash_version','sha256-jsonb-array-c-v1',
      'datasets',(SELECT count(*) FROM targets)) AS evidence
  UNION ALL SELECT '01_data_digest',d.dataset,jsonb_build_object('row_count',d.row_count,'sha256',d.sha256) FROM digests d
  UNION ALL SELECT '02_matches_by_season',m.season::text,jsonb_build_object('row_count',m.row_count,'sha256',m.sha256) FROM match_seasons m
  UNION ALL SELECT '03_legacy_check','legacy_registry',to_jsonb(l)||jsonb_build_object('expected_md5','1878d40a25fa21a10055cb7fb4ac0aea','exact_match',COALESCE(l.row_count=105 AND l.unique_ids=105 AND l.invalid_nickname_keys=0 AND l.registry_md5='1878d40a25fa21a10055cb7fb4ac0aea',false)) FROM legacy l
  UNION ALL SELECT '04_account_check','account_baseline',to_jsonb(a)||jsonb_build_object('exact_match',COALESCE(a.auth_users=1 AND a.auth_identities=1 AND a.links=1 AND a.link_requests=1 AND a.profile_requests=0 AND a.dynamic_profiles=0 AND a.pending_slots=0 AND a.allowlist_rows=1 AND a.signup_control_rows=1 AND a.public_signup_enabled IS FALSE AND a.verified_existing_binding=1,false)) FROM account_baseline a
  UNION ALL SELECT '05_storage_counts',b.id,jsonb_build_object('object_count',count(o.id),'public',b.public) FROM storage.buckets b LEFT JOIN storage.objects o ON o.bucket_id=b.id GROUP BY b.id,b.public
  UNION ALL SELECT '06_sequences',s.name,jsonb_build_object('last_value',s.last_value,'is_called',s.is_called,'max',p.seqmax::text,'min',p.seqmin::text,'increment',p.seqincrement::text,'start',p.seqstart::text,'cache',p.seqcache::text,'cycle',p.seqcycle) FROM sequence_state s JOIN pg_catalog.pg_sequence p ON p.seqrelid=to_regclass(s.name)
)
SELECT section,object_key,evidence,count(*) OVER () AS total_result_rows
FROM sections ORDER BY section,object_key COLLATE "C";
