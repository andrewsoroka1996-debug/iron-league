SELECT current_database() AS db, inet_server_addr() AS server,
  inet_server_port() AS port,
  to_regclass('public.il_interseason_tournaments') AS base_table,
  to_regprocedure('public.il_interseason_publish_draw_v1(jsonb)') AS publish_rpc,
  to_regclass('public.il_interseason_draw_drafts') AS existing_drafts,
  to_regprocedure('public.il_interseason_save_draw_draft_v1(text,text,jsonb,bigint)') AS existing_save_rpc;
