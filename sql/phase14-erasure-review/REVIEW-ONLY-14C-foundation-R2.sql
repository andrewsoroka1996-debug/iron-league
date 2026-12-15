-- PHASE 14C.2-5: working review foundation, NOT an installable migration.
-- Production code checkpoint: 243237587373f3886a32a765d856f25723b2bbe3
-- Unconditional stop. No COMMIT. Do not remove blocker; cleanup/API are not yet integrated.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: Phase 14C is incomplete; do not execute'; END $review$;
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
ROLLBACK;
