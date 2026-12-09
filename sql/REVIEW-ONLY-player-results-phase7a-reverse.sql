-- REVIEW ONLY. Never remove evidence, history, official results or the Storage bucket.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 7A REVERSE REVIEW ONLY: freeze and drain all writers; verify backups and exact dependencies'; END $blocked$;
LOCK TABLE public.matches,public.il_interseason_tournaments,public.il_interseason_games IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.il_result_target_generations,public.il_result_request_revisions IN ACCESS EXCLUSIVE MODE;
DO $empty$
BEGIN
  IF EXISTS(SELECT 1 FROM public.il_result_request_revisions) OR EXISTS(SELECT 1 FROM public.il_result_target_generations) OR
     EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2') THEN
    RAISE EXCEPTION 'Nonempty result ledger, generations or evidence; export and separately plan recovery';
  END IF;
END $empty$;
DROP TRIGGER il_result_matches_changed_v2 ON public.matches;
DROP TRIGGER il_result_interseason_changed_v2 ON public.il_interseason_games;
DROP FUNCTION public.il_result_request_snapshot_v2(text,uuid,text,text) RESTRICT;
DROP FUNCTION public.il_result_request_reserve_v2(uuid,text,uuid,text,text,text,text,text,integer,integer,uuid,text,integer,text) RESTRICT;
DROP FUNCTION public.il_result_request_finalize_v2(uuid,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_result_request_inspect_v2(uuid,text,uuid,text,boolean) RESTRICT;
DROP FUNCTION public.il_result_source_changed_v2() RESTRICT;
DROP FUNCTION public.il_result_invalidate_v2(text) RESTRICT;
DROP FUNCTION public.il_result_target_v2(text) RESTRICT;
DROP FUNCTION public.il_result_owner_v2(text,uuid,text) RESTRICT;
DROP TABLE public.il_result_request_revisions RESTRICT;
DROP TABLE public.il_result_target_generations RESTRICT;
ROLLBACK;
