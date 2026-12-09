/**
 * Phase 3B: pure server publication contract. NEVER persist user-supplied graph.
 * Construct all ties only from the trusted Phase 1 bracket engine, after validating
 * every identity against the current unified player directory.
 */
import { restoreDrawDraft, prepareBracketPreview } from './interseason-draw-editor.mjs';

function requireThat(value, message) {
  if (!value) throw new Error(`Interseason publish: ${message}`);
}
function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function prepareInterseasonPublication(input, directory) {
  requireThat(plainObject(input), 'payload must be an object');
  requireThat(input.schemaVersion === 1, 'unsupported publication version');
  requireThat(typeof input.slug === 'string' && input.slug.length >= 3 && input.slug.length <= 90 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug), 'invalid slug');
  requireThat(!['iron-national-cup','iron-trend-cup'].includes(input.slug), 'slug reserved for historical archive');
  requireThat(typeof input.title === 'string' && input.title === input.title.trim() &&
    Array.from(input.title).length >= 3 && Array.from(input.title).length <= 150 &&
    !/[\x00-\x1f\x7f]/.test(input.title), 'invalid title');
  requireThat(Array.isArray(directory) && directory.length > 0, 'catalog is unavailable');

  const catalog = new Map();
  const aliases = new Set();
  for (const row of directory) {
    requireThat(plainObject(row) && typeof row.id === 'string' &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.id) && row.id.length <= 128 &&
      typeof row.nickname === 'string' && row.nickname.trim() === row.nickname &&
      row.nickname.length >= 1 && row.nickname.length <= 128, 'invalid catalog entry');
    const lower = row.id.toLowerCase();
    requireThat(!catalog.has(row.id) && !aliases.has(lower), 'duplicate catalog IDs');
    catalog.set(row.id, row.nickname);
    aliases.add(lower);
  }

  const draft = restoreDrawDraft(input.draft, [...catalog.keys()]);
  const { bracket } = prepareBracketPreview(draft);
  const usedIds = new Set(bracket.participantIds);
  requireThat(usedIds.size === draft.format && draft.rosterIds.length === draft.format &&
    draft.rosterIds.every((id) => usedIds.has(id)), 'roster and bracket participants differ');
  requireThat(bracket.nodes.length === 127, 'unexpected bracket node count');

  // Slot order is the actual manual draw position, not the order of roster selection.
  const positionedIds = draft.pairs.flatMap(({ a, b }) => b === null ? [a] : [a, b]);
  requireThat(positionedIds.length === draft.format && positionedIds.every((id) => catalog.has(id)),
    'invalid positioned player IDs');
  const participants = positionedIds.map((player_id, index) => ({
    player_id,
    initial_slot: index + 1,
    display_name_snapshot: catalog.get(player_id),
  }));
  const source = (entry, prefix) => ({
    [`source_${prefix}_kind`]: entry.kind,
    [`source_${prefix}_player_id`]: entry.kind === 'seed' ? entry.playerId : null,
    [`source_${prefix}_tie_key`]: entry.kind === 'winner' || entry.kind === 'loser' ? entry.tieId : null,
  });
  const ties = bracket.nodes.map((node) => ({
    tie_key: node.id,
    bracket: node.bracket,
    round_no: node.round,
    position_no: node.index,
    legs_required: node.legs,
    ...source(node.sourceA, 'a'),
    ...source(node.sourceB, 'b'),
    special: node.special,
  }));
  const realOpeners = ties.filter((tie) => tie.bracket === 'U' && tie.round_no === 1 &&
    tie.source_a_kind === 'seed' && tie.source_b_kind === 'seed');
  requireThat(realOpeners.length === draft.format - 32, 'incorrect starting matches');
  return { schema_version: 1, slug: input.slug, title: input.title,
    participant_count: draft.format, participants, ties };
}
