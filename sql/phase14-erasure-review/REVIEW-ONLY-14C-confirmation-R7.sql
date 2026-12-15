-- REVIEW ONLY. No service role grants until integrated testing.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: account erasure confirmation not ready'; END $review$;
-- The trusted server verifies signed, short-lived OAuth proof, both getUser/getClaims
-- results and the admin allowlist. This wrapper checks both actual Auth sessions
-- and consumes the server-generated job ID through a unique insert in begin.
-- No separate challenge row is retained. The completed job ID is the replay fence.
CREATE FUNCTION public.il_account_erasure_confirm_review_v1(p_job uuid,p_user uuid,p_discord text,p_previous_session uuid,p_fresh_session uuid,p_issued_ms bigint,p_verified_ms bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE now_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint; started jsonb;
BEGIN
 IF p_job IS NULL OR p_user IS NULL OR p_discord IS NULL OR p_discord !~ '^[0-9]{17,20}$' OR p_previous_session IS NULL OR p_fresh_session IS NULL OR p_previous_session=p_fresh_session OR p_issued_ms IS NULL OR p_verified_ms IS NULL OR p_issued_ms<now_ms-300000 OR p_issued_ms>p_verified_ms OR p_verified_ms>now_ms THEN RAISE EXCEPTION 'Invalid erasure confirmation'; END IF;
 -- Do not start a duplicate even after the earlier account has been fully deleted.
 IF EXISTS(SELECT 1 FROM public.il_account_erasure_jobs WHERE id=p_job) THEN RAISE EXCEPTION 'Erasure confirmation consumed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_previous_session AND user_id=p_user) OR NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_fresh_session AND user_id=p_user AND created_at>=to_timestamp(p_issued_ms/1000.0) AND created_at<=to_timestamp(p_verified_ms/1000.0)+interval '1 second') THEN RAISE EXCEPTION 'Auth session confirmation unavailable'; END IF;
 -- The unique PK and identity fences inside begin prevent a concurrent replay.
 -- begin+prepare are one transaction, so a failed start consumes nothing.
 started:=public.il_account_erasure_begin_review_v1(p_job,p_user,p_discord);
 IF started->>'id' IS DISTINCT FROM p_job::text OR started->>'state' IS DISTINCT FROM 'cleaning' OR started->>'db_clean' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Erasure start not confirmed'; END IF;
 RETURN jsonb_build_object('id',p_job,'accepted',true);
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_confirm_review_v1(uuid,uuid,text,uuid,uuid,bigint,bigint) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
ROLLBACK;
