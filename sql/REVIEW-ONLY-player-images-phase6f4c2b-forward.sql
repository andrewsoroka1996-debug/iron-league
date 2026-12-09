-- REVIEW ONLY: Phase 6F4C2B forward. Do not execute or remove the unconditional blocker.
-- Phase 9 only, after 6F4C2A and external drain; all image writes must remain closed.
BEGIN;
DO $review_only$
BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: Phase 6F4C2B forward is not approved for execution';
END;
$review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $owner$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'C2B owner mismatch';
  END IF;
END;
$owner$;
LOCK TABLE public.player_emblems, public.il_player_profile_images, public.il_player_image_operations, public.il_player_image_cleanup, public.il_player_image_resolutions IN ACCESS EXCLUSIVE MODE;
DO $before_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 4 THEN
    RAISE EXCEPTION 'C2B unexpected image relation inventory';
  END IF;
  FOREACH t IN ARRAY ARRAY['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||t)
      AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner='postgres'::regrole
      AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
        WHERE a.grantee<>c.relowner AND NOT (a.grantee='service_role'::regrole AND a.privilege_type='SELECT' AND NOT a.is_grantable))) OR
      EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t) OR
      EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||t) AND a.attnum>0 AND a.attacl IS NOT NULL) OR
      EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role','supabase_auth_admin']) r(role_name)
        WHERE has_any_column_privilege(r.role_name,'public.'||t,'INSERT,UPDATE,REFERENCES')
        OR has_table_privilege(r.role_name,'public.'||t,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
        OR (has_any_column_privilege(r.role_name,'public.'||t,'SELECT') IS DISTINCT FROM (r.role_name='service_role'))) OR
      NOT has_table_privilege('service_role','public.'||t,'SELECT') THEN
      RAISE EXCEPTION 'C2B relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) OR
     EXISTS (SELECT 1 FROM public.il_player_image_resolutions) THEN RAISE EXCEPTION 'C2B requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2B Storage metadata baseline drift';
  END IF;
END;
$before_tables$;
DO $before_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_resolutions'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['operation_id','resolver_kind','resolver_user_id','resolver_discord_id','resolution','source','resolved_at'] OR
     (SELECT count(*) FROM pg_attribute WHERE attrelid='public.il_player_image_resolutions'::regclass AND attnum>0 AND NOT attisdropped AND attnotnull AND NOT atthasdef AND attidentity='' AND attgenerated=''
       AND ((attname IN ('operation_id','resolver_user_id') AND atttypid='uuid'::regtype) OR (attname IN ('resolver_kind','resolver_discord_id','resolution','source') AND atttypid='text'::regtype) OR (attname='resolved_at' AND atttypid='timestamptz'::regtype)))<>7 OR
     NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (operation_id)') OR
     NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype='f' AND confrelid='public.il_player_image_operations'::regclass AND confdeltype='r' AND conkey=ARRAY[1]::smallint[] AND confkey=ARRAY[1]::smallint[] AND convalidated AND NOT condeferrable) OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype IN ('c','p','f'))<>7 OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_resolutions'::regclass AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'C2B resolution table shape drift';
  END IF;
END;
$before_shape$;
DO $before_rpc$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.il_player_image_actor_v1(text,text,uuid,text)','438af2865909e290ecdd0d26b26aca3c',false,'void','plpgsql',false,ARRAY['p_player','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text)','1c18fd4c3135863b3a318846cdaa6507',true,'jsonb','plpgsql',false,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_resolve_v1(uuid,text,text,uuid,text)','e5a26a4e0a50807754000fbad46dae37',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_candidates_v1()','ba17e71deaf44db5eeec29d695909697',true,'jsonb','sql',false,ARRAY[]::text[]),
      ('public.il_player_image_cleanup_ack_v1(text,text)','3d852a0a0c810ad4705a3a6cebcd2718',true,'boolean','plpgsql',false,ARRAY['p_bucket','p_path']::text[]),
      ('public.il_verified_request_discord_v53(uuid,text)','952d41380c7a9a241979d1c695bfac08',false,'text','plpgsql',false,ARRAY['p_user','p_expected']::text[]),
      ('public.il_player_image_begin_audited_v2(uuid,text,text,text,text,uuid,text)','40a5034676396471bd1d999abd7a3620',true,'jsonb','plpgsql',false,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_resolve_audited_v2(uuid,text,text,uuid,text)','d4cc1ffa38b23cb486ccb7035f205086',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[])
    ) AS w(signature,body_md5,definer,result_type,lang,service_execute,arg_names)
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.signature)
    LEFT JOIN pg_language l ON l.oid=p.prolang
    WHERE NOT coalesce(p.proowner='postgres'::regrole AND p.prokind='f' AND p.prosecdef=w.definer
      AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp'] AND p.provolatile='v'
      AND NOT p.proisstrict AND NOT p.proretset AND NOT p.proleakproof
      AND p.pronargdefaults=0 AND p.provariadic=0 AND coalesce(p.proargnames,ARRAY[]::text[])=w.arg_names
      AND (SELECT count(*) FROM pg_proc q WHERE q.pronamespace=p.pronamespace AND q.proname=p.proname)=1
      AND p.prorettype=to_regtype(w.result_type) AND l.lanname=w.lang AND md5(p.prosrc)=w.body_md5
      AND has_function_privilege('service_role',p.oid,'EXECUTE')=w.service_execute
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
      AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner AND NOT (w.service_execute AND a.grantee='service_role'::regrole
          AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)),false)
  ) THEN RAISE EXCEPTION 'C2B routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 7 THEN
    RAISE EXCEPTION 'C2B unexpected image routine inventory';
  END IF;
END;
$before_rpc$;
DO $attempt_absent$
BEGIN
  IF to_regclass('public.il_player_image_cleanup_attempts') IS NOT NULL OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('il_player_image_cleanup_target_v3','il_player_image_cleanup_claim_v3','il_player_image_cleanup_finish_v3')) THEN RAISE EXCEPTION 'C2B unexpected new objects'; END IF;
END;
$attempt_absent$;
CREATE TABLE public.il_player_image_cleanup_attempts (
  id uuid PRIMARY KEY,
  operation_id uuid NOT NULL REFERENCES public.il_player_image_operations(id) ON DELETE RESTRICT,
  bucket text NOT NULL,
  image_path text NOT NULL,
  started_user_id uuid NOT NULL,
  started_discord_id text NOT NULL CHECK (started_discord_id ~ '^[0-9]{17,20}$'),
  start_attestation text NOT NULL CHECK (start_attestation='writers-drained-and-storage-settled'),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'started' CHECK (state IN ('started','uncertain','acknowledged','present_after_drain')),
  uncertain_at timestamptz,
  outcome text CHECK (outcome IN ('api_removed','reconciled_absent','reconciled_present')),
  resolved_at timestamptz,
  resolved_user_id uuid,
  resolved_discord_id text CHECK (resolved_discord_id ~ '^[0-9]{17,20}$'),
  finish_attestation text CHECK (finish_attestation='writers-drained-and-storage-settled'),
  FOREIGN KEY (bucket,image_path) REFERENCES public.il_player_image_cleanup(bucket,image_path) ON DELETE RESTRICT,
  CHECK ((state IN ('started','uncertain') AND outcome IS NULL AND resolved_at IS NULL AND resolved_user_id IS NULL AND resolved_discord_id IS NULL AND finish_attestation IS NULL)
    OR (state IN ('acknowledged','present_after_drain') AND outcome IS NOT NULL AND resolved_at IS NOT NULL AND resolved_user_id IS NOT NULL AND resolved_discord_id IS NOT NULL AND finish_attestation IS NOT NULL)),
  CHECK (state<>'started' OR uncertain_at IS NULL),
  CHECK (state<>'uncertain' OR uncertain_at IS NOT NULL),
  CHECK (state<>'acknowledged' OR outcome IN ('api_removed','reconciled_absent')),
  CHECK (state<>'present_after_drain' OR outcome='reconciled_present'),
  CHECK (outcome IS DISTINCT FROM 'api_removed' OR (uncertain_at IS NULL AND resolved_user_id=started_user_id AND resolved_discord_id=started_discord_id))
);
-- No expiry or automatic unlock. Only a terminal present-after-drain observation
-- permits a NEW explicitly confirmed attempt; old attempt IDs never authorize removal.
CREATE UNIQUE INDEX il_player_image_cleanup_one_unreleased ON public.il_player_image_cleanup_attempts(bucket,image_path) WHERE state<>'present_after_drain';
CREATE INDEX il_player_image_cleanup_attempt_operation ON public.il_player_image_cleanup_attempts(operation_id,started_at,id);
ALTER TABLE public.il_player_image_cleanup_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_cleanup_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_player_image_cleanup_attempts FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT ON public.il_player_image_cleanup_attempts TO service_role;

-- Internal helper. The caller is a postgres-owned SECURITY DEFINER wrapper.
-- Lock order: existing slot advisory lock, operation row, queue row, attempt row.
CREATE FUNCTION public.il_player_image_cleanup_target_v3(p_operation uuid,p_user uuid,p_discord text)
RETURNS public.il_player_image_cleanup LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_op public.il_player_image_operations%ROWTYPE;
  v_queue public.il_player_image_cleanup%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR p_operation IS NULL THEN RAISE EXCEPTION 'Invalid cleanup transaction'; END IF;
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_operation;
  PERFORM public.il_player_image_actor_v1(v_op.player_id,'admin',p_user,p_discord);
  PERFORM pg_advisory_xact_lock(hashtextextended('il_player_image:' || v_op.player_id || ':' || v_op.slot,0));
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_operation FOR UPDATE;
  SELECT * INTO STRICT v_queue FROM public.il_player_image_cleanup WHERE operation_id=p_operation FOR UPDATE;
  IF v_queue.bucket<>v_op.bucket OR NOT coalesce((v_op.state='committed' AND v_queue.image_path=v_op.old_path) OR (v_op.state='aborted' AND v_queue.image_path=v_op.new_path),false) OR
    NOT EXISTS (SELECT 1 FROM public.il_player_image_resolutions a WHERE a.operation_id=v_op.id AND a.resolution=v_op.state AND a.resolved_at=v_op.resolved_at) OR
    length(v_queue.image_path)>512 OR v_queue.image_path ~ '[[:space:]]' OR
    v_queue.image_path !~ '^[a-z0-9-]{1,80}/[a-z0-9_./-]+$' OR v_queue.image_path ~ '(^|/)(\.{1,2})(/|$)|//|/$' OR
    split_part(v_queue.image_path,'/',1)<>v_op.player_id OR
    (v_op.slot<>'emblem' AND v_queue.image_path !~ ('^'||v_op.player_id||'/'||v_op.slot||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')) OR
    EXISTS (SELECT 1 FROM public.player_emblems e WHERE v_queue.bucket='player-emblems' AND e.image_path=v_queue.image_path) OR
    EXISTS (SELECT 1 FROM public.il_player_profile_images i WHERE v_queue.bucket='player-profile-images' AND i.image_path=v_queue.image_path) OR
    EXISTS (SELECT 1 FROM public.il_player_image_operations p WHERE p.bucket=v_queue.bucket AND p.state='pending' AND v_queue.image_path IN (p.old_path,p.new_path)) THEN
    RAISE EXCEPTION 'Cleanup target not provably retired';
  END IF;
  RETURN v_queue;
END;
$$;

-- Only a newly created attempt authorizes ONE external remove. The caller must
-- have verified admin allowlist/password and external writer/Storage drain.
CREATE FUNCTION public.il_player_image_cleanup_claim_v3(p_attempt uuid,p_operation uuid,p_user uuid,p_discord text,p_attestation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_queue public.il_player_image_cleanup%ROWTYPE;
  v_attempt public.il_player_image_cleanup_attempts%ROWTYPE;
BEGIN
  IF p_attempt IS NULL OR p_attestation IS DISTINCT FROM 'writers-drained-and-storage-settled' THEN RAISE EXCEPTION 'Cleanup attestation required'; END IF;
  v_queue:=public.il_player_image_cleanup_target_v3(p_operation,p_user,p_discord);
  SELECT * INTO v_attempt FROM public.il_player_image_cleanup_attempts WHERE id=p_attempt FOR UPDATE;
  IF FOUND THEN
    IF (v_attempt.operation_id,v_attempt.bucket,v_attempt.image_path,v_attempt.started_user_id,v_attempt.started_discord_id)
      IS DISTINCT FROM (p_operation,v_queue.bucket,v_queue.image_path,p_user,p_discord) THEN RAISE EXCEPTION 'Cleanup attempt ID conflict'; END IF;
    RETURN jsonb_build_object('created',false,'attemptId',v_attempt.id,'state',v_attempt.state);
  END IF;
  IF v_queue.cleaned_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.il_player_image_cleanup_attempts a WHERE a.bucket=v_queue.bucket AND a.image_path=v_queue.image_path AND a.state<>'present_after_drain') THEN
    RAISE EXCEPTION 'Cleanup already claimed or acknowledged';
  END IF;
  INSERT INTO public.il_player_image_cleanup_attempts(id,operation_id,bucket,image_path,started_user_id,started_discord_id,start_attestation)
    VALUES(p_attempt,p_operation,v_queue.bucket,v_queue.image_path,p_user,p_discord,p_attestation) RETURNING * INTO v_attempt;
  RETURN jsonb_build_object('created',true,'attemptId',v_attempt.id,'state',v_attempt.state,'bucket',v_queue.bucket,'path',v_queue.image_path);
END;
$$;

-- This only journals observations from a trusted server; no physical deletion.
-- Normal completion needs positive exact Storage API evidence; reconciliation
-- needs independent evidence after external drain. Metadata alone is insufficient.
CREATE FUNCTION public.il_player_image_cleanup_finish_v3(p_attempt uuid,p_outcome text,p_user uuid,p_discord text,p_attestation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_queue public.il_player_image_cleanup%ROWTYPE;
  v_attempt public.il_player_image_cleanup_attempts%ROWTYPE;
  v_operation uuid;
  v_now timestamptz;
  v_state text;
BEGIN
  IF p_attempt IS NULL OR p_outcome IS NULL OR p_outcome NOT IN ('uncertain','api_removed','reconciled_absent','reconciled_present') OR
    p_attestation IS DISTINCT FROM 'writers-drained-and-storage-settled' THEN RAISE EXCEPTION 'Invalid cleanup observation'; END IF;
  SELECT operation_id INTO STRICT v_operation FROM public.il_player_image_cleanup_attempts WHERE id=p_attempt;
  v_queue:=public.il_player_image_cleanup_target_v3(v_operation,p_user,p_discord);
  SELECT * INTO STRICT v_attempt FROM public.il_player_image_cleanup_attempts WHERE id=p_attempt FOR UPDATE;
  IF (v_attempt.operation_id,v_attempt.bucket,v_attempt.image_path) IS DISTINCT FROM (v_operation,v_queue.bucket,v_queue.image_path) THEN RAISE EXCEPTION 'Cleanup attempt target drift'; END IF;
  IF p_outcome IN ('uncertain','api_removed') AND (v_attempt.started_user_id,v_attempt.started_discord_id) IS DISTINCT FROM (p_user,p_discord) THEN RAISE EXCEPTION 'Cleanup actor changed'; END IF;
  IF v_attempt.state IN ('acknowledged','present_after_drain') THEN
    RETURN jsonb_build_object('changed',false,'attemptId',p_attempt,'state',v_attempt.state,'outcome',v_attempt.outcome);
  END IF;
  IF v_queue.cleaned_at IS NOT NULL THEN RAISE EXCEPTION 'Cleanup queue drift'; END IF;
  IF p_outcome='uncertain' THEN
    IF v_attempt.state='uncertain' THEN RETURN jsonb_build_object('changed',false,'attemptId',p_attempt,'state','uncertain'); END IF;
    UPDATE public.il_player_image_cleanup_attempts SET state='uncertain',uncertain_at=clock_timestamp() WHERE id=p_attempt;
    RETURN jsonb_build_object('changed',true,'attemptId',p_attempt,'state','uncertain');
  END IF;
  IF p_outcome='api_removed' AND v_attempt.state<>'started' THEN RAISE EXCEPTION 'Uncertain cleanup requires reconciliation'; END IF;
  IF p_outcome='reconciled_present' THEN
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id=v_queue.bucket AND name=v_queue.image_path) THEN RAISE EXCEPTION 'Present observation conflicts with metadata'; END IF;
    v_state:='present_after_drain';
  ELSE
    IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id=v_queue.bucket AND name=v_queue.image_path) THEN RAISE EXCEPTION 'Object metadata still present'; END IF;
    v_state:='acknowledged';
  END IF;
  v_now:=clock_timestamp();
  IF v_state='acknowledged' THEN
    UPDATE public.il_player_image_cleanup SET cleaned_at=v_now WHERE bucket=v_queue.bucket AND image_path=v_queue.image_path AND operation_id=v_operation AND cleaned_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup acknowledgement lost target'; END IF;
  END IF;
  UPDATE public.il_player_image_cleanup_attempts SET state=v_state,outcome=p_outcome,resolved_at=v_now,
    resolved_user_id=p_user,resolved_discord_id=p_discord,finish_attestation=p_attestation WHERE id=p_attempt;
  RETURN jsonb_build_object('changed',true,'attemptId',p_attempt,'state',v_state,'outcome',p_outcome);
END;
$$;
REVOKE ALL ON FUNCTION public.il_player_image_cleanup_target_v3(uuid,uuid,text), public.il_player_image_cleanup_claim_v3(uuid,uuid,uuid,text,text), public.il_player_image_cleanup_finish_v3(uuid,text,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
DO $after_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 5 THEN
    RAISE EXCEPTION 'C2B unexpected image relation inventory';
  END IF;
  FOREACH t IN ARRAY ARRAY['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions','il_player_image_cleanup_attempts'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||t)
      AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity AND c.relowner='postgres'::regrole
      AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
        WHERE a.grantee<>c.relowner AND NOT (a.grantee='service_role'::regrole AND a.privilege_type='SELECT' AND NOT a.is_grantable))) OR
      EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t) OR
      EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||t) AND a.attnum>0 AND a.attacl IS NOT NULL) OR
      EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role','supabase_auth_admin']) r(role_name)
        WHERE has_any_column_privilege(r.role_name,'public.'||t,'INSERT,UPDATE,REFERENCES')
        OR has_table_privilege(r.role_name,'public.'||t,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
        OR (has_any_column_privilege(r.role_name,'public.'||t,'SELECT') IS DISTINCT FROM (r.role_name='service_role'))) OR
      NOT has_table_privilege('service_role','public.'||t,'SELECT') THEN
      RAISE EXCEPTION 'C2B relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) OR
     EXISTS (SELECT 1 FROM public.il_player_image_resolutions) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup_attempts) THEN RAISE EXCEPTION 'C2B requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2B Storage metadata baseline drift';
  END IF;
END;
$after_tables$;
DO $after_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_resolutions'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['operation_id','resolver_kind','resolver_user_id','resolver_discord_id','resolution','source','resolved_at'] OR
     (SELECT count(*) FROM pg_attribute WHERE attrelid='public.il_player_image_resolutions'::regclass AND attnum>0 AND NOT attisdropped AND attnotnull AND NOT atthasdef AND attidentity='' AND attgenerated=''
       AND ((attname IN ('operation_id','resolver_user_id') AND atttypid='uuid'::regtype) OR (attname IN ('resolver_kind','resolver_discord_id','resolution','source') AND atttypid='text'::regtype) OR (attname='resolved_at' AND atttypid='timestamptz'::regtype)))<>7 OR
     NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (operation_id)') OR
     NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype='f' AND confrelid='public.il_player_image_operations'::regclass AND confdeltype='r' AND conkey=ARRAY[1]::smallint[] AND confkey=ARRAY[1]::smallint[] AND convalidated AND NOT condeferrable) OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_resolutions'::regclass AND contype IN ('c','p','f'))<>7 OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_resolutions'::regclass AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'C2B resolution table shape drift';
  END IF;
END;
$after_shape$;
DO $attempt_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_cleanup_attempts'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['id','operation_id','bucket','image_path','started_user_id','started_discord_id','start_attestation','started_at','state','uncertain_at','outcome','resolved_at','resolved_user_id','resolved_discord_id','finish_attestation'] OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='p' AND conkey=ARRAY[1]::smallint[] AND convalidated)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='f' AND confdeltype='r' AND convalidated AND NOT condeferrable AND ((confrelid='public.il_player_image_operations'::regclass AND conkey=ARRAY[2]::smallint[] AND confkey=ARRAY[1]::smallint[]) OR (confrelid='public.il_player_image_cleanup'::regclass AND conkey=ARRAY[3,4]::smallint[] AND confkey=ARRAY[1,2]::smallint[])))<>2 OR
     NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.il_player_image_cleanup_one_unreleased') AND i.indrelid='public.il_player_image_cleanup_attempts'::regclass AND i.indisunique AND i.indisvalid AND i.indisready AND i.indkey::text='3 4' AND pg_get_expr(i.indpred,i.indrelid)='(state <> ''present_after_drain''::text)') OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_cleanup_attempts'::regclass AND NOT tgisinternal) THEN RAISE EXCEPTION 'C2B attempt table shape drift'; END IF;
END;
$attempt_shape$;
DO $after_rpc$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.il_player_image_actor_v1(text,text,uuid,text)','438af2865909e290ecdd0d26b26aca3c',false,'void','plpgsql',false,ARRAY['p_player','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text)','1c18fd4c3135863b3a318846cdaa6507',true,'jsonb','plpgsql',false,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_resolve_v1(uuid,text,text,uuid,text)','e5a26a4e0a50807754000fbad46dae37',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_candidates_v1()','ba17e71deaf44db5eeec29d695909697',true,'jsonb','sql',false,ARRAY[]::text[]),
      ('public.il_player_image_cleanup_ack_v1(text,text)','3d852a0a0c810ad4705a3a6cebcd2718',true,'boolean','plpgsql',false,ARRAY['p_bucket','p_path']::text[]),
      ('public.il_verified_request_discord_v53(uuid,text)','952d41380c7a9a241979d1c695bfac08',false,'text','plpgsql',false,ARRAY['p_user','p_expected']::text[]),
      ('public.il_player_image_begin_audited_v2(uuid,text,text,text,text,uuid,text)','40a5034676396471bd1d999abd7a3620',true,'jsonb','plpgsql',false,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_resolve_audited_v2(uuid,text,text,uuid,text)','d4cc1ffa38b23cb486ccb7035f205086',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_target_v3(uuid,uuid,text)','f132244a6b59078dbc4f942247a52ce6',false,'public.il_player_image_cleanup','plpgsql',false,ARRAY['p_operation','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_claim_v3(uuid,uuid,uuid,text,text)','8a991be66f7bcad6508ad75332ae9e1b',true,'jsonb','plpgsql',false,ARRAY['p_attempt','p_operation','p_user','p_discord','p_attestation']::text[]),
      ('public.il_player_image_cleanup_finish_v3(uuid,text,uuid,text,text)','2f54d670e8b21690369d37b0d43d5a1a',true,'jsonb','plpgsql',false,ARRAY['p_attempt','p_outcome','p_user','p_discord','p_attestation']::text[])
    ) AS w(signature,body_md5,definer,result_type,lang,service_execute,arg_names)
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.signature)
    LEFT JOIN pg_language l ON l.oid=p.prolang
    WHERE NOT coalesce(p.proowner='postgres'::regrole AND p.prokind='f' AND p.prosecdef=w.definer
      AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp'] AND p.provolatile='v'
      AND NOT p.proisstrict AND NOT p.proretset AND NOT p.proleakproof
      AND p.pronargdefaults=0 AND p.provariadic=0 AND coalesce(p.proargnames,ARRAY[]::text[])=w.arg_names
      AND (SELECT count(*) FROM pg_proc q WHERE q.pronamespace=p.pronamespace AND q.proname=p.proname)=1
      AND p.prorettype=to_regtype(w.result_type) AND l.lanname=w.lang AND md5(p.prosrc)=w.body_md5
      AND has_function_privilege('service_role',p.oid,'EXECUTE')=w.service_execute
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
      AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner AND NOT (w.service_execute AND a.grantee='service_role'::regrole
          AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)),false)
  ) THEN RAISE EXCEPTION 'C2B routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 10 THEN
    RAISE EXCEPTION 'C2B unexpected image routine inventory';
  END IF;
END;
$after_rpc$;
ROLLBACK;
