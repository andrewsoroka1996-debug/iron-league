/** Phase 4B1: pure calculation, not an API or database writer.
 * Call only with a consistent, trusted server snapshot. Future RPC must lock
 * the tournament and compare its revision before applying this plan atomically.
 */
import { preparePublishedInterseasonView } from './interseason-public-bracket.mjs';

function requireThat(condition, message) {
  if (!condition) throw new Error(`Interseason result plan: ${message}`);
}
const playable = new Set(['ready', 'in-progress', 'tie-break-required', 'complete']);
const key = g => `${g.tie_key}:${g.leg_number}`;
export function expectedGames(view) {
  return view.nodes.filter(n => playable.has(n.status)).flatMap(n =>
    Array.from({length: n.legs}, (_, i) => ({
      tie_key: n.id, leg_number: i + 1,
      player_a_id: i === 0 ? n.playerA : n.playerB,
      player_b_id: i === 0 ? n.playerB : n.playerA,
      goals_a: null, goals_b: null, status: 'scheduled',
    })));
}
function assertCompleteSchedule(view, games) {
  const expected = [...expectedGames(view), ...games.filter(g => g.status === 'approved' && view.nodes.some(n => n.id === g.tie_key && n.status === 'disqualified'))];
  const actual = new Map(games.map(g => [key(g), g]));
  requireThat(expected.length === games.length && expected.every(g => actual.has(key(g))), 'incomplete schedule');
}
function score(n) { return Number.isInteger(n) && n >= 0 && n <= 99; }

/** Returns a proposed mutation only. No writes, no timestamps, no client graph.
 * Commands deliberately limited to approving a scheduled game or resolving an
 * already fully approved tied series. Rule/authorization for the latter is
 * required at the future API boundary. No result corrections in this phase.
 */
export function planInterseasonResult(snapshot, command) {
  requireThat(snapshot && snapshot.tournament?.kind === 'double_elimination' && snapshot.tournament.status === 'active', 'active double elimination required');
  const { tournament, participants, ties, games } = snapshot;
  requireThat(tournament.champion_player_id == null && tournament.finalist_player_id == null, 'active tournament has finalists');
  const before = preparePublishedInterseasonView(tournament, participants, ties, games);
  requireThat(!before.finished, 'tournament already finished');
  assertCompleteSchedule(before, games);
  requireThat(command && typeof command === 'object' && !Array.isArray(command), 'command required');
  const node = before.nodes.find(n => n.id === command.tieKey);
  requireThat(node, 'unknown tie');
  let gameUpdate = null;
  let tieUpdate = null;
  if (command.kind === 'approve-game') {
    requireThat(['ready', 'in-progress'].includes(node.status), 'tie not open');
    requireThat(command.legNumber === 1 || command.legNumber === 2, 'invalid leg');
    const game = games.find(g => g.tie_key === node.id && g.leg_number === command.legNumber);
    requireThat(game?.status === 'scheduled', 'game not scheduled');
    requireThat(game.player_a_id === command.playerA && game.player_b_id === command.playerB, 'stale command participants');
    requireThat(score(command.goalsA) && score(command.goalsB), 'invalid score');
    gameUpdate = { tie_key: game.tie_key, leg_number: game.leg_number,
      player_a_id: game.player_a_id, player_b_id: game.player_b_id,
      goals_a: command.goalsA, goals_b: command.goalsB, status: 'approved' };
  } else if (command.kind === 'resolve-tie') {
    requireThat(node.status === 'tie-break-required', 'tie does not require resolution');
    requireThat(command.playerA === node.playerA && command.playerB === node.playerB, 'stale command participants');
    requireThat(command.winnerId === node.playerA || command.winnerId === node.playerB, 'invalid deciding winner');
    tieUpdate = { tie_key: node.id, tie_break_winner_player_id: command.winnerId };
  } else { throw new Error('Interseason result plan: unsupported command'); }
  const updatedGames = games.map(g => gameUpdate && key(g) === key(gameUpdate) ? {...g, ...gameUpdate} : g);
  const updatedTies = ties.map(t => tieUpdate && t.tie_key === tieUpdate.tie_key ? {...t, ...tieUpdate} : t);
  const after = preparePublishedInterseasonView(tournament, participants, updatedTies, updatedGames);
  const oldKeys = new Set(games.map(key));
  const newGames = expectedGames(after).filter(g => !oldKeys.has(key(g)));
  assertCompleteSchedule(after, [...updatedGames, ...newGames]);
  return { gameUpdate, tieUpdate, newGames,
    completion: after.finished ? { champion_player_id: after.championId, finalist_player_id: after.finalistId } : null };
}

/** Official scores include any golden goal in the last sporting leg. A draw
 * in an individual leg is valid; a fully approved tied series is not. */
export function officialResultWouldDraw(legsRequired, games, proposed) {
  const approved = games.filter(g => g.tie_key === proposed.tie_key &&
    g.leg_number !== proposed.leg_number && g.status === 'approved');
  if (approved.length + 1 !== legsRequired) return false;
  const difference = [...approved, proposed].reduce((sum, g) =>
    sum + (g.leg_number === 1 ? 1 : -1) * (g.goals_a - g.goals_b), 0);
  return difference === 0;
}
export const OFFICIAL_DRAW_ERROR = 'Interseason official result: drawn series';
export function planOfficialInterseasonResult(snapshot, command) {
  requireThat(command?.kind === 'approve-game', 'official game approval required');
  const plan = planInterseasonResult(snapshot, command);
  const tie = snapshot.ties.find(t => t.tie_key === command.tieKey);
  if (officialResultWouldDraw(tie.legs_required, snapshot.games, plan.gameUpdate)) {
    throw new Error(OFFICIAL_DRAW_ERROR);
  }
  return plan;
}
