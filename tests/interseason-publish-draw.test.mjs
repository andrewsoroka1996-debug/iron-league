import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareInterseasonPublication } from '../lib/interseason-publish-draw.mjs';
import { createDrawDraft, selectRosterPlayer, lockDrawRoster, assignDrawPair } from '../lib/interseason-draw-editor.mjs';

const catalog = Array.from({length: 72}, (_, i) => ({id: `test-player-${i+1}`,nickname: `Test ${i+1}`}));
const catalogIds = catalog.map(p=>p.id);
function complete(format) {
  let draft = createDrawDraft(format);
  for (const id of catalogIds.slice(0,format)) draft = selectRosterPlayer(draft,id,catalogIds);
  draft = lockDrawRoster(draft,catalogIds);
  let next=0;
  for (let i=0;i<32;i++) {
    const a = catalogIds[next++];
    const b = format===48 && i%2===0 ? null : catalogIds[next++];
    draft = assignDrawPair(draft,i,a,b);
  }
  return {schemaVersion:1, ...draft};
}
function payload(format=48, changes={}) {
  return {schemaVersion:1, slug:`interseason-test-${format}`,title:'Interseason Test',draft:complete(format),...changes};
}

test('48: canonical engine graph, only 16 real U1 ties, 48 ordered participants', () => {
  const result=prepareInterseasonPublication(payload(48),catalog);
  assert.equal(result.participant_count,48);
  assert.equal(result.ties.length,127);
  assert.equal(result.participants.length,48);
  assert.deepEqual(result.participants.map(v=>v.initial_slot),Array.from({length:48},(_,i)=>i+1));
  assert.equal(result.ties.filter(n=>n.bracket==='U'&&n.round_no===1&&n.source_b_kind==='seed').length,16);
  assert.equal(result.ties.filter(n=>n.bracket==='U'&&n.round_no===1&&n.source_b_kind==='empty').length,16);
  assert.equal(result.ties.filter(n=>n.bracket==='G'&&n.special==='bracket-reset').length,1);
});
test('64: canonical graph and 32 real opening matches',()=>{
  const result=prepareInterseasonPublication(payload(64),catalog);
  assert.equal(result.participants.length,64);
  assert.equal(result.ties.filter(n=>n.bracket==='U'&&n.round_no===1&&n.source_b_kind==='seed').length,32);
  assert.equal(result.ties.filter(n=>n.legs_required===1).length,4);
});
test('server ignores forged client-provided nodes and champion',()=>{
  const input=payload(48,{nodes:[{tie_key:'U1-1',source_a_kind:'seed',source_a_player_id:'attacker'}],champion:'attacker'});
  const result=prepareInterseasonPublication(input,catalog);
  assert.equal(result.ties.length,127);
  assert.ok(!JSON.stringify(result).includes('attacker'));
});
test('draw roster must equal exactly the seeded participants',()=>{
  const input=payload(48);
  input.draft.rosterIds[0]='test-player-49';
  assert.throws(()=>prepareInterseasonPublication(input,catalog),/сторонній гравець|roster and bracket participants differ/);
});
test('unknown player is rejected',()=>{
  const input=payload(48);
  const filtered=catalog.filter((p)=>p.id!=='test-player-1');
  assert.throws(()=>prepareInterseasonPublication(input,filtered),/невідомий учасник/);
});
test('duplicate catalog IDs rejected before publishing',()=>{
  assert.throws(()=>prepareInterseasonPublication(payload(48),[...catalog,catalog[0]]),/duplicate catalog IDs/);
});
test('empty or broken catalog fails closed',()=>{
  assert.throws(()=>prepareInterseasonPublication(payload(48),[]),/catalog is unavailable/);
});
test('incomplete pair and unsanctioned BYE cannot publish',()=>{
  const input=payload(48);
  input.draft.pairs[1].b=null;
  assert.throws(()=>prepareInterseasonPublication(input,catalog));
});
test('invalid slug, title or contract version rejected',()=>{
  for (const overrides of [{slug:'My Event'},{title:' '},{schemaVersion:2}]) {
    assert.throws(()=>prepareInterseasonPublication(payload(48,overrides),catalog));
  }
});
test('each published node uses source references from the trusted engine',()=>{
  const result=prepareInterseasonPublication(payload(48),catalog);
  const u2=result.ties.find((n)=>n.tie_key==='U2-1');
  assert.deepEqual([u2.source_a_kind,u2.source_a_tie_key,u2.source_b_tie_key],['winner','U1-1','U1-2']);
  assert.equal(result.ties.find((n)=>n.tie_key==='G1-1').legs_required,1);
});
