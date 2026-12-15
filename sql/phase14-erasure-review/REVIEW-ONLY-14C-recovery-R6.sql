-- REVIEW ONLY: operator recovery, no live grant, no automatic takeover.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: recovery is not enabled'; END $review$;
-- Fingerprint the exact durable job (including private random claim token)
-- and observed metadata, without returning identifiers, filenames or token.
-- A matching fingerprint does NOT establish that an HTTP request has drained.
CREATE FUNCTION public.il_account_erasure_recovery_snapshot_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; observed jsonb; auth_present boolean;
BEGIN
 IF current_user <> 'postgres' OR p_job IS NULL THEN RAISE EXCEPTION 'Operator only'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job;
 IF j.state NOT IN ('cleaning','auth_pending','blocked') OR j.worker_token IS NULL THEN RAISE EXCEPTION 'No recoverable claim'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('file',f,'present',EXISTS(
   SELECT 1 FROM storage.objects o WHERE o.bucket_id=f->>'bucket' AND o.name=f->>'path'
 )) ORDER BY f->>'bucket',f->>'path'),'[]'::jsonb) INTO observed FROM jsonb_array_elements(j.files) f;
 SELECT EXISTS(SELECT 1 FROM auth.users WHERE id=j.auth_user_id) INTO auth_present;
 RETURN jsonb_build_object('id',j.id,'state',j.state,'file_count',jsonb_array_length(j.files),
 'present_count',(SELECT count(*) FROM jsonb_array_elements(observed) x WHERE x->>'present'='true'),
 'auth_present',auth_present,'fingerprint',encode(sha256(convert_to(jsonb_build_object(
   'job',to_jsonb(j),'metadata',observed,'auth_present',auth_present)::text,'UTF8')),'hex'));
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_recovery_snapshot_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- Only the database operator, AFTER independent evidence that every old
-- worker and external mutation has settled. No time-based inference.
-- An attestation is an operator assertion, not automatic proof of drain.
-- This does not delete any data or advance the job's state.
CREATE FUNCTION public.il_account_erasure_recover_claim_review_v1(p_job uuid,p_fingerprint text,p_attestation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; snap jsonb;
BEGIN
 IF current_user <> 'postgres' OR p_job IS NULL OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR
    p_attestation IS DISTINCT FROM 'VERIFIED WORKER AND EXTERNAL REQUESTS DRAINED' OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Recovery prerequisites not met'; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:account-erasure:v1',0)) THEN RAISE EXCEPTION 'Erasure fence busy'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job FOR UPDATE;
 snap:=public.il_account_erasure_recovery_snapshot_review_v1(p_job);
 IF snap->>'fingerprint' IS DISTINCT FROM p_fingerprint THEN RAISE EXCEPTION 'Recovery snapshot changed'; END IF;
 UPDATE public.il_account_erasure_jobs SET worker_token=NULL WHERE id=p_job AND worker_token=j.worker_token AND state=j.state;
 IF NOT FOUND THEN RAISE EXCEPTION 'Recovery claim changed'; END IF;
 RETURN jsonb_build_object('id',p_job,'released',true,'state',j.state);
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_recover_claim_review_v1(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- Read fence for future trusted callback / account adapters. Does not grant
-- ownership or resume authority. An unavailable response must deny access.
CREATE FUNCTION public.il_account_erasure_access_review_v1(p_user uuid,p_discord text,p_player text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF p_user IS NULL OR p_discord IS NULL OR p_discord !~ '^[0-9]{17,20}$' OR
    (p_player IS NOT NULL AND p_player !~ '^[a-z0-9-]{1,80}$') THEN RAISE EXCEPTION 'Invalid identity'; END IF;
 RETURN jsonb_build_object('blocked',EXISTS(SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed' AND
   (j.auth_user_id=p_user OR j.discord_id=p_discord OR (p_player IS NOT NULL AND j.player_id=p_player))));
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_access_review_v1(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
ROLLBACK;
