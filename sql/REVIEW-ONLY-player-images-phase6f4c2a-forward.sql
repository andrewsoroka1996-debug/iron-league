-- REVIEW ONLY: Phase 6F4C2A forward. Do not execute or remove the unconditional blocker.
-- Phase 9 only, after 6F1 and external drain; all image writes must remain closed.
BEGIN;
DO $review_only$
BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: Phase 6F4C2A forward is not approved for execution';
END;
$review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $owner$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'C2A owner mismatch';
  END IF;
END;
$owner$;
LOCK TABLE public.player_emblems, public.il_player_profile_images, public.il_player_image_operations, public.il_player_image_cleanup IN ACCESS EXCLUSIVE MODE;
DO $before_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 3 THEN
    RAISE EXCEPTION 'C2A unexpected image relation inventory';
  END IF;
  FOREACH t IN ARRAY ARRAY['il_player_profile_images','il_player_image_operations','il_player_image_cleanup'] LOOP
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
      RAISE EXCEPTION 'C2A relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) THEN RAISE EXCEPTION 'C2A requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2A Storage metadata baseline drift';
  END IF;
END;
$before_tables$;
DO $before_rpc$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('public.il_player_image_actor_v1(text,text,uuid,text)','438af2865909e290ecdd0d26b26aca3c',false,'void','plpgsql',false,ARRAY['p_player','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text)','1c18fd4c3135863b3a318846cdaa6507',true,'jsonb','plpgsql',true,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_resolve_v1(uuid,text,text,uuid,text)','e5a26a4e0a50807754000fbad46dae37',true,'jsonb','plpgsql',true,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_candidates_v1()','ba17e71deaf44db5eeec29d695909697',true,'jsonb','sql',true,ARRAY[]::text[]),
      ('public.il_player_image_cleanup_ack_v1(text,text)','3d852a0a0c810ad4705a3a6cebcd2718',true,'boolean','plpgsql',true,ARRAY['p_bucket','p_path']::text[]),
      ('public.il_verified_request_discord_v53(uuid,text)','952d41380c7a9a241979d1c695bfac08',false,'text','plpgsql',false,ARRAY['p_user','p_expected']::text[])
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
  ) THEN RAISE EXCEPTION 'C2A routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 5 THEN
    RAISE EXCEPTION 'C2A unexpected image routine inventory';
  END IF;
END;
$before_rpc$;
DO $new_absent$
BEGIN
  IF to_regclass('public.il_player_image_resolutions') IS NOT NULL OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('il_player_image_begin_audited_v2','il_player_image_resolve_audited_v2')) THEN
    RAISE EXCEPTION 'C2A new object already exists';
  END IF;
END;
$new_absent$;
-- Freeze ALL v1 externally reachable image RPCs, including cleanup. No bypass.
REVOKE ALL ON FUNCTION public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text), public.il_player_image_resolve_v1(uuid,text,text,uuid,text), public.il_player_image_cleanup_candidates_v1(), public.il_player_image_cleanup_ack_v1(text,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
CREATE TABLE public.il_player_image_resolutions (
  operation_id uuid PRIMARY KEY REFERENCES public.il_player_image_operations(id) ON DELETE RESTRICT,
  resolver_kind text NOT NULL CHECK (resolver_kind IN ('player','admin')),
  resolver_user_id uuid NOT NULL,
  resolver_discord_id text NOT NULL CHECK (resolver_discord_id ~ '^[0-9]{17,20}$'),
  resolution text NOT NULL CHECK (resolution IN ('committed','aborted')),
  source text NOT NULL CHECK (source IN ('begin_noop','resolve')),
  resolved_at timestamptz NOT NULL,
  CHECK (source <> 'begin_noop' OR resolution='committed')
);
ALTER TABLE public.il_player_image_resolutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_resolutions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_player_image_resolutions FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT SELECT ON public.il_player_image_resolutions TO service_role;

-- These wrappers are INTERNAL ONLY at C2A. The next contract must add durable
-- intent/CAS and audited cleanup before any service-role writer is granted.
CREATE FUNCTION public.il_player_image_begin_audited_v2(p_id uuid,p_player text,p_slot text,p_action text,p_kind text,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_result jsonb;
  v_op public.il_player_image_operations%ROWTYPE;
BEGIN
  -- v1 validates actor, takes the slot xact lock, and prevents repeat upload.
  v_result:=public.il_player_image_begin_v1(p_id,p_player,p_slot,p_action,p_kind,p_user,p_discord);
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id FOR UPDATE;
  IF v_op.state<>'pending' THEN
    IF (v_result->>'created')::boolean IS TRUE THEN
      IF (v_result->>'noop')::boolean IS DISTINCT FROM true OR v_op.action<>'delete' OR v_op.state<>'committed' THEN
        RAISE EXCEPTION 'Unexpected terminal begin';
      END IF;
      INSERT INTO public.il_player_image_resolutions(operation_id,resolver_kind,resolver_user_id,resolver_discord_id,resolution,source,resolved_at)
        VALUES(v_op.id,p_kind,p_user,p_discord,v_op.state,'begin_noop',v_op.resolved_at);
    ELSIF NOT EXISTS (SELECT 1 FROM public.il_player_image_resolutions a WHERE a.operation_id=v_op.id AND a.resolution=v_op.state AND a.resolved_at=v_op.resolved_at) THEN
      RAISE EXCEPTION 'Terminal audit missing or inconsistent';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.il_player_image_resolutions WHERE operation_id=v_op.id) THEN
    RAISE EXCEPTION 'Pending operation has terminal audit';
  END IF;
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.il_player_image_resolve_audited_v2(p_id uuid,p_resolution text,p_kind text,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_op public.il_player_image_operations%ROWTYPE;
  v_before text;
  v_result jsonb;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'Invalid isolation'; END IF;
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id;
  PERFORM public.il_player_image_actor_v1(v_op.player_id,p_kind,p_user,p_discord);
  PERFORM pg_advisory_xact_lock(hashtextextended('il_player_image:' || v_op.player_id || ':' || v_op.slot,0));
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id FOR UPDATE;
  v_before:=v_op.state;
  IF v_before='pending' AND EXISTS (SELECT 1 FROM public.il_player_image_resolutions WHERE operation_id=p_id) THEN
    RAISE EXCEPTION 'Pending operation has terminal audit';
  END IF;
  -- v1 still enforces exact actor or admin abort, current pointer, object metadata,
  -- retirement queue, and terminal replay. Its lock is reentrant in this transaction.
  v_result:=public.il_player_image_resolve_v1(p_id,p_resolution,p_kind,p_user,p_discord);
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id FOR UPDATE;
  IF v_op.state='pending' THEN RAISE EXCEPTION 'Resolution did not reach terminal state'; END IF;
  IF v_before='pending' THEN
    INSERT INTO public.il_player_image_resolutions(operation_id,resolver_kind,resolver_user_id,resolver_discord_id,resolution,source,resolved_at)
      VALUES(v_op.id,p_kind,p_user,p_discord,v_op.state,'resolve',v_op.resolved_at);
  ELSIF NOT EXISTS (SELECT 1 FROM public.il_player_image_resolutions a WHERE a.operation_id=v_op.id AND a.resolution=v_op.state AND a.resolved_at=v_op.resolved_at) THEN
    RAISE EXCEPTION 'Terminal audit missing or inconsistent';
  END IF;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.il_player_image_begin_audited_v2(uuid,text,text,text,text,uuid,text), public.il_player_image_resolve_audited_v2(uuid,text,text,uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
DO $after_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 4 THEN
    RAISE EXCEPTION 'C2A unexpected image relation inventory';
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
      RAISE EXCEPTION 'C2A relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) OR
     EXISTS (SELECT 1 FROM public.il_player_image_resolutions) THEN RAISE EXCEPTION 'C2A requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2A Storage metadata baseline drift';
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
    RAISE EXCEPTION 'C2A resolution table shape drift';
  END IF;
END;
$after_shape$;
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
  ) THEN RAISE EXCEPTION 'C2A routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 7 THEN
    RAISE EXCEPTION 'C2A unexpected image routine inventory';
  END IF;
END;
$after_rpc$;
ROLLBACK;
