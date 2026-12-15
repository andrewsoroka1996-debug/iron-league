-- REVIEW ONLY: combined inspection copy, NOT a migration.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: combined account erasure not ready'; END $review$;
-- SOURCE: REVIEW-ONLY-14C-foundation-R2.sql
-- PHASE 14C.2-5: working review foundation, NOT an installable migration.
-- Production code checkpoint: 243237587373f3886a32a765d856f25723b2bbe3
-- Unconditional stop. No COMMIT. Do not remove blocker; cleanup/API are not yet integrated.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
-- Existing function and constraint pins come from the provided Production audits.
DO $preflight$
DECLARE c record;
BEGIN
  IF to_regclass('public.il_account_erasure_jobs') IS NOT NULL THEN RAISE EXCEPTION 'Unexpected erasure schema'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_verified_request_discord_v53(uuid,text)') AND md5(prosrc)='952d41380c7a9a241979d1c695bfac08') OR
     NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.il_player_image_actor_v1(text,text,uuid,text)') AND md5(prosrc)='438af2865909e290ecdd0d26b26aca3c') THEN RAISE EXCEPTION 'Identity function drift'; END IF;
  FOR c IN SELECT * FROM (VALUES
    ('il_result_request_revisions','il_result_request_revisions_check3', '9e7eef70f35b5d7940ffed05094250f3'),
    ('il_result_request_revisions','il_result_request_revisions_check7', 'cab32ef9d1fc502664a3a6605eb8f82a'),
    ('il_result_request_revisions','il_result_request_revisions_check6', '139193d4e3af6bcc94197a2b6330b0e6'),
    ('il_public_result_bindings','il_public_result_bindings_check1', '09b8ab4bbc917725757f68a5148fb345'),
    ('il_player_image_cleanup_attempts','il_player_image_cleanup_attempts_check', '01a06b57403ae45277ac966c214d8670'),
    ('il_player_image_cleanup_attempts','il_player_image_cleanup_attempts_check5', '256d488e6f73eeb6230be0c5b639e7c7'),
    ('il_result_request_revisions','il_result_request_revisions_auth_user_id_fkey', '0fa54ca34f44454e7cf4e40b9a39e5e5'),
    ('il_result_request_revisions','il_result_request_revisions_decided_by_fkey', 'a88066763c9106e5f75e1d6ba66470fb'),
    ('il_result_request_revisions','il_result_request_revisions_previous_id_fkey', 'd5f4ade9203f3690b4847971c152c754'),
    ('il_public_result_bindings','il_public_result_bindings_actor_id_fkey', '7dc211564f4980a88f5258989961a88b'),
    ('il_public_result_bindings','il_public_result_bindings_request_id_fkey', '31279d1995eef349f8aa28a50cdae08b'),
    ('il_public_result_bindings','il_public_result_bindings_resolved_by_fkey', '2521e116622118823930a5b20691089a')
  ) AS v(table_name,constraint_name,definition_hash) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.'||c.table_name) AND conname=c.constraint_name AND convalidated AND md5(pg_get_constraintdef(oid))=c.definition_hash) THEN RAISE EXCEPTION 'Constraint drift: %.%', c.table_name,c.constraint_name; END IF;
  END LOOP;
END;
$preflight$;
-- Pin all 37 audited routines, including revoked historical entry points.
DO $routine_pins$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
    ('il_interseason_approve_result_v1','p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_actor_user_id uuid, p_actor_discord_id text','bddcef53c745e528f810fdbc6f107a72',false,true),
    ('il_interseason_publish_draw_v1','p_payload jsonb','19f3d881df8e919caa39822c0409fe28',false,true),
    ('il_interseason_replace_player_v1','p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text','82775c1d85982968be12b78f56537e1c',false,true),
    ('il_interseason_revert_result_v1','p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb, p_reason text, p_actor_user_id uuid, p_actor_discord_id text','51e547d386ac92a0124a8ea1e782f94e',false,true),
    ('il_interseason_snapshot_v1','p_slug text','db22f1fb7a2e12ae87d4e516840e48ad',false,true),
    ('il_player_image_actor_v1','p_player text, p_kind text, p_user uuid, p_discord text','438af2865909e290ecdd0d26b26aca3c',false,false),
    ('il_player_image_begin_audited_v2','p_id uuid, p_player text, p_slot text, p_action text, p_kind text, p_user uuid, p_discord text','40a5034676396471bd1d999abd7a3620',true,false),
    ('il_player_image_begin_v1','p_id uuid, p_player text, p_slot text, p_action text, p_kind text, p_user uuid, p_discord text','1c18fd4c3135863b3a318846cdaa6507',true,false),
    ('il_player_image_cleanup_ack_v1','p_bucket text, p_path text','3d852a0a0c810ad4705a3a6cebcd2718',true,false),
    ('il_player_image_cleanup_candidates_v1','','ba17e71deaf44db5eeec29d695909697',true,false),
    ('il_player_image_cleanup_claim_v3','p_attempt uuid, p_operation uuid, p_user uuid, p_discord text, p_attestation text','8a991be66f7bcad6508ad75332ae9e1b',true,true),
    ('il_player_image_cleanup_finish_v3','p_attempt uuid, p_outcome text, p_user uuid, p_discord text, p_attestation text','2f54d670e8b21690369d37b0d43d5a1a',true,true),
    ('il_player_image_cleanup_target_v3','p_operation uuid, p_user uuid, p_discord text','f132244a6b59078dbc4f942247a52ce6',false,false),
    ('il_player_image_intent_consume_v4','p_id uuid, p_kind text, p_user uuid, p_discord text','46f1abb7dc0565817b6e845f2d3c1fab',true,true),
    ('il_player_image_intent_inspect_v4','p_id uuid, p_kind text, p_user uuid, p_discord text, p_cancel boolean','72eb70e305901a17272d2976aa21501e',true,true),
    ('il_player_image_intent_issue_v4','p_id uuid, p_player text, p_slot text, p_action text, p_kind text, p_user uuid, p_discord text, p_expected text','40ca377499617f0c46e5433b3ad0f014',true,true),
    ('il_player_image_intent_linked_v4','p_id uuid','9f3019383ae55bc86c234ed34bca389b',false,false),
    ('il_player_image_intent_resolve_v4','p_id uuid, p_resolution text, p_kind text, p_user uuid, p_discord text','2e0817d904050e88d170165129ebcde5',true,true),
    ('il_player_image_intent_snapshot_v4','p_player text, p_slot text, p_kind text, p_user uuid, p_discord text','ab3a4269ff69f5964e74316cac83ccfa',true,true),
    ('il_player_image_resolve_audited_v2','p_id uuid, p_resolution text, p_kind text, p_user uuid, p_discord text','d4cc1ffa38b23cb486ccb7035f205086',true,false),
    ('il_player_image_resolve_v1','p_id uuid, p_resolution text, p_kind text, p_user uuid, p_discord text','e5a26a4e0a50807754000fbad46dae37',true,false),
    ('il_public_manual_abandon_v1','p_id uuid, p_user uuid, p_discord text, p_drain_confirmed boolean, p_absent_confirmed boolean','0b6ee002d732e9c76912901508169416',true,false),
    ('il_public_manual_finalize_v1','p_id uuid, p_user uuid, p_discord text','5f61df60558df31651a127bd0bc30b4a',true,true),
    ('il_public_manual_inspect_v1','p_id uuid, p_user uuid, p_discord text','4585216b97fd0d4dee0eea260bc66639',true,true),
    ('il_public_manual_list_v1','p_scope text, p_query text, p_after text, p_user uuid, p_discord text','f60e16a110e0f43178fa40942f194b49',true,true),
    ('il_public_manual_projection_v1','b il_public_result_bindings, t jsonb, p_created boolean','7acf93f4f4261f75717843dbc4fb8502',false,false),
    ('il_public_manual_reserve_v1','p_id uuid, p_user uuid, p_discord text, p_card jsonb, p_generation text, p_hash text, p_bytes integer','419d232fa898506c6022c9f4cfe32b97',true,true),
    ('il_public_manual_snapshot_v1','p_key text, p_user uuid, p_discord text','bb773cde9e4b23c8a50d5d9e14bf88dd',true,true),
    ('il_public_result_decide_v1','p_id uuid, p_action text, p_reason text, p_user uuid, p_discord text, p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb','ef7d3220c6a826d5fba2e9c3ee0768b5',true,true),
    ('il_result_request_decide_v2','p_id uuid, p_action text, p_reason text, p_user uuid, p_discord text, p_slug text, p_expected_revision integer, p_expected_snapshot jsonb, p_plan jsonb','297c01ed1c5e8d6454787c8d617811c2',true,false),
    ('il_result_request_finalize_v2','p_id uuid, p_player text, p_user uuid, p_discord text','4b684654e74b6c881099b99646ea8148',true,true),
    ('il_result_request_inspect_v2','p_id uuid, p_player text, p_user uuid, p_discord text, p_cancel boolean','b329c3e493b6fb418ead3880305f945b',true,true),
    ('il_result_request_read_v2','p_scope text, p_player text, p_user uuid, p_discord text, p_id uuid, p_filter text','a3f8dd5e6c1139b7d2c37656800eb6db',true,true),
    ('il_result_request_reserve_v2','p_id uuid, p_player text, p_user uuid, p_discord text, p_key text, p_generation text, p_a text, p_b text, p_ga integer, p_gb integer, p_previous uuid, p_hash text, p_bytes integer, p_reason text','0f785bf4058f8cc7d939413c4cb009d5',true,true),
    ('il_result_request_reserve_v3','p_id uuid, p_player text, p_user uuid, p_discord text, p_key text, p_generation text, p_a text, p_b text, p_ga integer, p_gb integer, p_previous uuid, p_hash text, p_bytes integer, p_reason text, p_comment text','19f2e36d1b298bd5e6c22dc33fe16def',true,true),
    ('il_result_request_snapshot_v2','p_player text, p_user uuid, p_discord text, p_key text','f24637856461cdd3ffe535a80b21e534',true,true),
    ('il_verified_request_discord_v53','p_user uuid, p_expected text','952d41380c7a9a241979d1c695bfac08',false,false)
 ) AS v(name,args,body_hash,definer,service_execute) LOOP
   IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname=r.name AND p.prokind='f'
       AND pg_get_function_identity_arguments(p.oid)=r.args AND md5(p.prosrc)=r.body_hash
       AND p.prosecdef=r.definer AND has_function_privilege('service_role',p.oid,'EXECUTE')=r.service_execute
       AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')) THEN
     RAISE EXCEPTION 'Routine drift: % (%)',r.name,r.args;
   END IF;
 END LOOP;
END;
$routine_pins$;

-- Compatibility only: no UPDATE or DELETE of existing records in this draft.
-- Paired identifiers may be absent only when an explicit historical marker permits it.
ALTER TABLE public.il_result_request_revisions
  ADD COLUMN author_removed boolean NOT NULL DEFAULT false,
  ADD COLUMN reviewer_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN auth_user_id DROP NOT NULL,
  ALTER COLUMN discord_id DROP NOT NULL,
  DROP CONSTRAINT il_result_request_revisions_check3,
  DROP CONSTRAINT il_result_request_revisions_check6,
  DROP CONSTRAINT il_result_request_revisions_check7,
  ADD CONSTRAINT il_erasure_result_evidence_check CHECK (
    (evidence_path IS NOT NULL AND evidence_path='v2/'||id::text||'.webp' AND evidence_sha256 IS NOT NULL AND evidence_sha256 ~ '^[0-9a-f]{64}$' AND evidence_bytes IS NOT NULL AND evidence_bytes BETWEEN 1 AND 3145728 AND no_evidence_reason IS NULL AND (NOT author_removed OR state='approved')) OR
    (evidence_path IS NULL AND evidence_sha256 IS NULL AND evidence_bytes IS NULL AND
       ((NOT author_removed AND no_evidence_reason IS NOT NULL AND length(btrim(no_evidence_reason)) BETWEEN 12 AND 1000) OR
        (author_removed AND no_evidence_reason IS NULL)))),
  ADD CONSTRAINT il_erasure_result_private_text_check CHECK (
    (NOT author_removed OR (match_comment IS NULL AND no_evidence_reason IS NULL AND decision_reason IS NULL)) AND
    (NOT reviewer_removed OR decision_reason IS NULL) AND
    (state<>'rejected' OR author_removed OR reviewer_removed OR (decision_reason IS NOT NULL AND length(btrim(decision_reason)) BETWEEN 8 AND 500))),
  ADD CONSTRAINT il_erasure_result_author_check CHECK (
    (NOT author_removed AND auth_user_id IS NOT NULL AND discord_id IS NOT NULL) OR
    (author_removed AND auth_user_id IS NULL AND discord_id IS NULL AND state NOT IN ('reserved','pending'))),
  ADD CONSTRAINT il_erasure_result_reviewer_check CHECK (
    (NOT reviewer_removed OR (decided_by IS NULL AND decided_discord_id IS NULL AND state NOT IN ('reserved','pending'))) AND
    (state NOT IN ('approved','rejected') OR decided_by IS NOT NULL OR reviewer_removed));
ALTER TABLE public.il_public_result_bindings
  ADD COLUMN actor_removed boolean NOT NULL DEFAULT false,
  ADD COLUMN resolver_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN actor_id DROP NOT NULL,
  ALTER COLUMN discord_id DROP NOT NULL,
  DROP CONSTRAINT il_public_result_bindings_check1,
  ADD CONSTRAINT il_erasure_binding_actor_check CHECK (
    (NOT actor_removed AND actor_id IS NOT NULL AND discord_id IS NOT NULL) OR
    (actor_removed AND actor_id IS NULL AND discord_id IS NULL AND state IN ('ready','abandoned'))),
  ADD CONSTRAINT il_erasure_binding_resolver_check CHECK (
    (abandoned_at IS NULL AND NOT resolver_removed AND resolved_by IS NULL AND resolved_discord_id IS NULL) OR
    (abandoned_at IS NOT NULL AND ((NOT resolver_removed AND resolved_by IS NOT NULL AND resolved_discord_id IS NOT NULL) OR
       (resolver_removed AND resolved_by IS NULL AND resolved_discord_id IS NULL))));
ALTER TABLE public.il_player_image_operations
  ADD COLUMN actor_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN actor_user_id DROP NOT NULL,
  ALTER COLUMN actor_discord_id DROP NOT NULL,
  ADD CONSTRAINT il_erasure_image_actor_check CHECK (
    (NOT actor_removed AND actor_user_id IS NOT NULL AND actor_discord_id IS NOT NULL) OR
    (actor_removed AND actor_user_id IS NULL AND actor_discord_id IS NULL AND state IN ('committed','aborted')));
ALTER TABLE public.il_player_image_intents
  ADD COLUMN actor_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN actor_user_id DROP NOT NULL,
  ALTER COLUMN actor_discord_id DROP NOT NULL,
  ADD CONSTRAINT il_erasure_intent_actor_check CHECK (
    (NOT actor_removed AND actor_user_id IS NOT NULL AND actor_discord_id IS NOT NULL) OR
    (actor_removed AND actor_user_id IS NULL AND actor_discord_id IS NULL AND (generation IS NOT NULL OR closed_at IS NOT NULL)));
-- Consumed intent must additionally be bound to a terminal operation at erasure time.
ALTER TABLE public.il_player_image_resolutions
  ADD COLUMN resolver_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN resolver_user_id DROP NOT NULL,
  ALTER COLUMN resolver_discord_id DROP NOT NULL,
  ADD CONSTRAINT il_erasure_image_resolver_check CHECK (
    (NOT resolver_removed AND resolver_user_id IS NOT NULL AND resolver_discord_id IS NOT NULL) OR
    (resolver_removed AND resolver_user_id IS NULL AND resolver_discord_id IS NULL));
ALTER TABLE public.il_player_image_cleanup_attempts
  ADD COLUMN starter_removed boolean NOT NULL DEFAULT false,
  ADD COLUMN resolver_removed boolean NOT NULL DEFAULT false,
  ALTER COLUMN started_user_id DROP NOT NULL,
  ALTER COLUMN started_discord_id DROP NOT NULL,
  DROP CONSTRAINT il_player_image_cleanup_attempts_check,
  DROP CONSTRAINT il_player_image_cleanup_attempts_check5,
  ADD CONSTRAINT il_erasure_cleanup_starter_check CHECK (
    (NOT starter_removed AND started_user_id IS NOT NULL AND started_discord_id IS NOT NULL) OR
    (starter_removed AND started_user_id IS NULL AND started_discord_id IS NULL AND state IN ('acknowledged','present_after_drain'))),
  ADD CONSTRAINT il_erasure_cleanup_resolver_check CHECK (
    (state IN ('started','uncertain') AND outcome IS NULL AND resolved_at IS NULL AND resolved_user_id IS NULL AND resolved_discord_id IS NULL AND finish_attestation IS NULL AND NOT resolver_removed) OR
    (state IN ('acknowledged','present_after_drain') AND outcome IS NOT NULL AND resolved_at IS NOT NULL AND finish_attestation IS NOT NULL AND
      ((NOT resolver_removed AND resolved_user_id IS NOT NULL AND resolved_discord_id IS NOT NULL) OR
       (resolver_removed AND resolved_user_id IS NULL AND resolved_discord_id IS NULL)))),
  ADD CONSTRAINT il_erasure_cleanup_same_actor_check CHECK (
    outcome IS DISTINCT FROM 'api_removed' OR (uncertain_at IS NULL AND starter_removed=resolver_removed AND
       resolved_user_id IS NOT DISTINCT FROM started_user_id AND resolved_discord_id IS NOT DISTINCT FROM started_discord_id));
-- Preserve all four RESTRICT Auth foreign keys. They deliberately block Auth deletion
-- until erasure of the associated identity pairs has been verified.
-- A single private job retains identifiers only during processing/recovery.
CREATE TABLE public.il_account_erasure_jobs (
  id uuid PRIMARY KEY,
  auth_user_id uuid UNIQUE,
  discord_id text UNIQUE CHECK (discord_id ~ '^[0-9]{17,20}$'),
  player_id text UNIQUE CHECK (player_id ~ '^[a-z0-9-]{1,80}$'),
  state text NOT NULL CHECK (state IN ('blocked','cleaning','auth_pending','completed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  CHECK ((state='completed' AND completed_at IS NOT NULL AND auth_user_id IS NULL AND discord_id IS NULL AND player_id IS NULL) OR
    (state<>'completed' AND completed_at IS NULL AND auth_user_id IS NOT NULL AND discord_id IS NOT NULL))
);
ALTER TABLE public.il_account_erasure_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_account_erasure_jobs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_account_erasure_jobs FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- No direct access or executable entry point for browser or service_role in this draft.
-- Short transaction-level shared fence: unrelated normal writes do not block each other.
-- The future erasure begin/DB cleanup routines must acquire the matching exclusive lock
-- before their fresh inventory reads. No lock is kept across Storage/Auth HTTP calls.
CREATE FUNCTION public.il_account_erasure_guard_v1(p_user uuid,p_discord text,p_player text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $guard$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Erasure fence requires READ COMMITTED'; END IF;
  -- Nonblocking guard: callers may already hold row locks. Never wait for the exclusive erasure fence.
  IF NOT pg_try_advisory_xact_lock_shared(hashtextextended('iron-league:account-erasure:v1',0)) THEN
    RAISE EXCEPTION USING ERRCODE='PIL02', MESSAGE='Account erasure fence busy';
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_account_erasure_jobs j WHERE j.state<>'completed' AND
    (j.auth_user_id=p_user OR j.discord_id=p_discord OR (p_player IS NOT NULL AND j.player_id=p_player))) THEN
    RAISE EXCEPTION USING ERRCODE='PIL02', MESSAGE='Account erasure in progress';
  END IF;
END;
$guard$;
REVOKE ALL ON FUNCTION public.il_account_erasure_guard_v1(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- The following two bodies are based on exact Production definitions. Integration
-- still requires a verified mutation call graph and server/RLS read fences.
CREATE OR REPLACE FUNCTION public.il_verified_request_discord_v53(p_user uuid, p_expected text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  v_id text;
  v_metadata jsonb;
BEGIN
  PERFORM public.il_account_erasure_guard_v1(p_user,p_expected,NULL);
  IF p_expected IS NULL OR p_expected !~ '^[0-9]{17,20}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Invalid Discord identity';
  END IF;
  SELECT i.provider_id, i.identity_data INTO STRICT v_id, v_metadata
    FROM auth.identities i WHERE i.user_id = p_user AND i.provider = 'discord'
    FOR SHARE;
  IF v_id IS DISTINCT FROM p_expected OR
     (v_metadata IS NOT NULL AND jsonb_typeof(v_metadata) NOT IN ('object','null')) OR
     (v_metadata ? 'provider_id' AND v_metadata->'provider_id' IS DISTINCT FROM to_jsonb(v_id)) OR
     (v_metadata ? 'sub' AND v_metadata->'sub' IS DISTINCT FROM to_jsonb(v_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Discord identity changed';
  END IF;
  RETURN v_id;
EXCEPTION WHEN no_data_found OR too_many_rows THEN
  RAISE EXCEPTION USING ERRCODE = 'PIL02', MESSAGE = 'Discord identity unavailable';
END;
$function$;

CREATE OR REPLACE FUNCTION public.il_player_image_actor_v1(p_player text, p_kind text, p_user uuid, p_discord text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.il_account_erasure_guard_v1(p_user,p_discord,p_player);
  IF p_player IS NULL OR p_player !~ '^[a-z0-9-]{1,80}$' OR p_kind IS NULL OR p_kind NOT IN ('player','admin') OR p_user IS NULL OR
    ((EXISTS (SELECT 1 FROM public.il_legacy_players WHERE id=p_player)) =
     (EXISTS (SELECT 1 FROM public.player_profiles WHERE id=p_player))) THEN
    RAISE EXCEPTION 'Invalid actor or ambiguous player';
  END IF;
  PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
  IF p_kind='player' THEN
    PERFORM 1 FROM public.player_discord_links WHERE auth_user_id=p_user AND player_id=p_player AND discord_user_id=p_discord FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Profile ownership changed'; END IF;
  END IF;
END;
$function$;

-- Do NOT grant an erasure start RPC until the complete operation, recovery, API,
-- and admin exclusion are integrated and verified. No Storage DML, no Auth DML.

-- SOURCE: REVIEW-ONLY-14C-inventory-R3.sql
-- REVIEW ONLY: append inside the R2 migration transaction AFTER its schema changes.
-- This file alone is deliberately not executable. No production access granted.
-- The durable job may retain exact immutable paths only until Storage is verified.
ALTER TABLE public.il_account_erasure_jobs
  ADD COLUMN files jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN db_clean boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT il_erasure_job_files_check CHECK (
    jsonb_typeof(files)='array' AND jsonb_array_length(files)<=256 AND
    ((state='blocked' AND NOT db_clean AND files='[]'::jsonb) OR
     (state='cleaning' AND db_clean) OR
     (state IN ('auth_pending','completed') AND db_clean AND files='[]'::jsonb)));
-- Internal inventory only. Caller MUST hold the exclusive global erasure fence
-- throughout inventory + DB cleanup, after all active writer call paths have been
-- guarded. The future prepare routine must recheck this inventory transactionally.
-- No authority to delete is returned to the browser or exposed as an RPC.
CREATE FUNCTION public.il_account_erasure_inventory_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; result jsonb;
BEGIN
  SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job AND state='blocked' FOR UPDATE;
  -- A mismatched identity pair is not safe to silently rewrite.
  IF EXISTS (SELECT 1 FROM public.il_result_request_revisions r WHERE (r.auth_user_id=j.auth_user_id OR r.discord_id=j.discord_id) AND (r.auth_user_id,r.discord_id) IS DISTINCT FROM (j.auth_user_id,j.discord_id)) OR
     EXISTS (SELECT 1 FROM public.il_result_request_revisions r WHERE (r.decided_by=j.auth_user_id OR r.decided_discord_id=j.discord_id) AND (r.decided_by,r.decided_discord_id) IS DISTINCT FROM (j.auth_user_id,j.discord_id)) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations o WHERE (o.actor_user_id=j.auth_user_id OR o.actor_discord_id=j.discord_id) AND (o.actor_user_id,o.actor_discord_id) IS DISTINCT FROM (j.auth_user_id,j.discord_id)) OR
     EXISTS (SELECT 1 FROM public.il_player_image_intents i WHERE (i.actor_user_id=j.auth_user_id OR i.actor_discord_id=j.discord_id) AND (i.actor_user_id,i.actor_discord_id) IS DISTINCT FROM (j.auth_user_id,j.discord_id)) THEN
    RAISE EXCEPTION 'Erasure identity pair drift';
  END IF;
  -- Never infer that an external writer is drained from elapsed time.
  IF EXISTS (SELECT 1 FROM public.il_result_request_revisions r WHERE r.auth_user_id=j.auth_user_id AND r.state='reserved') OR
     EXISTS (SELECT 1 FROM public.il_public_result_bindings b WHERE b.actor_id=j.auth_user_id AND b.state='reserved') OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations o WHERE (o.actor_user_id=j.auth_user_id OR o.player_id=j.player_id) AND o.state='pending') OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup_attempts a JOIN public.il_player_image_operations o ON o.id=a.operation_id WHERE (a.started_user_id=j.auth_user_id OR o.player_id=j.player_id OR o.actor_user_id=j.auth_user_id) AND a.state IN ('started','uncertain')) THEN
    RAISE EXCEPTION 'Existing operation must be settled before erasure';
  END IF;
  -- Exact known references, not arbitrary prefixes supplied by a caller.
  WITH profile_refs AS (
    SELECT i.image_path AS path FROM public.il_player_profile_images i WHERE i.player_id=j.player_id
    UNION
    SELECT o.new_path FROM public.il_player_image_operations o WHERE o.player_id=j.player_id AND o.slot IN ('game_profile','main_squad') AND o.new_path IS NOT NULL
    UNION
    SELECT o.old_path FROM public.il_player_image_operations o WHERE o.player_id=j.player_id AND o.slot IN ('game_profile','main_squad') AND o.old_path IS NOT NULL
    UNION
    SELECT c.image_path FROM public.il_player_image_cleanup c JOIN public.il_player_image_operations o ON o.id=c.operation_id WHERE o.player_id=j.player_id AND c.bucket='player-profile-images'
  ), proof_refs AS (
    SELECT r.evidence_path AS path FROM public.il_result_request_revisions r
    WHERE r.auth_user_id=j.auth_user_id AND r.evidence_path IS NOT NULL
      AND r.state<>'approved' AND NOT EXISTS (SELECT 1 FROM public.il_public_result_bindings b WHERE b.request_id=r.id OR b.evidence_path=r.evidence_path)
  ), paths AS (
    SELECT 'player-profile-images'::text AS bucket,path FROM profile_refs
    UNION ALL SELECT 'iron-result-evidence-v2',path FROM proof_refs
  ), invalid AS (
    SELECT path FROM paths WHERE
       (bucket='player-profile-images' AND (path !~ ('^'||j.player_id||'/(game_profile|main_squad)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')))
       OR (bucket='iron-result-evidence-v2' AND path !~ '^v2/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
  ) SELECT jsonb_build_object(
      'files',coalesce((SELECT jsonb_agg(jsonb_build_object('bucket',bucket,'path',path) ORDER BY bucket,path) FROM paths),'[]'::jsonb),
      'invalid_count',(SELECT count(*) FROM invalid),
      'unknown_profile_objects',(SELECT count(*) FROM storage.objects o WHERE o.bucket_id='player-profile-images' AND split_part(o.name,'/',1)=j.player_id AND NOT EXISTS(SELECT 1 FROM profile_refs x WHERE x.path=o.name)),
      'foreign_profile_refs',(SELECT count(*) FROM public.il_player_profile_images i WHERE i.player_id IS DISTINCT FROM j.player_id AND EXISTS (SELECT 1 FROM profile_refs x WHERE x.path=i.image_path)),
      'approved_evidence_review_count',(SELECT count(*) FROM public.il_result_request_revisions r WHERE r.auth_user_id=j.auth_user_id AND r.state='approved' AND r.evidence_path IS NOT NULL),
      'pending_result_count',(SELECT count(*) FROM public.il_result_request_revisions r WHERE r.auth_user_id=j.auth_user_id AND r.state='pending')
  ) INTO result;
  IF (result->>'invalid_count')::integer<>0 OR (result->>'unknown_profile_objects')::integer<>0 OR (result->>'foreign_profile_refs')::integer<>0 OR jsonb_array_length(result->'files')>256 THEN RAISE EXCEPTION 'Unsafe erasure inventory'; END IF;
  -- Approved proofs excluded from the deletion plan until current vs stale binding
  -- classification is implemented. This is NOT a complete cleanup inventory.
  RETURN result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_inventory_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

-- SOURCE: REVIEW-ONLY-14C-cleanup-R4.sql
-- REVIEW ONLY. Append AFTER R2 and R3 definitions in the future combined migration.
-- Unconditional blocker; no grants; never execute this standalone.
-- Proof reader hash was observed in Production. The remaining expected hashes
-- come from the exact checked source; any discrepancy must stop the migration.
DO $pin$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
   ('public.il_public_result_read_v1(text)','1482ba628232084a1af40b1f2e82e7a2'),
   ('public.il_public_result_target_v1(text)','6b2a3b66062ca714812ddafbe39e0bf1'),
   ('public.il_public_result_metadata_ready_v1(text,integer)','d74564fe7ef359ad54da509bacff6c53'),
   ('public.il_public_result_bump_v1(text)','eb3fc6b61f2acba2a902f037a358e7fa'),
   ('public.il_public_result_source_changed_v1()','99b0dbed1fc8d1204255f368d3306572'),
   ('public.il_public_result_event_changed_v1()','732bb33a65ad07a9e51e695831486555')
 ) v(signature,body_hash) LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(r.signature) AND md5(prosrc)=r.body_hash) THEN RAISE EXCEPTION 'Public proof dependency drift: %',r.signature; END IF;
 END LOOP;
 FOR r IN SELECT * FROM (VALUES
   ('public.matches','il_public_result_matches_changed_v1','public.il_public_result_source_changed_v1()',29),
   ('public.il_interseason_games','il_public_result_games_changed_v1','public.il_public_result_source_changed_v1()',29),
   ('public.il_interseason_tournaments','il_public_result_event_changed_v1','public.il_public_result_event_changed_v1()',17)
 ) v(table_name,trigger_name,signature,trigger_type) LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass(r.table_name) AND t.tgname=r.trigger_name AND t.tgfoid=to_regprocedure(r.signature) AND t.tgtype=r.trigger_type AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal AND t.tgqual IS NULL AND t.tgnargs=0 AND t.tgattr::text=CASE WHEN r.trigger_type=17 THEN (SELECT string_agg(a.attnum::text,' ' ORDER BY CASE a.attname WHEN 'kind' THEN 1 ELSE 2 END) FROM pg_attribute a WHERE a.attrelid=t.tgrelid AND a.attname IN ('kind','status') AND NOT a.attisdropped) ELSE '' END) THEN RAISE EXCEPTION 'Public proof trigger drift: %',r.trigger_name; END IF;
 END LOOP;
END $pin$;
-- Classification uses irreversible generation change, not score similarity or the
-- absence of a public URL. An inconsistent approved proof stops the operation.
CREATE FUNCTION public.il_account_erasure_proof_plan_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; r public.il_result_request_revisions%ROWTYPE;
 b public.il_public_result_bindings%ROWTYPE; generation_now bigint; proof jsonb;
 files jsonb:='[]'; stale jsonb:='[]'; retained jsonb:='[]';
BEGIN
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job AND state='blocked' FOR UPDATE;
 FOR r IN SELECT * FROM public.il_result_request_revisions WHERE auth_user_id=j.auth_user_id ORDER BY id FOR UPDATE LOOP
   IF r.discord_id IS DISTINCT FROM j.discord_id THEN RAISE EXCEPTION 'Author identity drift'; END IF;
   IF r.state='reserved' OR (r.evidence_path IS NOT NULL AND r.submitted_at IS NULL) THEN RAISE EXCEPTION 'Unsettled result upload'; END IF;
   IF r.evidence_path IS NULL THEN
     IF EXISTS(SELECT 1 FROM public.il_public_result_bindings WHERE request_id=r.id) THEN RAISE EXCEPTION 'Proof binding without evidence'; END IF;
     CONTINUE;
   END IF;
   IF r.evidence_path IS DISTINCT FROM 'v2/'||r.id::text||'.webp' THEN RAISE EXCEPTION 'Unexpected proof path'; END IF;
   SELECT * INTO b FROM public.il_public_result_bindings WHERE request_id=r.id OR evidence_path=r.evidence_path FOR UPDATE;
   IF NOT FOUND THEN
     IF r.state='approved' THEN RAISE EXCEPTION 'Approved proof without binding'; END IF;
   ELSE
     IF r.state<>'approved' OR (b.source,b.state,b.request_id,b.id,b.target_key,b.participant_type,b.participant_a,b.participant_b,b.goals_a,b.goals_b,b.evidence_path,b.evidence_sha256,b.evidence_bytes)
       IS DISTINCT FROM ('submission','ready',r.id,r.id,r.target_key,'player',r.player_a,r.player_b,r.goals_a,r.goals_b,r.evidence_path,r.evidence_sha256,r.evidence_bytes) THEN
       RAISE EXCEPTION 'Inconsistent approved proof binding';
     END IF;
     SELECT g.generation INTO generation_now FROM public.il_public_result_generations g WHERE g.target_key=r.target_key;
     generation_now:=coalesce(generation_now,0);
     IF generation_now<b.generation THEN RAISE EXCEPTION 'Proof generation drift'; END IF;
     IF generation_now=b.generation THEN
       proof:=public.il_public_result_read_v1(r.target_key);
       IF proof IS NULL OR proof->'binding'->>'id' IS DISTINCT FROM b.id::text OR proof->'binding'->>'path' IS DISTINCT FROM r.evidence_path OR proof->>'generation' IS DISTINCT FROM b.generation::text THEN RAISE EXCEPTION 'Current proof requires review'; END IF;
       retained:=retained||jsonb_build_array(r.id); CONTINUE;
     END IF;
     -- Only a strictly superseded generation permits removal of an approved proof.
     stale:=stale||jsonb_build_array(b.id);
   END IF;
   files:=files||jsonb_build_array(jsonb_build_object('bucket','iron-result-evidence-v2','path',r.evidence_path));
 END LOOP;
 RETURN jsonb_build_object('files',files,'stale_bindings',stale,'retained_requests',retained);
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_proof_plan_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

-- Atomic DB scrub. NOT an exposed RPC. A complete begin/recovery protocol,
-- verified server/admin exclusion and read fences are still prerequisites.
CREATE FUNCTION public.il_account_erasure_prepare_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE; inv jsonb; proofs jsonb; plan jsonb;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:account-erasure:v1',0)) THEN RAISE EXCEPTION 'Erasure fence busy'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job FOR UPDATE;
 IF j.state='cleaning' THEN RETURN to_jsonb(j); END IF;
 IF j.state<>'blocked' THEN RAISE EXCEPTION 'Unexpected erasure state'; END IF;
 -- Every stored identity pair must agree. A partial match cannot be erased silently.
 IF EXISTS(SELECT 1 FROM (
   SELECT auth_user_id u,discord_id d FROM public.il_result_request_revisions UNION ALL
   SELECT decided_by,decided_discord_id FROM public.il_result_request_revisions UNION ALL
   SELECT actor_id,discord_id FROM public.il_public_result_bindings UNION ALL
   SELECT resolved_by,resolved_discord_id FROM public.il_public_result_bindings UNION ALL
   SELECT actor_user_id,actor_discord_id FROM public.il_player_image_operations UNION ALL
   SELECT actor_user_id,actor_discord_id FROM public.il_player_image_intents UNION ALL
   SELECT resolver_user_id,resolver_discord_id FROM public.il_player_image_resolutions UNION ALL
   SELECT started_user_id,started_discord_id FROM public.il_player_image_cleanup_attempts UNION ALL
   SELECT resolved_user_id,resolved_discord_id FROM public.il_player_image_cleanup_attempts UNION ALL
   SELECT auth_user_id,discord_user_id FROM public.player_discord_links UNION ALL
   SELECT auth_user_id,discord_user_id FROM public.player_discord_link_requests UNION ALL
   SELECT auth_user_id,discord_user_id FROM public.player_profile_creation_requests
 ) x WHERE (x.u=j.auth_user_id OR x.d=j.discord_id) AND (x.u,x.d) IS DISTINCT FROM (j.auth_user_id,j.discord_id)) THEN RAISE EXCEPTION 'Erasure identity pair mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM public.player_discord_links l WHERE (l.auth_user_id=j.auth_user_id OR l.player_id=j.player_id) AND (l.auth_user_id,l.player_id,l.discord_user_id) IS DISTINCT FROM (j.auth_user_id,j.player_id,j.discord_id)) OR
    (j.player_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.player_discord_links l WHERE (l.auth_user_id,l.player_id,l.discord_user_id)=(j.auth_user_id,j.player_id,j.discord_id))) THEN RAISE EXCEPTION 'Ownership changed'; END IF;
 -- Conservative: signup allowlist entries require separate review; not a substitute
 -- for server-side exclusion of every current administrator.
 IF EXISTS(SELECT 1 FROM public.il_prod_discord_allowlist_v1 WHERE discord_user_id=j.discord_id) THEN RAISE EXCEPTION 'Protected account'; END IF;
 IF EXISTS(SELECT 1 FROM public.il_interseason_audit_events e WHERE (e.actor_user_id=j.auth_user_id OR e.details->>'actor_discord_id'=j.discord_id) AND (e.actor_user_id,e.details->>'actor_discord_id') IS DISTINCT FROM (j.auth_user_id,j.discord_id)) THEN RAISE EXCEPTION 'Interseason audit identity drift'; END IF;
 IF EXISTS(SELECT 1 FROM public.il_result_request_revisions WHERE decided_by=j.auth_user_id AND state IN ('pending','reserved')) OR
    EXISTS(SELECT 1 FROM public.il_public_result_bindings WHERE resolved_by=j.auth_user_id AND state='reserved') OR
    EXISTS(SELECT 1 FROM public.il_player_image_cleanup_attempts WHERE (started_user_id=j.auth_user_id OR resolved_user_id=j.auth_user_id) AND state IN ('started','uncertain')) THEN RAISE EXCEPTION 'Active review operation'; END IF;
 -- Aborted upload with no proven cleanup can have a delayed writer. Do not fake attestation.
 IF EXISTS(SELECT 1 FROM public.il_player_image_operations o WHERE (o.actor_user_id=j.auth_user_id OR o.player_id=j.player_id) AND o.state='aborted' AND o.new_path IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.il_player_image_cleanup c WHERE c.operation_id=o.id AND c.image_path=o.new_path AND c.cleaned_at IS NOT NULL)) THEN RAISE EXCEPTION 'Aborted image upload requires review'; END IF;
 IF EXISTS(SELECT 1 FROM public.il_player_image_intents i LEFT JOIN public.il_player_image_operations o ON o.id=i.operation_id WHERE i.actor_user_id=j.auth_user_id AND i.generation IS NOT NULL AND (o.id IS NULL OR o.state='pending' OR (o.actor_user_id,o.actor_discord_id,o.player_id,o.slot,o.action,o.actor_kind) IS DISTINCT FROM (i.actor_user_id,i.actor_discord_id,i.player_id,i.slot,i.action,i.actor_kind))) THEN RAISE EXCEPTION 'Consumed image intent mismatch'; END IF;
 inv:=public.il_account_erasure_inventory_review_v1(p_job);
 proofs:=public.il_account_erasure_proof_plan_review_v1(p_job);
 SELECT coalesce(jsonb_agg(f ORDER BY f->>'bucket',f->>'path'),'[]'::jsonb) INTO plan FROM (
  SELECT f FROM jsonb_array_elements(inv->'files') f WHERE f->>'bucket'='player-profile-images'
  UNION SELECT f FROM jsonb_array_elements(proofs->'files') f
 ) x;
 IF jsonb_array_length(plan)>256 THEN RAISE EXCEPTION 'Erasure plan exceeds limit'; END IF;
 -- Remove only obsolete proof bindings identified above. Never bump a generation.
 DELETE FROM public.il_public_result_bindings b WHERE b.id IN (SELECT value::uuid FROM jsonb_array_elements_text(proofs->'stale_bindings'));
 UPDATE public.il_result_request_revisions r SET
   state=CASE WHEN state='pending' THEN 'cancelled' ELSE state END,
   resolved_at=CASE WHEN state='pending' THEN clock_timestamp() ELSE resolved_at END,
   author_removed=true,auth_user_id=NULL,discord_id=NULL,match_comment=NULL,no_evidence_reason=NULL,decision_reason=NULL,
   evidence_path=CASE WHEN proofs->'retained_requests' @> jsonb_build_array(r.id) THEN evidence_path ELSE NULL END,
   evidence_sha256=CASE WHEN proofs->'retained_requests' @> jsonb_build_array(r.id) THEN evidence_sha256 ELSE NULL END,
   evidence_bytes=CASE WHEN proofs->'retained_requests' @> jsonb_build_array(r.id) THEN evidence_bytes ELSE NULL END
 WHERE r.auth_user_id=j.auth_user_id;
 UPDATE public.il_result_request_revisions SET reviewer_removed=true,decided_by=NULL,decided_discord_id=NULL,decision_reason=NULL WHERE decided_by=j.auth_user_id;
 UPDATE public.il_public_result_bindings SET actor_removed=true,actor_id=NULL,discord_id=NULL WHERE actor_id=j.auth_user_id;
 UPDATE public.il_public_result_bindings SET resolver_removed=true,resolved_by=NULL,resolved_discord_id=NULL WHERE resolved_by=j.auth_user_id;
 -- Preserve image generations and immutable operation paths. Close unused tickets.
 UPDATE public.il_player_image_intents SET closed_at=clock_timestamp(),closed_reason='cancelled' WHERE (actor_user_id=j.auth_user_id OR player_id=j.player_id) AND generation IS NULL AND closed_at IS NULL;
 UPDATE public.il_player_image_intents SET actor_removed=true,actor_user_id=NULL,actor_discord_id=NULL WHERE actor_user_id=j.auth_user_id;
 UPDATE public.il_player_image_operations SET actor_removed=true,actor_user_id=NULL,actor_discord_id=NULL WHERE actor_user_id=j.auth_user_id;
 UPDATE public.il_player_image_resolutions SET resolver_removed=true,resolver_user_id=NULL,resolver_discord_id=NULL WHERE resolver_user_id=j.auth_user_id;
 -- The API-removed check requires starter and resolver change in one statement.
 UPDATE public.il_player_image_cleanup_attempts SET
   starter_removed=starter_removed OR coalesce(started_user_id=j.auth_user_id,false),
   started_user_id=CASE WHEN started_user_id=j.auth_user_id THEN NULL ELSE started_user_id END,
   started_discord_id=CASE WHEN started_user_id=j.auth_user_id THEN NULL ELSE started_discord_id END,
   resolver_removed=resolver_removed OR coalesce(resolved_user_id=j.auth_user_id,false),
   resolved_user_id=CASE WHEN resolved_user_id=j.auth_user_id THEN NULL ELSE resolved_user_id END,
   resolved_discord_id=CASE WHEN resolved_user_id=j.auth_user_id THEN NULL ELSE resolved_discord_id END
 WHERE started_user_id=j.auth_user_id OR resolved_user_id=j.auth_user_id;
 UPDATE public.il_interseason_audit_events SET actor_user_id=NULL,details=details-'actor_discord_id' WHERE actor_user_id=j.auth_user_id;
 DELETE FROM public.il_player_profile_images WHERE player_id=j.player_id;
 DELETE FROM public.player_discord_link_requests WHERE auth_user_id=j.auth_user_id;
 DELETE FROM public.player_profile_creation_requests WHERE auth_user_id=j.auth_user_id;
 IF EXISTS(SELECT 1 FROM public.il_pending_player_request_slots WHERE auth_user_id=j.auth_user_id) THEN RAISE EXCEPTION 'Applicant slot not cleared'; END IF;
 DELETE FROM public.player_discord_links WHERE auth_user_id=j.auth_user_id;
 -- All four restrictive Auth FKs remain; scrub must leave no references to this UUID.
 IF EXISTS(SELECT 1 FROM public.il_result_request_revisions WHERE auth_user_id=j.auth_user_id OR decided_by=j.auth_user_id) OR EXISTS(SELECT 1 FROM public.il_public_result_bindings WHERE actor_id=j.auth_user_id OR resolved_by=j.auth_user_id) THEN RAISE EXCEPTION 'Residual Auth references'; END IF;
 UPDATE public.il_account_erasure_jobs SET files=plan,db_clean=true,state='cleaning' WHERE id=p_job RETURNING * INTO j;
 RETURN to_jsonb(j);
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_prepare_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;
-- Internal start: identity and player target are derived from verified Auth + link.
-- A future server endpoint must enforce fresh Discord confirmation and admin exclusion.
-- Begin + prepare are atomic: an unsettled upload leaves no stranded blocked job.
CREATE FUNCTION public.il_account_erasure_begin_review_v1(p_job uuid,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE player text;
BEGIN
 IF p_job IS NULL OR p_user IS NULL OR p_discord IS NULL OR current_setting('transaction_isolation')<>'read committed' OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:account-erasure:v1',0)) THEN RAISE EXCEPTION 'Erasure unavailable'; END IF;
 PERFORM public.il_verified_request_discord_v53(p_user,p_discord);
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user) OR EXISTS(SELECT 1 FROM public.il_prod_discord_allowlist_v1 WHERE discord_user_id=p_discord) THEN RAISE EXCEPTION 'Protected or missing account'; END IF;
 SELECT l.player_id INTO player FROM public.player_discord_links l WHERE l.auth_user_id=p_user AND l.discord_user_id=p_discord FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.player_discord_links l WHERE (l.auth_user_id=p_user OR l.discord_user_id=p_discord) AND (l.auth_user_id,l.discord_user_id) IS DISTINCT FROM (p_user,p_discord)) THEN RAISE EXCEPTION 'Ownership mismatch'; END IF;
 INSERT INTO public.il_account_erasure_jobs(id,auth_user_id,discord_id,player_id,state) VALUES(p_job,p_user,p_discord,player,'blocked');
 RETURN public.il_account_erasure_prepare_review_v1(p_job);
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_begin_review_v1(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

-- Only callable after independent authoritative Storage API observation by the
-- future trusted worker. SQL metadata alone is not sufficient physical evidence.
CREATE FUNCTION public.il_account_erasure_files_done_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:account-erasure:v1',0)) THEN RAISE EXCEPTION 'Erasure fence busy'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job FOR UPDATE;
 IF j.state='auth_pending' THEN RETURN to_jsonb(j); END IF;
 IF j.state<>'cleaning' OR NOT j.db_clean THEN RAISE EXCEPTION 'Unexpected erasure state'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(j.files) f JOIN storage.objects o ON o.bucket_id=f->>'bucket' AND o.name=f->>'path') OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(j.files) f JOIN public.il_player_profile_images i ON f->>'bucket'='player-profile-images' AND i.image_path=f->>'path') OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(j.files) f JOIN public.il_public_result_bindings b ON f->>'bucket'='iron-result-evidence-v2' AND b.evidence_path=f->>'path') OR
    EXISTS(SELECT 1 FROM jsonb_array_elements(j.files) f JOIN public.il_result_request_revisions r ON f->>'bucket'='iron-result-evidence-v2' AND r.evidence_path=f->>'path') THEN RAISE EXCEPTION 'Erasure object or live reference remains'; END IF;
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images' AND split_part(name,'/',1)=j.player_id) THEN RAISE EXCEPTION 'Unexpected profile object remains'; END IF;
 UPDATE public.il_player_image_cleanup c SET cleaned_at=coalesce(c.cleaned_at,clock_timestamp()) WHERE c.bucket='player-profile-images' AND EXISTS(SELECT 1 FROM jsonb_array_elements(j.files) f WHERE f->>'bucket'=c.bucket AND f->>'path'=c.image_path);
 UPDATE public.il_account_erasure_jobs SET files='[]',state='auth_pending' WHERE id=p_job RETURNING * INTO j;
 RETURN to_jsonb(j);
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_files_done_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

CREATE FUNCTION public.il_account_erasure_finish_review_v1(p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE j public.il_account_erasure_jobs%ROWTYPE;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR NOT pg_try_advisory_xact_lock(hashtextextended('iron-league:account-erasure:v1',0)) THEN RAISE EXCEPTION 'Erasure fence busy'; END IF;
 SELECT * INTO STRICT j FROM public.il_account_erasure_jobs WHERE id=p_job FOR UPDATE;
 IF j.state='completed' THEN RETURN to_jsonb(j); END IF;
 IF j.state<>'auth_pending' OR NOT j.db_clean OR j.files<>'[]'::jsonb THEN RAISE EXCEPTION 'Unexpected erasure state'; END IF;
 IF EXISTS(SELECT 1 FROM auth.users WHERE id=j.auth_user_id) OR EXISTS(SELECT 1 FROM auth.identities WHERE user_id=j.auth_user_id) OR EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=j.auth_user_id) THEN RAISE EXCEPTION 'Auth account remains'; END IF;
 IF EXISTS(SELECT 1 FROM public.player_discord_links WHERE auth_user_id=j.auth_user_id OR discord_user_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.player_discord_link_requests WHERE auth_user_id=j.auth_user_id OR discord_user_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.player_profile_creation_requests WHERE auth_user_id=j.auth_user_id OR discord_user_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_pending_player_request_slots WHERE auth_user_id=j.auth_user_id) OR
    EXISTS(SELECT 1 FROM public.il_result_request_revisions WHERE auth_user_id=j.auth_user_id OR discord_id=j.discord_id OR decided_by=j.auth_user_id OR decided_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_public_result_bindings WHERE actor_id=j.auth_user_id OR discord_id=j.discord_id OR resolved_by=j.auth_user_id OR resolved_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_player_image_operations WHERE actor_user_id=j.auth_user_id OR actor_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_player_image_intents WHERE actor_user_id=j.auth_user_id OR actor_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_player_image_resolutions WHERE resolver_user_id=j.auth_user_id OR resolver_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_player_image_cleanup_attempts WHERE started_user_id=j.auth_user_id OR started_discord_id=j.discord_id OR resolved_user_id=j.auth_user_id OR resolved_discord_id=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_interseason_audit_events WHERE actor_user_id=j.auth_user_id OR details->>'actor_discord_id'=j.discord_id) OR
    EXISTS(SELECT 1 FROM public.il_player_profile_images WHERE player_id=j.player_id) OR
    EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images' AND split_part(name,'/',1)=j.player_id) THEN RAISE EXCEPTION 'Residual account data'; END IF;
 UPDATE public.il_account_erasure_jobs SET state='completed',completed_at=clock_timestamp(),auth_user_id=NULL,discord_id=NULL,player_id=NULL WHERE id=p_job RETURNING * INTO j;
 RETURN to_jsonb(j);
END $fn$;
REVOKE ALL ON FUNCTION public.il_account_erasure_finish_review_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin;

-- SOURCE: REVIEW-ONLY-14C-worker-R5.sql
-- REVIEW ONLY, append after R4. No live grants and no standalone execution.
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
