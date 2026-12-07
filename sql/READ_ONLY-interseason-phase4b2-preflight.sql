-- Metadata only. Run only at the separate approved migration review step.
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('il_interseason_tournaments','il_interseason_participants','il_interseason_ties','il_interseason_games','il_interseason_awards','il_interseason_audit_events')
ORDER BY table_name, ordinal_position;
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer, p.proacl AS privileges
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('il_interseason_publish_draw_v1','il_interseason_snapshot_v1','il_interseason_approve_result_v1');
