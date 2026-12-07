-- READ-ONLY; safe to run in SQL Editor. Do NOT run the schema SQL in Production.
SELECT c.relname AS existing_interseason_object,
       c.relkind AS object_kind
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname LIKE 'il_interseason_%'
ORDER BY c.relname;

SELECT
 (SELECT count(*) FROM public.il_legacy_players) AS legacy_player_ids,
 (SELECT count(*) FROM public.player_profiles) AS dynamic_player_ids,
 (SELECT count(*) FROM public.il_legacy_players l
   WHERE EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id = l.id)) AS overlap_ids,
 (SELECT count(*) FROM public.player_discord_links dl
   WHERE NOT EXISTS (SELECT 1 FROM public.il_legacy_players l WHERE l.id = dl.player_id)
     AND NOT EXISTS (SELECT 1 FROM public.player_profiles p WHERE p.id = dl.player_id)) AS discord_links_missing_from_both_catalogs;
