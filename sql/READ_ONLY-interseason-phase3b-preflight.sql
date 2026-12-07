-- Run ONLY against the isolated PG 17 test database before phase 3B SQL.
SELECT current_database() AS db, inet_server_port() AS port,
       to_regclass('public.il_interseason_tournaments') AS table_3a,
       to_regprocedure('public.il_interseason_publish_draw_v1(jsonb)') AS existing_rpc;
