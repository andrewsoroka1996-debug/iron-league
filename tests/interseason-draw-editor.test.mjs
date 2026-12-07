import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assignDrawPair,
  clearDrawPair,
  countCompletedPairs,
  createDrawDraft,
  firstUnfilledPair,
  getAvailablePlayerIds,
  getDrawSummary,
  isByePosition,
  lockDrawRoster,
  prepareBracketPreview,
  restoreDrawDraft,
  selectRosterPlayer,
} from '../lib/interseason-draw-editor.mjs';

const catalogIds = Array.from({ length: 80 }, (_, i) => `player-${i + 1}`);
function populateRoster(format) {
  let draft = createDrawDraft(format);
  for (const id of catalogIds.slice(0, format)) draft = selectRosterPlayer(draft, id, catalogIds);
  return lockDrawRoster(draft, catalogIds);
}
function populatePairs(format) {
  let draft = populateRoster(format);
  let cursor = 0;
  for (let i = 0; i < 32; i++) {
    const first = draft.rosterIds[cursor++];
    const second = isByePosition(format, i) ? null : draft.rosterIds[cursor++];
    draft = assignDrawPair(draft, i, first, second);
  }
  assert.equal(cursor, format);
  return draft;
}

test('format is strictly 48 or 64 and initial draft has 32 empty pairs', () => {
  for (const n of [47, 49, 56, 63, 65]) assert.throws(() => createDrawDraft(n));
  for (const n of [48, 64]) {
    const draft = createDrawDraft(n);
    assert.equal(draft.pairs.length, 32);
    assert.equal(countCompletedPairs(draft), 0);
    assert.equal(firstUnfilledPair(draft), 0);
  }
});

test('48: 16 odd pair slots have BYE, 16 even pair slots have two players', () => {
  const draft = populatePairs(48);
  assert.equal(countCompletedPairs(draft), 32);
  assert.equal(getAvailablePlayerIds(draft).length, 0);
  for (let i = 0; i < 32; i++) {
    assert.equal(draft.pairs[i].b === null, i % 2 === 0);
  }
  const { bracket, evaluated } = prepareBracketPreview(draft);
  const upper1 = evaluated.ties.filter((t) => t.bracket === 'U' && t.round === 1);
  const lower1 = evaluated.ties.filter((t) => t.bracket === 'L' && t.round === 1);
  assert.equal(upper1.filter((t) => t.status === 'bye').length, 16);
  assert.equal(upper1.filter((t) => t.status === 'ready').length, 16);
  assert.equal(lower1.length, 16);
  assert.ok(lower1.every((t) => t.status === 'waiting'));
  assert.equal(bracket.participantIds.length, 48);
});

test('64: 32 actual upper pairs, 16 real lower pairs ready when U1 has results', () => {
  const draft = populatePairs(64);
  const { evaluated } = prepareBracketPreview(draft);
  assert.equal(evaluated.ties.filter((t) => t.bracket === 'U' && t.round === 1 && t.status === 'ready').length, 32);
  assert.equal(evaluated.ties.filter((t) => t.bracket === 'U' && t.round === 1 && t.status === 'bye').length, 0);
  assert.equal(evaluated.ties.filter((t) => t.bracket === 'L' && t.round === 1).length, 16);
});

test('roster needs exact count, catalog membership and distinct IDs', () => {
  assert.throws(() => lockDrawRoster(createDrawDraft(48), catalogIds), /рівно 48/);
  assert.throws(() => selectRosterPlayer(createDrawDraft(48), 'outsider', catalogIds), /немає в каталозі/);
  const draft = populateRoster(48);
  assert.equal(draft.rosterLocked, true);
  assert.throws(() => selectRosterPlayer(draft, catalogIds[48], catalogIds), /підтверджено/);
});

test('cannot use the same player in two separate pairs or both slots', () => {
  let draft = populateRoster(64);
  draft = assignDrawPair(draft, 0, 'player-1', 'player-2');
  assert.throws(() => assignDrawPair(draft, 1, 'player-1', 'player-3'), /вже зайнятий/);
  assert.throws(() => assignDrawPair(draft, 1, 'player-3', 'player-3'), /сам із собою/);
  assert.equal(firstUnfilledPair(draft), 1);
});

test('draw must be assigned sequentially, but an earlier completed pair can be edited', () => {
  let draft = populateRoster(64);
  assert.throws(() => assignDrawPair(draft, 3, 'player-1', 'player-2'), /по порядку/);
  draft = assignDrawPair(draft, 0, 'player-1', 'player-2');
  draft = assignDrawPair(draft, 1, 'player-3', 'player-4');
  draft = assignDrawPair(draft, 0, 'player-1', 'player-5');
  assert.equal(draft.pairs[1].a, 'player-3');
  assert.ok(getAvailablePlayerIds(draft).includes('player-2'));
  assert.ok(!getAvailablePlayerIds(draft).includes('player-5'));
});

test('clearing a pair preserves other already-confirmed pairs', () => {
  let draft = populateRoster(64);
  draft = assignDrawPair(draft, 0, 'player-1', 'player-2');
  draft = assignDrawPair(draft, 1, 'player-3', 'player-4');
  draft = clearDrawPair(draft, 0);
  assert.equal(firstUnfilledPair(draft), 0);
  assert.equal(draft.pairs[1].a, 'player-3');
  assert.equal(getDrawSummary(draft).pairCount, 1);
});

test('48: BYE pair forbids second player and real pair requires second player', () => {
  let draft = populateRoster(48);
  assert.throws(() => assignDrawPair(draft, 0, 'player-1', 'player-2'), /BYE/);
  draft = assignDrawPair(draft, 0, 'player-1', null);
  assert.throws(() => assignDrawPair(draft, 1, 'player-2', null), /другий гравець/);
});

test('cannot preview an incomplete draw', () => {
  const draft = populateRoster(64);
  assert.throws(() => prepareBracketPreview(draft), /не всі 32/);
});

test('publication payload validation for complete 48 & 64 draws', () => {
  for (const n of [48, 64]) {
    const draft = populatePairs(n);
    const exported = JSON.parse(JSON.stringify({ schemaVersion: 1, ...draft }));
    const restored = restoreDrawDraft(exported, catalogIds);
    assert.deepEqual(restored, draft);
    assert.equal(prepareBracketPreview(restored).bracket.participantIds.length, n);
  }
});

test('validator preserves in-memory state with a cleared earlier pair', () => {
  let draft = populateRoster(64);
  draft = assignDrawPair(draft, 0, 'player-1', 'player-2');
  draft = assignDrawPair(draft, 1, 'player-3', 'player-4');
  draft = clearDrawPair(draft, 0);
  const restored = restoreDrawDraft(JSON.parse(JSON.stringify({ schemaVersion: 1, ...draft })), catalogIds);
  assert.deepEqual(restored, draft);
});

test('payload validation rejects duplicate player, foreign ID and unknown schema version', () => {
  const draft = populatePairs(48);
  const data = { schemaVersion: 1, ...draft };
  assert.throws(() => restoreDrawDraft({ ...data, schemaVersion: 2 }, catalogIds), /версія/);
  assert.throws(() => restoreDrawDraft({ ...data, rosterIds: ['unknown', ...data.rosterIds.slice(1)] }, catalogIds), /невідомий/);
  const duplicate = { ...data, pairs: data.pairs.map((pair) => ({ ...pair })) };
  duplicate.pairs[1].a = duplicate.pairs[0].a;
  assert.throws(() => restoreDrawDraft(duplicate, catalogIds), /дубль/);
});

test('payload validation rejects inappropriate BYE in 64 and filled pair before roster confirmation', () => {
  const draft = populatePairs(64);
  const broken = { schemaVersion: 1, ...draft, pairs: draft.pairs.map((p) => ({ ...p })) };
  broken.pairs[0].b = null;
  assert.throws(() => restoreDrawDraft(broken, catalogIds), /неповна/);
  const unconfirmed = { ...broken, rosterLocked: false };
  assert.throws(() => restoreDrawDraft(unconfirmed, catalogIds), /не підтверджено/);
});

test('zero database or network dependencies in standalone draft module', () => {
  const source = readFileSync(new URL('../lib/interseason-draw-editor.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(fetch|createClient|supabase|localStorage|sessionStorage)\s*\(/i);
});
