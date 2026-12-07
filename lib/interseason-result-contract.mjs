import { interseasonWriteEnabled } from './interseason-write-gate.mjs';

// Separate opt-in: publishing the draw must never enable result mutations.
export function interseasonResultsEnabled(env) {
  return interseasonWriteEnabled(env) && env?.IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED === 'true';
}
const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
const player = x => typeof x === 'string' && x.length >= 1 && x.length <= 128 && x === x.trim();
export function parseInterseasonResultRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body');
  const { slug, expectedRevision, command } = body;
  if (typeof slug !== 'string' || slug.length < 3 || slug.length > 90 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      !integer(expectedRevision, 0, 2147483646) || !command || typeof command !== 'object' || Array.isArray(command)) throw new Error('Invalid request');
  const { kind, tieKey, legNumber, playerA, playerB, goalsA, goalsB } = command;
  // Tie-break rules not approved yet. Tied results can be saved; no winner is invented.
  if (kind !== 'approve-game' || typeof tieKey !== 'string' || !/^[ULG][1-9]\d?-[1-9]\d?$/.test(tieKey) ||
      !integer(legNumber, 1, 2) || !player(playerA) || !player(playerB) || playerA === playerB ||
      !integer(goalsA, 0, 99) || !integer(goalsB, 0, 99)) throw new Error('Invalid command');
  // Explicit projection: never trust client plan, identity, password or graph.
  return { slug, expectedRevision, command: { kind, tieKey, legNumber, playerA, playerB, goalsA, goalsB } };
}
