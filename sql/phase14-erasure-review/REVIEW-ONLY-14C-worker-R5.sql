-- REVIEW ONLY, append after R4. No live grants and no standalone execution.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: worker contract is not enabled'; END $review$;
ALTER TABLE public.il_account_erasure_jobs
 ADD COLUMN worker_token uuid UNIQUE,
 ADD CONSTRAINT il_erasure_completed_worker_check CHECK (state<>'completed' OR worker_token IS NULL);
-- A durable non-expiring claim, not a process-local lock or a timeout lease.
-- No automatic takeover. Lost destructive-call outcome needs independently
-- verified drain/reconciliation before a future guarded recovery can clear it.
CREATE FUNCTION public.il_account_erasure_worker_review_v1(
 p_job uuid,p_token uuid,p_action text,p_bucket text,p_path text,p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; result jsonb;
BEGIN
 IF p_job IS NULL OR p_token IS NULL OR p_action IS NULL OR p_action NOT IN
 ('claim','read','release','prepare','files_done','finish','file_state','auth_state') THEN RAISE EXCEPTION 'Invalid worker command'; END IF;
 IF p_action='file_state' THEN
   IF p_bucket IS NULL OR p_path IS NULL OR p_user IS NOT NULL THEN RAISE EXCEPTION 'Invalid file command'; END IF;
 ELSIF p_action='auth_state' THEN
   IF p_bucket IS NOT NULL OR p_path IS NOT NULL OR p_user IS NULL THEN RAISE EXCEPTION 'Invalid auth command'; END IF;
 ELSIF p_bucket IS NOT NULL OR p_path IS NOT NULL OR p_user IS NOT NULL THEN RAISE EXCEPTION 'Unexpected worker parameters'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job FOR UPDATE;
 IF p_action='claim' THEN
   IF j.state='completed' THEN RETURN to_jsonb(j)-'worker_token'; END IF;
   IF j.worker_token IS NOT NULL THEN RAISE EXCEPTION 'Worker already claimed'; END IF;
   UPDATE public.il_account_erasure_jobs SET worker_token=p_token WHERE id=p_job RETURNING * INTO j;
   RETURN to_jsonb(j)-'worker_token';
 END IF;
 IF j.worker_token IS DISTINCT FROM p_token OR j.state='completed' THEN RAISE EXCEPTION 'Worker claim mismatch'; END IF;
 CASE p_action
 WHEN 'read' THEN RETURN to_jsonb(j)-'worker_token';
 WHEN 'release' THEN
   UPDATE public.il_account_erasure_jobs SET worker_token=NULL WHERE id=p_job;
   RETURN jsonb_build_object('id',p_job,'released',true);
 WHEN 'prepare' THEN RETURN public.il_account_erasure_prepare_review_v1(p_job)-'worker_token';
 WHEN 'files_done' THEN RETURN public.il_account_erasure_files_done_review_v1(p_job)-'worker_token';
 WHEN 'finish' THEN
   -- Same transaction: rollback restores token if finish fails. Row lock stays held.
   UPDATE public.il_account_erasure_jobs SET worker_token=NULL WHERE id=p_job;
   result:=public.il_account_erasure_finish_review_v1(p_job);
   RETURN result-'worker_token';
 WHEN 'file_state' THEN
   IF j.state<>'cleaning' OR NOT j.db_clean OR NOT (j.files @> jsonb_build_array(jsonb_build_object('bucket',p_bucket,'path',p_path))) THEN RAISE EXCEPTION 'File not in current erasure plan'; END IF;
   RETURN jsonb_build_object('bucket',p_bucket,'path',p_path,'state',CASE WHEN EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id=p_bucket AND name=p_path) THEN 'present' ELSE 'absent' END);
 WHEN 'auth_state' THEN
   IF j.state<>'auth_pending' OR NOT j.db_clean OR j.files<>'[]'::jsonb OR j.auth_user_id IS DISTINCT FROM p_user THEN RAISE EXCEPTION 'Auth not in current erasure plan'; END IF;
   IF EXISTS(SELECT 1 FROM storage.objects WHERE owner_id=p_user::text OR owner=p_user) THEN RAISE EXCEPTION 'Auth still owns Storage objects'; END IF;
   RETURN jsonb_build_object('userId',p_user,'state',CASE WHEN EXISTS(SELECT 1 FROM auth.users WHERE id=p_user) THEN 'present' ELSE 'absent' END);
 ELSE RAISE EXCEPTION 'Unexpected worker command';
 END CASE;
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_worker_review_v1(uuid,uuid,text,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
ROLLBACK;
