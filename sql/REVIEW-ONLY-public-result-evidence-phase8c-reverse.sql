-- REVIEW ONLY. Empty-only reverse, before 7B/7A. Never erase any proof, history or generation.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 8C REVERSE REVIEW ONLY: freeze/drain, separate approval and verified physical Storage inventory required'; END $blocked$;
LOCK TABLE public.matches,public.il_interseason_tournaments,public.il_interseason_games,public.il_result_request_revisions,public.il_public_result_generations,public.il_public_result_bindings IN ACCESS EXCLUSIVE MODE;
DO $empty$ BEGIN
 IF EXISTS(SELECT 1 FROM public.il_public_result_bindings) OR EXISTS(SELECT 1 FROM public.il_public_result_generations) OR EXISTS(SELECT 1 FROM public.il_result_request_revisions) OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2') THEN RAISE EXCEPTION 'Nonempty proof state requires a separate preservation/recovery plan'; END IF;
END $empty$;
DO $verify$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_bump_v1(text)') AND md5(prosrc)='eb3fc6b61f2acba2a902f037a358e7fa') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_bump_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_source_changed_v1()') AND md5(prosrc)='99b0dbed1fc8d1204255f368d3306572') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_source_changed_v1()'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_event_changed_v1()') AND md5(prosrc)='732bb33a65ad07a9e51e695831486555') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_event_changed_v1()'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_target_v1(text)') AND md5(prosrc)='6b2a3b66062ca714812ddafbe39e0bf1') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_target_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_metadata_ready_v1(text,integer)') AND md5(prosrc)='d74564fe7ef359ad54da509bacff6c53') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_metadata_ready_v1(text,integer)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)') AND md5(prosrc)='ef7d3220c6a826d5fba2e9c3ee0768b5') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_result_read_v1(text)') AND md5(prosrc)='1482ba628232084a1af40b1f2e82e7a2') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_result_read_v1(text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean)') AND md5(prosrc)='7acf93f4f4261f75717843dbc4fb8502') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_list_v1(text,text,text,uuid,text)') AND md5(prosrc)='f60e16a110e0f43178fa40942f194b49') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_list_v1(text,text,text,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_snapshot_v1(text,uuid,text)') AND md5(prosrc)='bb773cde9e4b23c8a50d5d9e14bf88dd') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_snapshot_v1(text,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer)') AND md5(prosrc)='419d232fa898506c6022c9f4cfe32b97') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_inspect_v1(uuid,uuid,text)') AND md5(prosrc)='4585216b97fd0d4dee0eea260bc66639') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_inspect_v1(uuid,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_finalize_v1(uuid,uuid,text)') AND md5(prosrc)='5f61df60558df31651a127bd0bc30b4a') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_finalize_v1(uuid,uuid,text)'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean)') AND md5(prosrc)='0b6ee002d732e9c76912901508169416') THEN RAISE EXCEPTION 'Unexpected body: public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean)'; END IF;
END $verify$;
DROP TRIGGER il_public_result_matches_changed_v1 ON public.matches;
DROP TRIGGER il_public_result_games_changed_v1 ON public.il_interseason_games;
DROP TRIGGER il_public_result_event_changed_v1 ON public.il_interseason_tournaments;
DROP FUNCTION public.il_public_manual_abandon_v1(uuid,uuid,text,boolean,boolean) RESTRICT;
DROP FUNCTION public.il_public_manual_finalize_v1(uuid,uuid,text) RESTRICT;
DROP FUNCTION public.il_public_manual_inspect_v1(uuid,uuid,text) RESTRICT;
DROP FUNCTION public.il_public_manual_reserve_v1(uuid,uuid,text,jsonb,text,text,integer) RESTRICT;
DROP FUNCTION public.il_public_manual_snapshot_v1(text,uuid,text) RESTRICT;
DROP FUNCTION public.il_public_manual_list_v1(text,text,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_public_manual_projection_v1(public.il_public_result_bindings,jsonb,boolean) RESTRICT;
DROP FUNCTION public.il_public_result_read_v1(text) RESTRICT;
DROP FUNCTION public.il_public_result_decide_v1(uuid,text,text,uuid,text,text,integer,jsonb,jsonb) RESTRICT;
DROP FUNCTION public.il_public_result_metadata_ready_v1(text,integer) RESTRICT;
DROP FUNCTION public.il_public_result_target_v1(text) RESTRICT;
DROP FUNCTION public.il_public_result_event_changed_v1() RESTRICT;
DROP FUNCTION public.il_public_result_source_changed_v1() RESTRICT;
DROP FUNCTION public.il_public_result_bump_v1(text) RESTRICT;
DROP TABLE public.il_public_result_bindings RESTRICT;
DROP TABLE public.il_public_result_generations RESTRICT;
-- Do not restore direct decision grants automatically. Phase 7B remains closed until separately approved.
ROLLBACK;
