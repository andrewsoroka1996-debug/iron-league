-- REVIEW ONLY: Phase 6F4C2C reverse. Do not execute or remove the unconditional blocker.
-- Phase 9 only, after 6F4C2C and external drain; all image writes must remain closed.
BEGIN;
DO $review_only$
BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: Phase 6F4C2C reverse is not approved for execution';
END;
$review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $owner$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'C2C owner mismatch';
  END IF;
END;
$owner$;
LOCK TABLE public.player_emblems, public.il_player_profile_images, public.il_player_image_operations, public.il_player_image_cleanup, public.il_player_image_resolutions, public.il_player_image_cleanup_attempts, public.il_player_image_intents IN ACCESS EXCLUSIVE MODE;
DO $before_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 6 THEN
    RAISE EXCEPTION 'C2C unexpected image relation inventory';
  END IF;
  FOREACH t IN ARRAY ARRAY['il_player_profile_images','il_player_image_operations','il_player_image_cleanup','il_player_image_resolutions','il_player_image_cleanup_attempts','il_player_image_intents'] LOOP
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
      RAISE EXCEPTION 'C2C relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) OR
     EXISTS (SELECT 1 FROM public.il_player_image_resolutions) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup_attempts) OR
     EXISTS (SELECT 1 FROM public.il_player_image_intents) THEN RAISE EXCEPTION 'C2C requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2C Storage metadata baseline drift';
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
    RAISE EXCEPTION 'C2C resolution table shape drift';
  END IF;
END;
$before_shape$;
DO $before_attempt_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_cleanup_attempts'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['id','operation_id','bucket','image_path','started_user_id','started_discord_id','start_attestation','started_at','state','uncertain_at','outcome','resolved_at','resolved_user_id','resolved_discord_id','finish_attestation'] OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='p' AND conkey=ARRAY[1]::smallint[] AND convalidated)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='f' AND confdeltype='r' AND convalidated AND NOT condeferrable AND ((confrelid='public.il_player_image_operations'::regclass AND conkey=ARRAY[2]::smallint[] AND confkey=ARRAY[1]::smallint[]) OR (confrelid='public.il_player_image_cleanup'::regclass AND conkey=ARRAY[3,4]::smallint[] AND confkey=ARRAY[1,2]::smallint[])))<>2 OR
     NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.il_player_image_cleanup_one_unreleased') AND i.indrelid='public.il_player_image_cleanup_attempts'::regclass AND i.indisunique AND i.indisvalid AND i.indisready AND i.indkey::text='3 4' AND pg_get_expr(i.indpred,i.indrelid)='(state <> ''present_after_drain''::text)') OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_cleanup_attempts'::regclass AND NOT tgisinternal) THEN RAISE EXCEPTION 'C2C attempt table shape drift'; END IF;
END;
$before_attempt_shape$;
DO $intent_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_intents'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['id','player_id','slot','action','actor_kind','actor_user_id','actor_discord_id','expected_generation','issued_at','expires_at','generation','operation_id','consumed_at','closed_at','closed_reason'] OR
     (SELECT count(*) FROM pg_attribute WHERE attrelid='public.il_player_image_intents'::regclass AND attnum>0 AND NOT attisdropped AND NOT atthasdef AND attidentity='' AND attgenerated=''
       AND (attnotnull=(attnum<=10)) AND ((attname IN ('id','actor_user_id','operation_id') AND atttypid='uuid'::regtype) OR (attname IN ('player_id','slot','action','actor_kind','actor_discord_id','closed_reason') AND atttypid='text'::regtype) OR (attname IN ('expected_generation','generation') AND atttypid='bigint'::regtype) OR (attname IN ('issued_at','expires_at','consumed_at','closed_at') AND atttypid='timestamptz'::regtype)))<>15 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_intents'::regclass AND contype='p' AND conkey=ARRAY[1]::smallint[] AND convalidated AND NOT condeferrable)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_intents'::regclass AND contype='u' AND conkey=ARRAY[12]::smallint[] AND convalidated AND NOT condeferrable)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_intents'::regclass AND contype='f' AND confrelid='public.il_player_image_operations'::regclass AND confdeltype='r' AND conkey=ARRAY[12]::smallint[] AND confkey=ARRAY[1]::smallint[] AND convalidated AND NOT condeferrable)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_intents'::regclass AND contype='c' AND convalidated)<>11 OR
     (SELECT count(*) FROM pg_index WHERE indrelid='public.il_player_image_intents'::regclass)<>4 OR
     NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.il_player_image_intent_generation') AND i.indrelid='public.il_player_image_intents'::regclass AND i.indisunique AND i.indisvalid AND i.indisready AND i.indkey::text='2 3 11' AND pg_get_expr(i.indpred,i.indrelid)='(generation IS NOT NULL)') OR
     NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.il_player_image_intent_actor') AND i.indrelid='public.il_player_image_intents'::regclass AND NOT i.indisunique AND i.indisvalid AND i.indisready AND i.indkey::text='6 7 5 2 3 9 1' AND i.indpred IS NULL) OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_intents'::regclass AND NOT tgisinternal) THEN RAISE EXCEPTION 'C2C intent table shape drift'; END IF;
END;
$intent_shape$;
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
      ('public.il_player_image_resolve_audited_v2(uuid,text,text,uuid,text)','d4cc1ffa38b23cb486ccb7035f205086',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_target_v3(uuid,uuid,text)','f132244a6b59078dbc4f942247a52ce6',false,'public.il_player_image_cleanup','plpgsql',false,ARRAY['p_operation','p_user','p_discord']::text[]),
      ('public.il_player_image_cleanup_claim_v3(uuid,uuid,uuid,text,text)','8a991be66f7bcad6508ad75332ae9e1b',true,'jsonb','plpgsql',false,ARRAY['p_attempt','p_operation','p_user','p_discord','p_attestation']::text[]),
      ('public.il_player_image_cleanup_finish_v3(uuid,text,uuid,text,text)','2f54d670e8b21690369d37b0d43d5a1a',true,'jsonb','plpgsql',false,ARRAY['p_attempt','p_outcome','p_user','p_discord','p_attestation']::text[]),
      ('public.il_player_image_intent_linked_v4(uuid)','9f3019383ae55bc86c234ed34bca389b',false,'public.il_player_image_operations','plpgsql',false,ARRAY['p_id']::text[]),
      ('public.il_player_image_intent_snapshot_v4(text,text,text,uuid,text)','ab3a4269ff69f5964e74316cac83ccfa',true,'jsonb','plpgsql',false,ARRAY['p_player','p_slot','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_intent_inspect_v4(uuid,text,uuid,text,boolean)','72eb70e305901a17272d2976aa21501e',true,'jsonb','plpgsql',false,ARRAY['p_id','p_kind','p_user','p_discord','p_cancel']::text[]),
      ('public.il_player_image_intent_issue_v4(uuid,text,text,text,text,uuid,text,text)','40ca377499617f0c46e5433b3ad0f014',true,'jsonb','plpgsql',false,ARRAY['p_id','p_player','p_slot','p_action','p_kind','p_user','p_discord','p_expected']::text[]),
      ('public.il_player_image_intent_consume_v4(uuid,text,uuid,text)','46f1abb7dc0565817b6e845f2d3c1fab',true,'jsonb','plpgsql',false,ARRAY['p_id','p_kind','p_user','p_discord']::text[]),
      ('public.il_player_image_intent_resolve_v4(uuid,text,text,uuid,text)','2e0817d904050e88d170165129ebcde5',true,'jsonb','plpgsql',false,ARRAY['p_id','p_resolution','p_kind','p_user','p_discord']::text[])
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
  ) THEN RAISE EXCEPTION 'C2C routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 16 THEN
    RAISE EXCEPTION 'C2C unexpected image routine inventory';
  END IF;
END;
$before_rpc$;
DROP FUNCTION public.il_player_image_intent_resolve_v4(uuid,text,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_player_image_intent_consume_v4(uuid,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_player_image_intent_issue_v4(uuid,text,text,text,text,uuid,text,text) RESTRICT;
DROP FUNCTION public.il_player_image_intent_inspect_v4(uuid,text,uuid,text,boolean) RESTRICT;
DROP FUNCTION public.il_player_image_intent_snapshot_v4(text,text,text,uuid,text) RESTRICT;
DROP FUNCTION public.il_player_image_intent_linked_v4(uuid) RESTRICT;
DROP TABLE public.il_player_image_intents RESTRICT;
DO $after_tables$
DECLARE t text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (left(c.relname,16)='il_player_image_' OR c.relname='il_player_profile_images')) <> 5 THEN
    RAISE EXCEPTION 'C2C unexpected image relation inventory';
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
      RAISE EXCEPTION 'C2C relation or ACL drift: %',t;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.il_player_profile_images) OR
     EXISTS (SELECT 1 FROM public.il_player_image_operations) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup) OR
     EXISTS (SELECT 1 FROM public.il_player_image_resolutions) OR
     EXISTS (SELECT 1 FROM public.il_player_image_cleanup_attempts) THEN RAISE EXCEPTION 'C2C requires empty image operation schema'; END IF;
  IF NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') THEN
    RAISE EXCEPTION 'Legacy emblem write fence missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
     EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
     EXISTS (SELECT 1 FROM public.player_emblems e WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
     EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'C2C Storage metadata baseline drift';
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
    RAISE EXCEPTION 'C2C resolution table shape drift';
  END IF;
END;
$after_shape$;
DO $after_attempt_shape$
BEGIN
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attrelid='public.il_player_image_cleanup_attempts'::regclass AND attnum>0 AND NOT attisdropped)
       IS DISTINCT FROM ARRAY['id','operation_id','bucket','image_path','started_user_id','started_discord_id','start_attestation','started_at','state','uncertain_at','outcome','resolved_at','resolved_user_id','resolved_discord_id','finish_attestation'] OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='p' AND conkey=ARRAY[1]::smallint[] AND convalidated)<>1 OR
     (SELECT count(*) FROM pg_constraint WHERE conrelid='public.il_player_image_cleanup_attempts'::regclass AND contype='f' AND confdeltype='r' AND convalidated AND NOT condeferrable AND ((confrelid='public.il_player_image_operations'::regclass AND conkey=ARRAY[2]::smallint[] AND confkey=ARRAY[1]::smallint[]) OR (confrelid='public.il_player_image_cleanup'::regclass AND conkey=ARRAY[3,4]::smallint[] AND confkey=ARRAY[1,2]::smallint[])))<>2 OR
     NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.il_player_image_cleanup_one_unreleased') AND i.indrelid='public.il_player_image_cleanup_attempts'::regclass AND i.indisunique AND i.indisvalid AND i.indisready AND i.indkey::text='3 4' AND pg_get_expr(i.indpred,i.indrelid)='(state <> ''present_after_drain''::text)') OR
     EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.il_player_image_cleanup_attempts'::regclass AND NOT tgisinternal) THEN RAISE EXCEPTION 'C2C attempt table shape drift'; END IF;
END;
$after_attempt_shape$;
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
  ) THEN RAISE EXCEPTION 'C2C routine identity or ACL drift'; END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND left(p.proname,16)='il_player_image_') <> 10 THEN
    RAISE EXCEPTION 'C2C unexpected image routine inventory';
  END IF;
END;
$after_rpc$;
DO $intent_absent$
BEGIN
  IF to_regclass('public.il_player_image_intents') IS NOT NULL OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('il_player_image_intent_linked_v4','il_player_image_intent_snapshot_v4','il_player_image_intent_inspect_v4','il_player_image_intent_issue_v4','il_player_image_intent_consume_v4','il_player_image_intent_resolve_v4')) THEN RAISE EXCEPTION 'C2C unexpected new objects'; END IF;
END;
$intent_absent$;
ROLLBACK;
