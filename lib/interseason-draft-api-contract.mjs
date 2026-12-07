/**
 * Phase 3B-2B1: pure, server-side draft transport contract.
 * No database, auth, fetch or environment access in this module.
 * All player identities are checked against the *current* merged directory.
 */
import { restoreDrawDraft } from './interseason-draw-editor.mjs';

function insist(condition, reason) {
  if (!condition) throw new Error(`Interseason draft API: ${reason}`);
}
function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function validInterseasonSlug(value) {
  return typeof value === 'string' && value.length >= 3 && value.length <= 90 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
function checkTitle(value) {
  insist(typeof value === 'string' && value.trim() === value &&
    value.length >= 3 && value.length <= 150 && !/[\x00-\x1f\x7f]/.test(value),
  'invalid title');
}
function directoryIds(directory) {
  insist(Array.isArray(directory) && directory.length > 0, 'player catalog unavailable');
  const ids = [];
  const seen = new Set();
  for (const entry of directory) {
    insist(object(entry) && typeof entry.id === 'string' &&
      entry.id.length >= 1 && entry.id.length <= 128 && entry.id.trim() === entry.id &&
      typeof entry.nickname === 'string' && entry.nickname.trim().length > 0,
    'invalid player catalog');
    const folded = entry.id.toLowerCase();
    insist(!seen.has(folded), 'duplicate player catalog IDs');
    seen.add(folded);
    ids.push(entry.id);
  }
  return ids;
}
function restoreCanonical(input, directory) {
  const restored = restoreDrawDraft(input, directoryIds(directory));
  const document = { schemaVersion: 1, ...restored };
  insist(Buffer.byteLength(JSON.stringify(document), 'utf8') <= 100000,
    'draft too large');
  return document;
}
function revisionNumber(input, allowZero) {
  // PostgREST may serialize a bigint as a number or as a decimal string.
  const value = typeof input === 'string' && /^\d+$/.test(input) ? Number(input) : input;
  insist(Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1),
    'invalid revision');
  return value;
}

/** Never forward the browser's extra fields or graph to Supabase. */
export function prepareInterseasonDraftSave(input, directory) {
  insist(object(input) && input.schemaVersion === 1 && input.action === 'save',
    'invalid save request');
  insist(validInterseasonSlug(input.slug), 'invalid slug');
  checkTitle(input.title);
  const revision = revisionNumber(input.expectedRevision, true);
  // Enforce strict browser revision type for writes, not a string coercion.
  insist(typeof input.expectedRevision === 'number', 'revision must be numeric');
  const document = restoreCanonical(input.draft, directory);
  return {
    slug: input.slug,
    title: input.title,
    draft: document,
    expectedRevision: revision,
  };
}

/** Fail closed if a saved draft cannot be reconciled with the live catalog. */
export function prepareInterseasonDraftLoaded(row, requestedSlug, directory) {
  insist(validInterseasonSlug(requestedSlug), 'invalid slug');
  insist(object(row) && row.slug === requestedSlug && row.state === 'editing',
    'not an editable draft');
  checkTitle(row.title);
  const revision = revisionNumber(row.revision, false);
  const document = restoreCanonical(row.draft_data, directory);
  insist(row.participant_count === document.format, 'format conflict');
  return {
    slug: row.slug,
    title: row.title,
    revision,
    draft: document,
  };
}
