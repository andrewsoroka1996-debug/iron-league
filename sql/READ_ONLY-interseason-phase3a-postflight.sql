-- READ-ONLY. Execute only after an explicitly approved and locally tested schema installation.
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced,
       (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'il_interseason_tournaments', 'il_interseason_participants',
    'il_interseason_ties', 'il_interseason_games',
    'il_interseason_awards', 'il_interseason_audit_events'
  )
ORDER BY c.relname;

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name IN (
  'il_interseason_tournaments', 'il_interseason_participants',
  'il_interseason_ties', 'il_interseason_games',
  'il_interseason_awards', 'il_interseason_audit_events'
)
  AND grantee IN ('anon','authenticated','service_role')
ORDER BY grantee, table_name, privilege_type;
