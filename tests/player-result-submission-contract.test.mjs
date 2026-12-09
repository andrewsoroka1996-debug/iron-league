import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
const read = name => readFileSync(join(process.cwd(),name),'utf8');
test('server checks owner and admission before parsing/uploading result',()=>{
 const source=read('app/api/player-account/result-submissions/route.ts');
 assert.match(source,/checkPlayerOwnershipForRequest\(request,playerId\)/);
 const post=source.slice(source.indexOf('export async function POST'));
 assert.ok(post.indexOf('access.decision')<post.indexOf('await readAccountForm(request,RESULT_V2_MAX_BODY)'));
 assert.ok(post.indexOf('const release=acquire')<post.indexOf('await readAccountForm'));
 assert.match(post,/parseResultV2Form/);assert.match(post,/dispatchOwnerResultV2/);
 assert.doesNotMatch(source,/supabaseAdmin|submit_player_result_requests/);
});
test('server validates each screenshot before reserve/upload; no destructive cleanup on unknown result',()=>{
 const service=read('lib/player-result-request-v2.mjs');
 assert.ok(service.indexOf('await deps.optimize')<service.indexOf('await deps.reserve'));
 assert.ok(service.indexOf('await deps.reserve')<service.indexOf('await deps.upload'));
 assert.doesNotMatch(service,/\.remove\(|await cleanup\(/);
});
test('legacy test-only SQL stays unchanged; v2 functions remain revoked until approval',()=>{
 const source=read('sql/TEST_ONLY_PLAYER_RESULT_SUBMISSIONS.sql');
 assert.match(source,/REVOKE ALL ON FUNCTION public\.submit_player_result_requests\(uuid,text,jsonb\) FROM PUBLIC, anon, authenticated/);
 assert.match(source,/GRANT EXECUTE ON FUNCTION public\.submit_player_result_requests\(uuid,text,jsonb\) TO service_role/);
 assert.match(source,/FOR UPDATE/);assert.match(source,/m\.id::text = v_match_id/);assert.match(source,/auth\.identities i/);
 const v2=read('sql/REVIEW-ONLY-player-results-phase7a-forward.sql');assert.match(v2,/FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin/);assert.doesNotMatch(v2,/GRANT EXECUTE/i);
});
test('only verified cabinet mounts new form; old profile links to cabinet without old writer',()=>{
 const panel=read('components/player-account/PlayerAccountPanel.tsx'),owner=read('lib/player-account-ownership-server.ts');
 assert.doesNotMatch(panel,/<PlayerResultSubmissionForm|setIsOwner/);assert.match(panel,/href="\/account#cabinet-section-matches"/);
 assert.match(owner,/authUserId: authData\.user\.id/);
 assert.match(read('components/player-account/PlayerCabinetMatches.tsx'),/!resultsOnly&&resultPlayerId&&nickname&&<PlayerResultV2/);
 assert.match(read('app/account/page.tsx'),/resultsEnabled=\{resultV2Enabled\(process.env\)\}/);
});
