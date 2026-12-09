import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const api=read('app/api/admin/player-result-submissions/route.ts'),sql=read('sql/REVIEW-ONLY-player-results-phase7b-forward.sql'),ui=read('components/admin/PlayerResultReviewPanel.tsx'),server=read('lib/player-result-v2-server.ts');
test('admin API is POST only, gated, verified Discord plus password before body or privileged import',()=>{
 assert.match(api,/export async function POST/);assert.doesNotMatch(api,/export async function GET/);
 assert.ok(api.indexOf('if(!resultV2Enabled')<api.indexOf('withPlayerAccountAdminDiscordGuard(request,async'));
 assert.ok(api.indexOf('adminPasswordMatches(decodeAdminImagePassword')<api.indexOf('await readAccountJson'));
 assert.ok(api.indexOf('await readAccountJson')<api.indexOf('await import('));assert.doesNotMatch(api,/supabaseAdmin|admin_decide_player_result_submission/);
});
test('SQL decision exact revision and source lock, official mutation and approval are one transaction; migration blocked',()=>{
 const decide=sql.split('CREATE FUNCTION public.il_result_request_decide_v2')[1];
 assert.ok(decide.indexOf('il_result_target_v2(r.target_key)')<decide.indexOf('FOR UPDATE'));
 assert.match(decide,/r.state IS DISTINCT FROM/);assert.match(decide,/r.generation,r.player_a,r.player_b/);
 assert.ok(decide.indexOf("SET state='approved'")<decide.indexOf('UPDATE public.matches'));
 assert.ok(decide.indexOf("SET state='approved'")<decide.indexOf('v_revision:=public.il_interseason_approve_result_v1'));
 assert.match(decide,/m.status='scheduled'/);assert.match(decide,/FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin/);assert.match(sql,/ROLLBACK;\s*$/);assert.doesNotMatch(sql,/\bCOMMIT;/i);
});
test('private screenshot signed server-side on exact revision, password never in URL, reason and confirmation required',()=>{
 assert.match(server,/createSignedUrl\(path,120\)/);assert.match(server,/row\.evidence_path!==path/);assert.match(server,/evidence_ready!==true/);
 assert.match(api,/markPrivateSessionResponse/);assert.match(ui,/type="password"/);assert.match(ui,/x-admin-password-encoded/);assert.match(ui,/validResultDecisionReason/);assert.match(ui,/window\.confirm/);assert.doesNotMatch(ui,/localStorage|sessionStorage/);
});
