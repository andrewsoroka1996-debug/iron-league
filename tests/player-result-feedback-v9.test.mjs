import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateResultSubmissionItems, validateScreenshotAbsenceReason } from '../lib/player-result-submission-policy.ts';

const item = (reason) => ({ match_id:'iltest-s4-div-16', home_goals:1, away_goals:3, no_screenshot_reason:reason });

test('missing-screenshot reason rejects random one-word text and repeated words', () => {
  for (const text of ['efgergewhrthjjrjyjkjy', 'abcd abcd abcd abcd', '12345678901234567890', 'ааааааааааааааааааа']) {
    assert.equal(validateResultSubmissionItems([item(text)]).ok, false, text);
  }
});

test('ordinary Ukrainian and English explanations are accepted', () => {
  for (const text of ['Скріншот не зберігся через збій гри.', 'Не зміг зробити скріншот після завершення матчу.', 'The screenshot was lost when the game crashed.']) {
    assert.equal(validateScreenshotAbsenceReason(text), null, text);
    assert.equal(validateResultSubmissionItems([item(text)]).ok, true, text);
  }
});

test('no-screenshot reason has bounded length, but screenshot-only submission remains valid', () => {
  assert.match(validateScreenshotAbsenceReason(''), /12 до 1000/);
  assert.match(validateScreenshotAbsenceReason('x'.repeat(1001)), /12 до 1000/);
  assert.equal(validateResultSubmissionItems([item(null)]).ok, true);
});

test('owned result GET is retired; history/evidence require verified owner in POST and SQL',()=>{
 const route=readFileSync(join(process.cwd(),'app/api/player-account/result-submissions/route.ts'),'utf8');
 assert.match(route,/export async function GET\(\)\{return reply\(\{error:'Недоступно'\},404\);\}/);
 assert.ok(route.indexOf('await checkPlayerOwnershipForRequest')<route.indexOf('await readAccountJson'));
 const sql=readFileSync(join(process.cwd(),'sql/REVIEW-ONLY-player-results-phase7b-forward.sql'),'utf8');
 assert.match(sql,/PERFORM public\.il_result_owner_v2\(p_player,p_user,p_discord\)/);
 assert.match(sql,/\(r.auth_user_id,r.player_id,r.discord_id\)=\(p_user,p_player,p_discord\)/);
});
test('player UI displays decision reason and validates no-evidence explanation on the client',()=>{
 const code=readFileSync(join(process.cwd(),'components/player-account/PlayerResultV2.tsx'),'utf8');
 assert.match(code,/item.decisionReason/);assert.match(code,/Причина рішення/);assert.match(code,/validResultReason\(e.reason.trim\(\)\)/);
});
