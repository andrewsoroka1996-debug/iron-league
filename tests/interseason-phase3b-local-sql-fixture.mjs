/**
 * Prints a LOCAL-ONLY SQL integration fixture to stdout. No database connection.
 * Usage: node tests/interseason-phase3b-local-sql-fixture.mjs > $env:TEMP\il-phase3b-smoke.sql
 * Run with psql -f against the isolated PG database ONLY.
 */
import { prepareInterseasonPublication } from '../lib/interseason-publish-draw.mjs';
import { createDrawDraft, lockDrawRoster, selectRosterPlayer, assignDrawPair } from '../lib/interseason-draw-editor.mjs';
const catalog=Array.from({length:64},(_,i)=>({id:`smoke-${i+1}`,nickname:`Smoke player ${i+1}`}));
const ids=catalog.map(p=>p.id);
const payload=(format)=>{
  let draft=createDrawDraft(format);
  for(const id of ids.slice(0,format)) draft=selectRosterPlayer(draft,id,ids);
  draft=lockDrawRoster(draft,ids);
  let k=0;
  for(let i=0;i<32;i++) {
    const a=ids[k++],b=format===48 && i%2===0?null:ids[k++];
    draft=assignDrawPair(draft,i,a,b);
  }
  return prepareInterseasonPublication({schemaVersion:1,slug:`il-phase3b-smoke-${format}`,title:`Phase 3B Smoke ${format}`,draft:{schemaVersion:1,...draft}},catalog);
};
const p48=JSON.stringify(payload(48)).replaceAll("'","''");
const p64=JSON.stringify(payload(64)).replaceAll("'","''");
console.log(`-- PHASE 3B LOCAL SMOKE; run ONLY in il_interseason_phase3a_test_20261207 / 127.0.0.1:55432.
DO $guard$
BEGIN
  IF current_database() <> 'il_interseason_phase3a_test_20261207'
     OR inet_server_port() IS DISTINCT FROM 55432 THEN
    RAISE EXCEPTION 'STOP: Wrong local test database';
  END IF;
END
$guard$;
BEGIN;
DO $test$
DECLARE
  p48 jsonb := '${p48}'::jsonb;
  p64 jsonb := '${p64}'::jsonb;
  id48 uuid;
  id64 uuid;
BEGIN
  id48 := public.il_interseason_publish_draw_v1(p48);
  id64 := public.il_interseason_publish_draw_v1(p64);
  IF (SELECT count(*) FROM public.il_interseason_tournaments WHERE id IN (id48,id64)) <> 2 THEN
    RAISE EXCEPTION 'FAIL: Tournament rows';
  END IF;
  IF (SELECT count(*) FROM public.il_interseason_ties WHERE tournament_id=id48) <> 127 OR
     (SELECT count(*) FROM public.il_interseason_ties WHERE tournament_id=id64) <> 127 THEN
    RAISE EXCEPTION 'FAIL: 127 bracket ties';
  END IF;
  IF (SELECT count(*) FROM public.il_interseason_games WHERE tournament_id=id48) <> 32 OR
     (SELECT count(*) FROM public.il_interseason_games WHERE tournament_id=id64) <> 64 THEN
    RAISE EXCEPTION 'FAIL: Initial individual games';
  END IF;
  IF (SELECT count(*) FROM public.il_interseason_participants WHERE tournament_id=id48) <> 48 OR
     (SELECT count(*) FROM public.il_interseason_participants WHERE tournament_id=id64) <> 64 THEN
    RAISE EXCEPTION 'FAIL: Initial participants';
  END IF;
  IF (SELECT count(*) FROM public.il_interseason_audit_events WHERE tournament_id IN (id48,id64)) <> 2 THEN
    RAISE EXCEPTION 'FAIL: Audit trail';
  END IF;
  -- Realize deferred foreign keys within this rollback-only test transaction.
  SET CONSTRAINTS ALL IMMEDIATE;
  RAISE NOTICE 'PASS: 48 & 64 events; 127 ties each; 32/64 individual opener games; audit; FK';
  BEGIN
    PERFORM public.il_interseason_publish_draw_v1(p48);
    RAISE EXCEPTION 'FAIL: Duplicate publication accepted';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'PASS: Duplicate event rejected';
  END;
  BEGIN
    PERFORM public.il_interseason_publish_draw_v1('{"schema_version":1,"participant_count":32,"slug":"bad-32","title":"Bad 32","participants":[],"ties":[]}'::jsonb);
    RAISE EXCEPTION 'FAIL: Invalid 32-player event accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE NOTICE 'PASS: 32-player publication rejected';
  END;
END
$test$;
ROLLBACK;
SELECT count(*) AS persisted_test_tournaments
FROM public.il_interseason_tournaments
WHERE slug IN ('il-phase3b-smoke-48','il-phase3b-smoke-64');`);
