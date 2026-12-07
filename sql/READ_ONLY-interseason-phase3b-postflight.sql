-- Only SELECT; safe after RPC creation in the isolated PostgreSQL test database.
SELECT p.proname, p.prosecdef AS security_definer, p.provolatile AS volatility,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'il_interseason_publish_draw_v1';
