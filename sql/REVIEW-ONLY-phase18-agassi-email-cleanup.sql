-- REVIEW ONLY. Do not execute or remove the blocker. No runtime grants.
BEGIN;
DO $block$ BEGIN RAISE EXCEPTION 'Phase18 review only; activation requires separate reviewed SQL'; END; $block$;
SET LOCAL lock_timeout = '3s';
SET LOCAL TIME ZONE 'UTC';
DO $check$
BEGIN
 IF current_user <> 'postgres' OR to_regprocedure('public.il_account_erasure_guard_v1(uuid,text,text)') IS NULL OR to_regprocedure('public.il_phase18_agassi_email_cleanup_v1(uuid,uuid,text,uuid,boolean)') IS NOT NULL THEN RAISE EXCEPTION 'PHASE18_BASELINE'; END IF;
 IF NOT has_table_privilege('postgres','auth.users','UPDATE') OR NOT has_table_privilege('postgres','auth.identities','UPDATE') OR has_table_privilege('service_role','auth.users','UPDATE') OR has_table_privilege('service_role','auth.identities','UPDATE') OR has_table_privilege('authenticated','auth.users','UPDATE') OR has_table_privilege('authenticated','auth.identities','UPDATE') THEN RAISE EXCEPTION 'PHASE18_ACL'; END IF;
END; $check$;
CREATE FUNCTION public.il_phase18_agassi_email_cleanup_v1(p_user uuid,p_identity uuid,p_discord text,p_session uuid,p_apply boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET timezone = 'UTC'
SET lock_timeout = '3s'
AS $fn$
DECLARE
 u0 auth.users%ROWTYPE; u1 auth.users%ROWTYPE;
 i0 auth.identities%ROWTYPE; i1 auth.identities%ROWTYPE;
 l0 public.player_discord_links%ROWTYPE; l1 public.player_discord_links%ROWTYPE;
 m jsonb; d jsonb; affected integer; already_clean boolean;
 target_player constant text := 'il-6b1cf33bd477424c98d5927b863024b3';
BEGIN
 IF (md5(p_user::text)='6e458f994e6add6ede3f73f66ed5e984' AND md5(p_identity::text)='a6d81cce6ca836737cb84fb4764015b6' AND md5(p_discord)='0ae78c9bcf2e36ab5a7a2d5b653898a7' AND p_session IS NOT NULL AND p_apply IS NOT NULL) IS NOT TRUE THEN RAISE EXCEPTION 'PHASE18_TARGET'; END IF;
 -- Existing shared erasure fence, before target locks. Never run during erasure.
 PERFORM public.il_account_erasure_guard_v1(p_user,p_discord,target_player);
 SELECT * INTO STRICT u0 FROM auth.users WHERE id=p_user FOR UPDATE;
 SELECT * INTO STRICT i0 FROM auth.identities WHERE user_id=p_user FOR UPDATE;
 SELECT * INTO STRICT l0 FROM public.player_discord_links WHERE player_id=target_player FOR UPDATE;
 IF (i0.id=p_identity AND i0.provider='discord' AND i0.provider_id=p_discord AND l0.auth_user_id=p_user AND l0.discord_user_id=p_discord AND md5(jsonb_build_array(l0.auth_user_id,l0.discord_user_id,l0.player_id,l0.created_at)::text)='34f746fc311a1483cfb26a31d4c1834c') IS NOT TRUE THEN RAISE EXCEPTION 'PHASE18_BINDING'; END IF;
 IF EXISTS(SELECT 1 FROM public.il_prod_discord_allowlist_v1 WHERE discord_user_id=p_discord) THEN RAISE EXCEPTION 'PHASE18_ADMIN'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_session AND user_id=p_user) THEN RAISE EXCEPTION 'PHASE18_SESSION'; END IF;
 IF (u0.role='authenticated' AND NOT u0.is_anonymous AND NOT u0.is_sso_user AND nullif(u0.encrypted_password,'') IS NULL AND nullif(u0.phone,'') IS NULL AND u0.phone_confirmed_at IS NULL AND jsonb_typeof(u0.raw_user_meta_data)='object' AND jsonb_typeof(i0.identity_data)='object' AND (NOT (i0.identity_data ? 'sub') OR i0.identity_data->>'sub'=p_discord) AND (NOT (i0.identity_data ? 'provider_id') OR i0.identity_data->>'provider_id'=p_discord)) IS NOT TRUE THEN RAISE EXCEPTION 'PHASE18_SHAPE'; END IF;
 IF EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=p_user) OR EXISTS(SELECT 1 FROM auth.one_time_tokens WHERE user_id=p_user) THEN RAISE EXCEPTION 'PHASE18_DEPENDENCY'; END IF;
 IF nullif(u0.confirmation_token,'') IS NOT NULL OR nullif(u0.recovery_token,'') IS NOT NULL OR nullif(u0.email_change,'') IS NOT NULL OR nullif(u0.email_change_token_current,'') IS NOT NULL OR nullif(u0.email_change_token_new,'') IS NOT NULL OR nullif(u0.phone_change,'') IS NOT NULL OR nullif(u0.phone_change_token,'') IS NOT NULL OR nullif(u0.reauthentication_token,'') IS NOT NULL OR coalesce(u0.email_change_confirm_status,0)<>0 THEN RAISE EXCEPTION 'PHASE18_PENDING'; END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid IN ('auth.users'::regclass,'auth.identities'::regclass) AND NOT tgisinternal AND tgenabled<>'D') THEN RAISE EXCEPTION 'PHASE18_TRIGGER'; END IF;
 -- Inspect only before revoking a grant that actually contains email.
 IF NOT p_apply THEN RETURN jsonb_build_object('ok',true,'status','eligible'); END IF;
 m := (u0.raw_user_meta_data - 'email') || jsonb_build_object('email_verified',false);
 d := (i0.identity_data - 'email') || jsonb_build_object('email_verified',false);
 already_clean := u0.email IS NULL AND u0.email_confirmed_at IS NULL AND u0.confirmed_at IS NULL AND i0.email IS NULL AND u0.raw_user_meta_data=m AND i0.identity_data=d;
 IF NOT already_clean THEN
   UPDATE auth.identities SET identity_data=d WHERE id=p_identity AND user_id=p_user;
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>1 THEN RAISE EXCEPTION 'PHASE18_IDENTITY_COUNT'; END IF;
   UPDATE auth.users SET email=NULL,email_confirmed_at=NULL,raw_user_meta_data=m WHERE id=p_user;
   GET DIAGNOSTICS affected=ROW_COUNT;
   IF affected<>1 THEN RAISE EXCEPTION 'PHASE18_USER_COUNT'; END IF;
 END IF;
 SELECT * INTO STRICT u1 FROM auth.users WHERE id=p_user;
 SELECT * INTO STRICT i1 FROM auth.identities WHERE id=p_identity AND user_id=p_user;
 SELECT * INTO STRICT l1 FROM public.player_discord_links WHERE player_id=target_player;
 IF (u1.email IS NULL AND u1.email_confirmed_at IS NULL AND u1.confirmed_at IS NULL AND i1.email IS NULL AND u1.raw_user_meta_data=m AND i1.identity_data=d) IS NOT TRUE THEN RAISE EXCEPTION 'PHASE18_POST'; END IF;
 IF (to_jsonb(u1)-ARRAY['email','email_confirmed_at','confirmed_at','raw_user_meta_data']) IS DISTINCT FROM (to_jsonb(u0)-ARRAY['email','email_confirmed_at','confirmed_at','raw_user_meta_data']) OR (to_jsonb(i1)-ARRAY['email','identity_data']) IS DISTINCT FROM (to_jsonb(i0)-ARRAY['email','identity_data']) OR to_jsonb(l1) IS DISTINCT FROM to_jsonb(l0) THEN RAISE EXCEPTION 'PHASE18_DRIFT'; END IF;
 RETURN jsonb_build_object('ok',true,'status',CASE WHEN already_clean THEN 'clean' ELSE 'cleared' END);
END; $fn$;
REVOKE ALL ON FUNCTION public.il_phase18_agassi_email_cleanup_v1(uuid,uuid,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- No GRANT. No broad Auth table ACL changes. Separate activation only after review.
ROLLBACK;
