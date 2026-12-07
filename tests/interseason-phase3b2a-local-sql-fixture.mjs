/** Generate reversible LOCAL-ONLY SQL integration test; no DB connection. */
const emptyPairs = () => Array.from({ length: 32 }, () => ({ a: null, b: null }));
const first = {
  schemaVersion: 1, format: 48, rosterIds: [], rosterLocked: false, pairs: emptyPairs(),
};
const changed = {
  ...first, rosterIds: ['fixture-player-a', 'fixture-player-b'],
};
const invalid = {
  ...changed, rosterLocked: true,
};
const second = {
  schemaVersion: 1, format: 64,
  rosterIds: Array.from({ length: 64 }, (_, i) => `fixture-player-${String(i + 1).padStart(2, '0')}`),
  rosterLocked: true,
  pairs: emptyPairs(),
};
second.pairs[0] = { a: second.rosterIds[0], b: second.rosterIds[1] };
function lit(value) {
  const content = JSON.stringify(value);
  if (content.includes('$fixture$')) throw new Error('Unexpected fixture delimiter');
  return `$fixture$${content}$fixture$::jsonb`;
}
console.log(`-- Generated local-only fixture, execute with psql -v ON_ERROR_STOP=1.
DO $guard$
BEGIN
 IF current_database() <> 'il_interseason_phase3a_test_20261207'
    OR inet_server_port() IS DISTINCT FROM 55432
    OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 THEN RAISE EXCEPTION 'STOP: Incorrect local test target'; END IF;
END $guard$;
BEGIN;
SET LOCAL ROLE service_role;
DO $test$
DECLARE v1 jsonb; v2 jsonb; v3 jsonb;
BEGIN
 v1 := public.il_interseason_save_draw_draft_v1('fixture-draft-48','Local draft 48',${lit(first)},0);
 IF (v1->>'revision')::integer <> 1 THEN RAISE EXCEPTION 'FAIL: new draft must start at revision 1'; END IF;
 v2 := public.il_interseason_save_draw_draft_v1('fixture-draft-48','Local draft 48 revised',${lit(changed)},1);
 IF (v2->>'revision')::integer <> 2 OR v1->>'draft_id' <> v2->>'draft_id'
 THEN RAISE EXCEPTION 'FAIL: revision and ID incorrect'; END IF;
 RAISE NOTICE 'PASS: Draft create, update and revision increment';
 BEGIN
   PERFORM public.il_interseason_save_draw_draft_v1('fixture-draft-48','Stale write',${lit(changed)},1);
   RAISE EXCEPTION 'FAIL: stale update accepted';
 EXCEPTION WHEN serialization_failure THEN
   RAISE NOTICE 'PASS: Stale revision rejected';
 END;
 BEGIN
   PERFORM public.il_interseason_save_draw_draft_v1('fixture-draft-48','Invalid locked roster',${lit(invalid)},2);
   RAISE EXCEPTION 'FAIL: invalid locked roster accepted';
 EXCEPTION WHEN invalid_parameter_value THEN
   RAISE NOTICE 'PASS: Invalid locked roster rejected';
 END;
 v3 := public.il_interseason_save_draw_draft_v1('fixture-draft-64','Local draft 64',${lit(second)},0);
 IF (v3->>'revision')::integer <> 1 THEN RAISE EXCEPTION 'FAIL: 64 draft not created'; END IF;
 RAISE NOTICE 'PASS: 64-player locked draft with partial pairing';
 IF (SELECT count(*) FROM public.il_interseason_draw_drafts WHERE slug LIKE 'fixture-draft-%') <> 2
 THEN RAISE EXCEPTION 'FAIL: two drafts expected'; END IF;
 IF (SELECT count(*) FROM public.il_interseason_tournaments WHERE slug LIKE 'fixture-draft-%') <> 0
 THEN RAISE EXCEPTION 'FAIL: drafts must not create active tournaments'; END IF;
 RAISE NOTICE 'PASS: Editing drafts cannot activate tournaments';
END $test$;
ROLLBACK;
SELECT count(*) AS persisted_test_drafts FROM public.il_interseason_draw_drafts WHERE slug LIKE 'fixture-draft-%';`);
