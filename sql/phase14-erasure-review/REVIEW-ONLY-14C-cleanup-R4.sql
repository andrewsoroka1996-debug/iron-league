-- REVIEW ONLY. Append AFTER R2 and R3 definitions in the future combined migration.
-- Unconditional blocker; no grants; never execute this standalone.
BEGIN;
DO $review$ BEGIN RAISE EXCEPTION 'REVIEW ONLY: account erasure cleanup is not integrated'; END $review$;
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
ROLLBACK;
