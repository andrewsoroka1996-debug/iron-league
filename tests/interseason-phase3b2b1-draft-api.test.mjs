import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareInterseasonDraftSave,
  prepareInterseasonDraftLoaded,
  validInterseasonSlug,
} from '../lib/interseason-draft-api-contract.mjs';
import { createDrawDraft, lockDrawRoster, assignDrawPair } from '../lib/interseason-draw-editor.mjs';

const directory = Array.from({ length: 64 }, (_, i) => ({ id: `p-${i + 1}`, nickname: `Player ${i + 1}` }));
function doc(format, fill = false) {
  let draft = createDrawDraft(format);
  if (fill) {
    draft = { ...draft, rosterIds: directory.slice(0, format).map((p) => p.id) };
    draft = lockDrawRoster(draft, directory.map((p) => p.id));
    draft = assignDrawPair(draft, 0, directory[0].id, format === 48 ? null : directory[1].id);
  }
  return { schemaVersion: 1, ...draft };
}
function save(draft = doc(48), revision = 0) {
  return { schemaVersion: 1, action: 'save', slug: 'season-test', title: 'Test Tournament',
    draft, expectedRevision: revision, password: 'MUST NEVER LEAVE THE API',
    graph: { championId: 'forged' } };
}
function row(draft = doc(48), revision = 1) {
  return { slug: 'season-test', state: 'editing', title: 'Test Tournament',
    revision, participant_count: draft.format, draft_data: draft };
}
test('empty 48-player draft can be created; output canonical and strips malicious fields/password', () => {
  const result = prepareInterseasonDraftSave(save(), directory);
  assert.equal(result.expectedRevision, 0);
  assert.equal(result.draft.pairs.length, 32);
  assert.equal(result.draft.rosterIds.length, 0);
  assert.deepEqual(Object.keys(result).sort(), ['draft','expectedRevision','slug','title']);
  assert.deepEqual(Object.keys(result.draft).sort(), ['format','pairs','rosterIds','rosterLocked','schemaVersion']);
});
test('48 locked partial draw (BYE) is accepted and round-trips', () => {
  const draft = doc(48, true);
  const result = prepareInterseasonDraftSave(save(draft, 2), directory);
  assert.deepEqual(result.draft.pairs[0], { a: 'p-1', b: null });
  const loaded = prepareInterseasonDraftLoaded(row(result.draft, '3'), 'season-test', directory);
  assert.equal(loaded.revision, 3);
  assert.deepEqual(loaded.draft, result.draft);
});
test('64 locked partial draw is accepted', () => {
  const result = prepareInterseasonDraftSave(save(doc(64, true), 1), directory);
  assert.deepEqual(result.draft.pairs[0], { a: 'p-1', b: 'p-2' });
  assert.equal(result.draft.rosterIds.length, 64);
});
test('reject unknown and repeated player IDs', () => {
  const draft = doc(48, true);
  const foreign = structuredClone(draft);
  foreign.rosterIds[0] = 'foreign-id';
  assert.throws(() => prepareInterseasonDraftSave(save(foreign), directory));
  const repeated = structuredClone(draft);
  repeated.pairs[2] = { a: 'p-1', b: null };
  assert.throws(() => prepareInterseasonDraftSave(save(repeated), directory));
});
test('reject invalid BYE, wrong shapes, and bad schema version', () => {
  const invalidBye = doc(48, true);
  invalidBye.pairs[0].b = 'p-3';
  assert.throws(() => prepareInterseasonDraftSave(save(invalidBye), directory));
  assert.throws(() => prepareInterseasonDraftSave(save({ ...doc(48), format: 32 }), directory));
  assert.throws(() => prepareInterseasonDraftSave({ ...save(), schemaVersion: 2 }, directory));
});
test('invalid slug, title, revisions are denied', () => {
  assert.equal(validInterseasonSlug('ab'), false);
  assert.equal(validInterseasonSlug('round-64'), true);
  assert.equal(validInterseasonSlug('a--b'), false);
  assert.throws(() => prepareInterseasonDraftSave({ ...save(), slug: '../admin' }, directory));
  assert.throws(() => prepareInterseasonDraftSave({ ...save(), title: '  bad' }, directory));
  assert.throws(() => prepareInterseasonDraftSave(save(doc(48), -1), directory));
  assert.throws(() => prepareInterseasonDraftSave(save(doc(48), '0'), directory));
  assert.throws(() => prepareInterseasonDraftSave(save(doc(48), Number.MAX_SAFE_INTEGER + 1), directory));
});
test('catalog failures fail closed, including case-insensitive duplicates', () => {
  assert.throws(() => prepareInterseasonDraftSave(save(), []));
  assert.throws(() => prepareInterseasonDraftSave(save(), [directory[0], {...directory[0], id: 'P-1'}]));
  assert.throws(() => prepareInterseasonDraftSave(save(), [{ id: 'bad-id', nickname: '' }]));
});
test('load cannot silently trust corrupt, foreign, published, or mixed-format record', () => {
  assert.throws(() => prepareInterseasonDraftLoaded(row(doc(48)), 'wrong', directory));
  assert.throws(() => prepareInterseasonDraftLoaded({...row(doc(48)), state: 'published'}, 'season-test', directory));
  assert.throws(() => prepareInterseasonDraftLoaded({...row(doc(48)), participant_count: 64}, 'season-test', directory));
  assert.throws(() => prepareInterseasonDraftLoaded({...row(doc(48)), revision: 0}, 'season-test', directory));
  const foreign = doc(48, true);
  foreign.rosterIds[5] = 'foreign-id';
  assert.throws(() => prepareInterseasonDraftLoaded(row(foreign), 'season-test', directory));
});
