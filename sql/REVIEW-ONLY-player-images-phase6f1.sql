-- REVIEW ONLY. Phase 6F1, base 9597681. Never run selections or remove blocker.
-- Phase 9: after 5F7 postflight, fresh backup/audit, write maintenance,
-- provision screenshot bucket via Storage API, deploy shared writer before reopening.
BEGIN;
DO $review_only$
BEGIN
  RAISE EXCEPTION 'REVIEW ONLY: Phase 6F1 is not approved for execution';
END;
$review_only$;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Existing admin route must not be serving writes during cutover.
LOCK TABLE public.player_emblems IN ACCESS EXCLUSIVE MODE;
DO $preflight$
BEGIN
  IF current_user <> 'postgres' OR
     NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) OR
     to_regprocedure('public.il_verified_request_discord_v53(uuid,text)') IS NULL OR
     to_regclass('public.il_legacy_players') IS NULL OR
     to_regclass('public.player_profiles') IS NULL OR
     to_regclass('public.player_discord_links') IS NULL THEN
    RAISE EXCEPTION 'Required Phase 5F3 baseline/owner missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.player_emblems'::regclass
    AND relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole) OR
    (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
      WHERE attrelid='public.player_emblems'::regclass AND attnum>0 AND NOT attisdropped)
      IS DISTINCT FROM ARRAY['player_id','image_path','updated_at'] OR
    (SELECT count(*) FROM pg_attribute WHERE attrelid='public.player_emblems'::regclass AND attnum>0 AND NOT attisdropped
      AND attnotnull AND ((attname IN ('player_id','image_path') AND atttypid='text'::regtype)
      OR (attname='updated_at' AND atttypid='timestamptz'::regtype))) <> 3 OR
    NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.player_emblems'::regclass
      AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (player_id)') OR
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.player_emblems'::regclass AND NOT tgisinternal) OR
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='player_emblems') THEN
    RAISE EXCEPTION 'Emblem schema drift';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS r(role_name)
    WHERE has_any_column_privilege(r.role_name,'public.player_emblems','SELECT,INSERT,UPDATE,REFERENCES')
       OR has_table_privilege(r.role_name,'public.player_emblems','DELETE,TRUNCATE,TRIGGER')) OR
    NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
    NOT has_table_privilege('service_role','public.player_emblems','INSERT') OR
    NOT has_table_privilege('service_role','public.player_emblems','UPDATE') OR
    NOT has_table_privilege('service_role','public.player_emblems','DELETE') THEN
    RAISE EXCEPTION 'Emblem ACL drift';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-emblems' AND public
    AND file_size_limit=3145728 AND allowed_mime_types @> ARRAY['image/png','image/jpeg','image/webp']::text[]
    AND cardinality(allowed_mime_types)=3) OR
    NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='player-profile-images' AND public
    AND file_size_limit=3145728 AND allowed_mime_types=ARRAY['image/webp']::text[]) OR
    EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='player-profile-images') OR
    (SELECT count(*) FROM pg_class WHERE oid IN ('storage.objects'::regclass,'storage.buckets'::regclass) AND relrowsecurity) <> 2 OR
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename IN ('objects','buckets')
      AND NOT (tablename='objects' AND policyname='Public read news images' AND cmd='SELECT'
        AND roles=ARRAY['public']::name[] AND qual='(bucket_id = ''news-images''::text)')) THEN
    RAISE EXCEPTION 'Storage baseline/bucket missing or policy drift';
  END IF;
  IF EXISTS (SELECT 1 FROM public.player_emblems e WHERE split_part(e.image_path,'/',1)<>e.player_id
    OR e.image_path !~ '^[a-z0-9-]+/([a-z0-9_./-]+)$' OR e.image_path ~ '(^|/)\.{1,2}(/|$)'
    OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems' AND o.name=e.image_path)) OR
    EXISTS (SELECT 1 FROM public.player_emblems GROUP BY image_path HAVING count(*)>1) OR
    EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='player-emblems'
      AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE e.image_path=o.name)) THEN
    RAISE EXCEPTION 'Emblem inventory drift';
  END IF;
END;
$preflight$;

CREATE TABLE public.il_player_profile_images (
  player_id text NOT NULL CHECK (player_id ~ '^[a-z0-9-]{1,80}$'),
  slot text NOT NULL CHECK (slot IN ('game_profile','main_squad')),
  image_path text NOT NULL UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id,slot),
  CHECK (image_path ~ ('^' || player_id || '/' || slot || '/[0-9a-f-]{36}\.webp$'))
);
CREATE TABLE public.il_player_image_operations (
  id uuid PRIMARY KEY,
  player_id text NOT NULL CHECK (player_id ~ '^[a-z0-9-]{1,80}$'),
  slot text NOT NULL CHECK (slot IN ('emblem','game_profile','main_squad')),
  actor_kind text NOT NULL CHECK (actor_kind IN ('player','admin')),
  actor_user_id uuid NOT NULL,
  actor_discord_id text NOT NULL CHECK (actor_discord_id ~ '^[0-9]{17,20}$'),
  action text NOT NULL CHECK (action IN ('replace','delete')),
  bucket text GENERATED ALWAYS AS (CASE WHEN slot='emblem' THEN 'player-emblems' ELSE 'player-profile-images' END) STORED,
  old_path text,
  new_path text UNIQUE,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','committed','aborted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK ((state='pending') = (resolved_at IS NULL)),
  CHECK ((action='delete' AND new_path IS NULL) OR (action='replace' AND new_path IS NOT NULL AND
    new_path=player_id || '/' || CASE WHEN slot='emblem' THEN '' ELSE slot || '/' END || id::text || '.webp')),
  CHECK (old_path IS NULL OR (split_part(old_path,'/',1)=player_id AND old_path ~ '^[a-z0-9-]+/([a-z0-9_./-]+)$' AND old_path !~ '(^|/)\.{1,2}(/|$)')),
  CHECK (old_path IS DISTINCT FROM new_path OR (old_path IS NULL AND new_path IS NULL))
);
CREATE UNIQUE INDEX il_player_image_one_pending_slot ON public.il_player_image_operations(player_id,slot) WHERE state='pending';
CREATE TABLE public.il_player_image_cleanup (
  bucket text NOT NULL CHECK (bucket IN ('player-emblems','player-profile-images')),
  image_path text NOT NULL,
  operation_id uuid NOT NULL REFERENCES public.il_player_image_operations(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  cleaned_at timestamptz,
  PRIMARY KEY (bucket,image_path)
);
CREATE INDEX il_player_image_cleanup_pending ON public.il_player_image_cleanup(created_at,bucket,image_path) WHERE cleaned_at IS NULL;

ALTER TABLE public.il_player_profile_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_profile_images FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_operations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_cleanup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.il_player_image_cleanup FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.il_player_profile_images, public.il_player_image_operations, public.il_player_image_cleanup FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.il_player_profile_images, public.il_player_image_operations, public.il_player_image_cleanup TO service_role;
-- Cutover fence. Old admin direct writes must fail rather than race with RPCs.
-- Existing public emblem reads use service_role SELECT and remain intact.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON public.player_emblems FROM service_role;

-- Internal invoker helper called by postgres-owned SECURITY DEFINER RPCs.
-- Admin membership is verified by the server allowlist + password before RPC;
-- DB independently verifies Discord identity and exact player ownership for self-service.
CREATE FUNCTION public.il_player_image_actor_v1(p_player text,p_kind text,p_user uuid,p_discord text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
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
$$;
REVOKE ALL ON FUNCTION public.il_player_image_actor_v1(text,text,uuid,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;

CREATE FUNCTION public.il_player_image_begin_v1(p_id uuid,p_player text,p_slot text,p_action text,p_kind text,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_op public.il_player_image_operations%ROWTYPE;
  v_old text;
  v_new text;
  v_bucket text;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR p_id IS NULL OR p_slot IS NULL OR p_slot NOT IN ('emblem','game_profile','main_squad') OR
    p_action IS NULL OR p_action NOT IN ('replace','delete') THEN RAISE EXCEPTION 'Invalid image operation'; END IF;
  PERFORM public.il_player_image_actor_v1(p_player,p_kind,p_user,p_discord);
  PERFORM pg_advisory_xact_lock(hashtextextended('il_player_image:' || p_player || ':' || p_slot,0));
  SELECT * INTO v_op FROM public.il_player_image_operations WHERE id=p_id FOR UPDATE;
  IF FOUND THEN
    IF (v_op.player_id,v_op.slot,v_op.action,v_op.actor_kind,v_op.actor_user_id,v_op.actor_discord_id)
      IS DISTINCT FROM (p_player,p_slot,p_action,p_kind,p_user,p_discord) THEN RAISE EXCEPTION 'Operation ID conflict'; END IF;
    RETURN jsonb_build_object('created',false,'operation',to_jsonb(v_op));
  END IF;
  IF EXISTS (SELECT 1 FROM public.il_player_image_operations WHERE player_id=p_player AND slot=p_slot AND state='pending') THEN
    RAISE EXCEPTION 'Image slot busy';
  END IF;
  IF p_slot='emblem' THEN
    SELECT image_path INTO v_old FROM public.player_emblems WHERE player_id=p_player;
    v_bucket:='player-emblems';
  ELSE
    SELECT image_path INTO v_old FROM public.il_player_profile_images WHERE player_id=p_player AND slot=p_slot;
    v_bucket:='player-profile-images';
  END IF;
  IF p_action='delete' AND v_old IS NULL THEN
    INSERT INTO public.il_player_image_operations(id,player_id,slot,actor_kind,actor_user_id,actor_discord_id,action,state,resolved_at)
      VALUES(p_id,p_player,p_slot,p_kind,p_user,p_discord,p_action,'committed',clock_timestamp()) RETURNING * INTO v_op;
    RETURN jsonb_build_object('created',true,'operation',to_jsonb(v_op),'noop',true);
  END IF;
  IF p_action='replace' THEN
    v_new:=p_player || '/' || CASE WHEN p_slot='emblem' THEN '' ELSE p_slot || '/' END || p_id::text || '.webp';
    IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id=v_bucket AND name=v_new) OR
       EXISTS (SELECT 1 FROM public.il_player_image_cleanup WHERE bucket=v_bucket AND image_path=v_new) OR
       (v_bucket='player-emblems' AND EXISTS (SELECT 1 FROM public.player_emblems WHERE image_path=v_new)) OR
       (v_bucket='player-profile-images' AND EXISTS (SELECT 1 FROM public.il_player_profile_images WHERE image_path=v_new)) THEN
      RAISE EXCEPTION 'Image path already used';
    END IF;
  END IF;
  INSERT INTO public.il_player_image_operations(id,player_id,slot,actor_kind,actor_user_id,actor_discord_id,action,old_path,new_path)
    VALUES(p_id,p_player,p_slot,p_kind,p_user,p_discord,p_action,v_old,v_new) RETURNING * INTO v_op;
  RETURN jsonb_build_object('created',true,'operation',to_jsonb(v_op));
END;
$$;

-- Only call abort after upload is conclusively settled (or never started).
-- A timeout / unknown remote outcome MUST leave pending, never auto-abort.
-- Admin recovery may abort another actor's pending op only after manual reconciliation.
CREATE FUNCTION public.il_player_image_resolve_v1(p_id uuid,p_resolution text,p_kind text,p_user uuid,p_discord text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_op public.il_player_image_operations%ROWTYPE;
  v_current text;
  v_cleanup text;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR p_resolution IS NULL OR p_resolution NOT IN ('commit','abort') THEN RAISE EXCEPTION 'Invalid resolution'; END IF;
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id;
  PERFORM public.il_player_image_actor_v1(v_op.player_id,p_kind,p_user,p_discord);
  PERFORM pg_advisory_xact_lock(hashtextextended('il_player_image:' || v_op.player_id || ':' || v_op.slot,0));
  SELECT * INTO STRICT v_op FROM public.il_player_image_operations WHERE id=p_id FOR UPDATE;
  IF (v_op.actor_kind,v_op.actor_user_id,v_op.actor_discord_id) IS DISTINCT FROM (p_kind,p_user,p_discord)
    AND NOT (p_kind='admin' AND p_resolution='abort') THEN RAISE EXCEPTION 'Operation actor changed'; END IF;
  IF v_op.state<>'pending' THEN RETURN to_jsonb(v_op); END IF;
  IF p_resolution='abort' THEN
    v_cleanup:=v_op.new_path;
  ELSE
    IF v_op.slot='emblem' THEN
      SELECT image_path INTO v_current FROM public.player_emblems WHERE player_id=v_op.player_id;
    ELSE
      SELECT image_path INTO v_current FROM public.il_player_profile_images WHERE player_id=v_op.player_id AND slot=v_op.slot;
    END IF;
    IF v_current IS DISTINCT FROM v_op.old_path THEN RAISE EXCEPTION 'Current image changed'; END IF;
    IF v_op.action='replace' AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id=v_op.bucket AND name=v_op.new_path) THEN
      RAISE EXCEPTION 'Uploaded object not visible';
    END IF;
    IF v_op.slot='emblem' THEN
      IF v_op.action='replace' THEN
        INSERT INTO public.player_emblems(player_id,image_path,updated_at) VALUES(v_op.player_id,v_op.new_path,now())
          ON CONFLICT(player_id) DO UPDATE SET image_path=excluded.image_path,updated_at=excluded.updated_at;
      ELSE DELETE FROM public.player_emblems WHERE player_id=v_op.player_id; END IF;
    ELSE
      IF v_op.action='replace' THEN
        INSERT INTO public.il_player_profile_images(player_id,slot,image_path,updated_at) VALUES(v_op.player_id,v_op.slot,v_op.new_path,now())
          ON CONFLICT(player_id,slot) DO UPDATE SET image_path=excluded.image_path,updated_at=excluded.updated_at;
      ELSE DELETE FROM public.il_player_profile_images WHERE player_id=v_op.player_id AND slot=v_op.slot; END IF;
    END IF;
    v_cleanup:=v_op.old_path;
  END IF;
  UPDATE public.il_player_image_operations SET state=CASE WHEN p_resolution='commit' THEN 'committed' ELSE 'aborted' END,
    resolved_at=clock_timestamp() WHERE id=p_id RETURNING * INTO v_op;
  IF v_cleanup IS NOT NULL THEN
    INSERT INTO public.il_player_image_cleanup(bucket,image_path,operation_id) VALUES(v_op.bucket,v_cleanup,v_op.id);
  END IF;
  RETURN to_jsonb(v_op);
END;
$$;

-- Retired paths are never reused. Duplicate workers may remove the same retired
-- path; no path can return to a current slot via the RPCs. No SQL file deletion.
CREATE FUNCTION public.il_player_image_cleanup_candidates_v1()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at,q.bucket,q.image_path),'[]'::jsonb) FROM (
    SELECT c.bucket,c.image_path,c.created_at FROM public.il_player_image_cleanup c
    JOIN public.il_player_image_operations o ON o.id=c.operation_id
    WHERE c.cleaned_at IS NULL AND c.bucket=o.bucket
      AND ((o.state='committed' AND c.image_path=o.old_path) OR (o.state='aborted' AND c.image_path=o.new_path))
      AND NOT EXISTS (SELECT 1 FROM public.player_emblems e WHERE c.bucket='player-emblems' AND e.image_path=c.image_path)
      AND NOT EXISTS (SELECT 1 FROM public.il_player_profile_images i WHERE c.bucket='player-profile-images' AND i.image_path=c.image_path)
      AND NOT EXISTS (SELECT 1 FROM public.il_player_image_operations p WHERE p.bucket=c.bucket AND p.state='pending' AND c.image_path IN (p.old_path,p.new_path))
    ORDER BY c.created_at,c.bucket,c.image_path LIMIT 10
  ) q;
$$;
CREATE FUNCTION public.il_player_image_cleanup_ack_v1(p_bucket text,p_path text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id=p_bucket AND name=p_path) OR
    EXISTS (SELECT 1 FROM public.player_emblems WHERE p_bucket='player-emblems' AND image_path=p_path) OR
    EXISTS (SELECT 1 FROM public.il_player_profile_images WHERE p_bucket='player-profile-images' AND image_path=p_path) OR
    EXISTS (SELECT 1 FROM public.il_player_image_operations WHERE bucket=p_bucket AND state='pending' AND p_path IN (old_path,new_path)) THEN
    RETURN false;
  END IF;
  UPDATE public.il_player_image_cleanup c SET cleaned_at=coalesce(c.cleaned_at,clock_timestamp())
    FROM public.il_player_image_operations o WHERE c.bucket=p_bucket AND c.image_path=p_path AND o.id=c.operation_id AND c.bucket=o.bucket
      AND ((o.state='committed' AND c.image_path=o.old_path) OR (o.state='aborted' AND c.image_path=o.new_path));
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text), public.il_player_image_resolve_v1(uuid,text,text,uuid,text), public.il_player_image_cleanup_candidates_v1(), public.il_player_image_cleanup_ack_v1(text,text) FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.il_player_image_begin_v1(uuid,text,text,text,text,uuid,text), public.il_player_image_resolve_v1(uuid,text,text,uuid,text), public.il_player_image_cleanup_candidates_v1(), public.il_player_image_cleanup_ack_v1(text,text) TO service_role;

DO $postflight$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['il_player_profile_images','il_player_image_operations','il_player_image_cleanup'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass('public.'||t) AND relrowsecurity AND relforcerowsecurity AND relowner='postgres'::regrole) OR
      EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t) OR
      EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) AS r(role_name)
        WHERE has_any_column_privilege(r.role_name,'public.'||t,'INSERT,UPDATE,REFERENCES') OR has_table_privilege(r.role_name,'public.'||t,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')) OR
      EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS r(role_name) WHERE has_any_column_privilege(r.role_name,'public.'||t,'SELECT')) OR
      NOT has_table_privilege('service_role','public.'||t,'SELECT') THEN RAISE EXCEPTION 'Image table ACL mismatch: %',t; END IF;
  END LOOP;
  IF has_any_column_privilege('service_role','public.player_emblems','INSERT,UPDATE,REFERENCES') OR
     has_table_privilege('service_role','public.player_emblems','DELETE,TRUNCATE,TRIGGER,MAINTAIN') OR
     NOT has_table_privilege('service_role','public.player_emblems','SELECT') OR
     EXISTS (SELECT 1 FROM public.il_player_profile_images) OR EXISTS (SELECT 1 FROM public.il_player_image_operations) OR EXISTS (SELECT 1 FROM public.il_player_image_cleanup) THEN
    RAISE EXCEPTION 'Image fence or empty state mismatch';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN
    ('il_player_image_actor_v1','il_player_image_begin_v1','il_player_image_resolve_v1','il_player_image_cleanup_candidates_v1','il_player_image_cleanup_ack_v1')
    AND p.proowner='postgres'::regrole AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']
    AND p.prosecdef=(p.proname<>'il_player_image_actor_v1')
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT has_function_privilege('supabase_auth_admin',p.oid,'EXECUTE')
    AND has_function_privilege('service_role',p.oid,'EXECUTE')=(p.proname<>'il_player_image_actor_v1')
    AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')) <> 5 THEN
    RAISE EXCEPTION 'Image RPC ACL mismatch';
  END IF;
END;
$postflight$;
ROLLBACK;
