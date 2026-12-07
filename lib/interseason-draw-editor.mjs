/**
 * Pure client-side draft editor for Iron League interseason brackets.
 * No writes, no auth, no SQL, no storage. Must not be treated as a published draw.
 * The source of truth for a final preview is the Phase 1 bracket engine.
 */
import { buildInterseasonBracket, evaluateInterseasonBracket } from './interseason-double-elimination.mjs';

const FORMATS = new Set([48, 64]);
const PAIR_COUNT = 32;

function check(condition, message) {
  if (!condition) throw new Error(`Міжсезонний редактор: ${message}`);
}

function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

export function isByePosition(format, zeroBasedIndex) {
  check(FORMATS.has(format), 'підтримується лише 48 або 64 учасники');
  check(Number.isInteger(zeroBasedIndex) && zeroBasedIndex >= 0 && zeroBasedIndex < PAIR_COUNT,
    'неправильний номер пари');
  return format === 48 && zeroBasedIndex % 2 === 0;
}

export function createDrawDraft(format) {
  check(FORMATS.has(format), 'підтримується лише 48 або 64 учасники');
  return {
    format,
    rosterIds: [],
    rosterLocked: false,
    pairs: Array.from({ length: PAIR_COUNT }, () => ({ a: null, b: null })),
  };
}

function ensureDraft(draft) {
  check(draft && FORMATS.has(draft.format) && Array.isArray(draft.rosterIds)
    && typeof draft.rosterLocked === 'boolean' && Array.isArray(draft.pairs)
    && draft.pairs.length === PAIR_COUNT, 'некоректна чернетка');
}

export function selectRosterPlayer(draft, playerId, catalogIds) {
  ensureDraft(draft);
  check(!draft.rosterLocked, 'список уже підтверджено');
  check(validId(playerId) && Array.isArray(catalogIds) && catalogIds.includes(playerId),
    'гравця немає в каталозі');
  const has = draft.rosterIds.includes(playerId);
  const next = has ? draft.rosterIds.filter((id) => id !== playerId) : [...draft.rosterIds, playerId];
  check(next.length <= draft.format, `не можна вибрати понад ${draft.format} учасників`);
  return { ...draft, rosterIds: next };
}

export function lockDrawRoster(draft, catalogIds) {
  ensureDraft(draft);
  check(!draft.rosterLocked, 'список уже підтверджено');
  check(draft.rosterIds.length === draft.format, `потрібно рівно ${draft.format} гравців`);
  check(new Set(draft.rosterIds).size === draft.format, 'повтор гравця у списку');
  check(Array.isArray(catalogIds) && draft.rosterIds.every((id) => catalogIds.includes(id)),
    'у списку є гравець поза каталогом');
  return { ...draft, rosterLocked: true };
}

export function pairIsComplete(draft, zeroBasedIndex) {
  ensureDraft(draft);
  const pair = draft.pairs[zeroBasedIndex];
  return Boolean(pair && validId(pair.a) && (isByePosition(draft.format, zeroBasedIndex) || validId(pair.b)));
}

export function countCompletedPairs(draft) {
  ensureDraft(draft);
  return draft.pairs.filter((_, i) => pairIsComplete(draft, i)).length;
}

export function firstUnfilledPair(draft) {
  ensureDraft(draft);
  return draft.pairs.findIndex((_, i) => !pairIsComplete(draft, i));
}

export function getAvailablePlayerIds(draft, editingIndex = -1) {
  ensureDraft(draft);
  const used = new Set();
  draft.pairs.forEach((pair, i) => {
    if (i === editingIndex) return;
    if (pair.a !== null) used.add(pair.a);
    if (pair.b !== null) used.add(pair.b);
  });
  return draft.rosterIds.filter((id) => !used.has(id));
}

export function assignDrawPair(draft, index, playerA, playerB = null) {
  ensureDraft(draft);
  check(draft.rosterLocked, 'спочатку підтвердь список учасників');
  check(Number.isInteger(index) && index >= 0 && index < PAIR_COUNT, 'неправильний номер пари');
  const firstMissing = firstUnfilledPair(draft);
  check(pairIsComplete(draft, index) || index === firstMissing,
    'пари формуються по порядку, редагувати можна вже створені');
  const bye = isByePosition(draft.format, index);
  check(validId(playerA), 'перший гравець не вибраний');
  check(bye ? playerB === null : validId(playerB),
    bye ? 'непарна пара має містити BYE' : 'другий гравець не вибраний');
  check(bye || playerA !== playerB, 'гравець не може грати сам із собою');
  const available = getAvailablePlayerIds(draft, index);
  check(available.includes(playerA) && (bye || available.includes(playerB)),
    'гравець відсутній у списку або вже зайнятий в іншій парі');
  const pairs = draft.pairs.map((pair, i) => i === index ? { a: playerA, b: bye ? null : playerB } : pair);
  return { ...draft, pairs };
}

export function clearDrawPair(draft, index) {
  ensureDraft(draft);
  check(draft.rosterLocked, 'список ще не підтверджено');
  check(Number.isInteger(index) && index >= 0 && index < PAIR_COUNT, 'неправильний номер пари');
  const pairs = draft.pairs.map((pair, i) => i === index ? { a: null, b: null } : pair);
  return { ...draft, pairs };
}

export function prepareBracketPreview(draft) {
  ensureDraft(draft);
  check(draft.rosterLocked, 'список ще не підтверджено');
  check(countCompletedPairs(draft) === PAIR_COUNT, 'не всі 32 пари сформовані');
  const pairs = draft.pairs.map((pair) => [pair.a, pair.b]);
  const bracket = buildInterseasonBracket({ participantCount: draft.format, firstRoundPairs: pairs });
  const evaluated = evaluateInterseasonBracket(bracket);
  return { bracket, evaluated };
}

// Explicit export instead of implicit JSON persistence; import is deliberately not implemented.
// No browser-side storage or publishing occurs in this phase.
export function getDrawSummary(draft) {
  ensureDraft(draft);
  const count = countCompletedPairs(draft);
  return {
    format: draft.format,
    roster: draft.rosterIds.length,
    pairCount: count,
    remainingPairCount: PAIR_COUNT - count,
    readyForPreview: draft.rosterLocked && count === PAIR_COUNT,
    byes: draft.format === 48 ? 16 : 0,
  };
}

/** Safely restore an editor snapshot (never executes source or changes server state). */
export function restoreDrawDraft(input, catalogIds) {
  check(input && typeof input === 'object' && input.schemaVersion === 1,
    'невідома версія файлу чернетки');
  check(FORMATS.has(input.format), 'непідтримуваний формат');
  check(Array.isArray(catalogIds) && new Set(catalogIds).size === catalogIds.length,
    'некоректний каталог гравців');
  check(Array.isArray(input.rosterIds) && input.rosterIds.length <= input.format,
    'некоректний список учасників');
  check(input.rosterIds.every((id) => validId(id) && catalogIds.includes(id)),
    'невідомий учасник в архіві');
  check(new Set(input.rosterIds).size === input.rosterIds.length,
    'гравець двічі в списку');
  check(typeof input.rosterLocked === 'boolean', 'некоректний статус списку');
  if (input.rosterLocked) check(input.rosterIds.length === input.format,
    'неповний підтверджений список');
  check(Array.isArray(input.pairs) && input.pairs.length === PAIR_COUNT,
    'неправильна кількість пар');
  const used = new Set();
  const pairs = input.pairs.map((pair, index) => {
    check(pair && typeof pair === 'object' && !Array.isArray(pair),
      `неправильна пара №${index + 1}`);
    const { a, b } = pair;
    const bye = isByePosition(input.format, index);
    if (a === null && b === null) return { a: null, b: null };
    check(input.rosterLocked, 'список не підтверджено, але пари вже сформовані');
    check(validId(a) && (bye ? b === null : validId(b)),
      `неповна або неправильна пара №${index + 1}`);
    check(bye || a !== b, 'той самий гравець двічі в парі');
    for (const id of [a, b]) {
      if (id === null) continue;
      check(input.rosterIds.includes(id), `сторонній гравець у парі №${index + 1}`);
      check(!used.has(id), `дубль гравця у парі №${index + 1}`);
      used.add(id);
    }
    return { a, b };
  });
  return {
    format: input.format,
    rosterIds: [...input.rosterIds],
    rosterLocked: input.rosterLocked,
    pairs,
  };
}
