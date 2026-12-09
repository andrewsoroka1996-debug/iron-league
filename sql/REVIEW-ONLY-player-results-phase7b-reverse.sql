-- REVIEW ONLY. Reverse 7B before 7A; never erase results, ledger or evidence.
BEGIN;
DO $blocked$ BEGIN RAISE EXCEPTION 'PHASE 7B REVERSE REVIEW ONLY: freeze/drain and review dependencies'; END $blocked$;
LOCK TABLE public.il_result_request_revisions IN ACCESS EXCLUSIVE MODE;
DO $empty$ BEGIN
 IF EXISTS(SELECT 1 FROM public.il_result_request_revisions) OR EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='iron-result-evidence-v2') THEN RAISE EXCEPTION 'Nonempty results/evidence require separate recovery plan'; END IF;
END $empty$;
DROP FUNCTION public.il_result_request_decide_v2(uuid,text,text,uuid,text,text,integer,jsonb,jsonb) RESTRICT;
DROP FUNCTION public.il_result_request_read_v2(text,text,uuid,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_result_evidence_ready_v2(public.il_result_request_revisions) RESTRICT;
ROLLBACK;
