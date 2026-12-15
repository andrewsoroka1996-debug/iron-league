-- REVIEW ONLY: append inside the R2 migration transaction AFTER its schema changes.
-- This file alone is deliberately not executable. No production access granted.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: inventory is not a complete erasure migration'; END $review$;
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
ROLLBACK;
