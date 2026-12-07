/** Read-only adapter for published Iron League Double Elimination snapshots.
 * Database graph is checked against the trusted bracket engine before display.
 * No client-provided winners, no writes, no synthetic results.
 */
import { buildInterseasonBracket, evaluateInterseasonBracket } from './interseason-double-elimination.mjs';

function check(value, why) {
  if (!value) throw new Error(`Interseason published view: ${why}`);
}
function sourceMatches(db, prefix, source) {
  const kind = db[`source_${prefix}_kind`];
  const player = db[`source_${prefix}_player_id`];
  const tie = db[`source_${prefix}_tie_key`];
  return kind === source.kind &&
    (source.kind === 'seed' ? player === source.playerId && tie === null :
      source.kind === 'empty' ? player === null && tie === null :
        player === null && tie === source.tieId);
}
export function preparePublishedInterseasonView(tournament, participants, ties, games) {
  check(tournament && [48,64].includes(tournament.participant_count), 'format');
  check(Array.isArray(participants) && participants.length === tournament.participant_count, 'participants');
  check(Array.isArray(ties) && ties.length === 127, 'tie count');
  check(Array.isArray(games), 'games');
  const ids = new Set();
  const names = Object.create(null);
  for (const p of participants) {
    check(typeof p.player_id === 'string' && !ids.has(p.player_id), 'duplicate player');
    ids.add(p.player_id);
    names[p.player_id] = p.display_name_snapshot || p.player_id;
  }
  const map = new Map(ties.map((t) => [t.tie_key, t]));
  check(map.size === 127, 'duplicate tie');
  const first = Array.from({ length: 32 }, (_, i) => {
    const tie = map.get(`U1-${i + 1}`);
    check(tie && tie.source_a_kind === 'seed' &&
      ['seed','empty'].includes(tie.source_b_kind), 'initial tie');
    return [tie.source_a_player_id, tie.source_b_kind === 'seed' ? tie.source_b_player_id : null];
  });
  const bracket = buildInterseasonBracket({ participantCount: tournament.participant_count, firstRoundPairs: first });
  for (const node of bracket.nodes) {
    const db = map.get(node.id);
    check(db && db.bracket === node.bracket && db.round_no === node.round &&
      db.position_no === node.index && db.legs_required === node.legs &&
      db.special === node.special && sourceMatches(db, 'a', node.sourceA) &&
      sourceMatches(db, 'b', node.sourceB), `unexpected graph at ${node.id}`);
  }
  check(bracket.participantIds.every((id) => ids.has(id)), 'roster differs from graph');
  const gameIndex = new Map();
  for (const game of games) {
    check(map.has(game.tie_key) && (game.leg_number === 1 || game.leg_number === 2), 'unknown game');
    const current = gameIndex.get(game.tie_key) || new Map();
    check(!current.has(game.leg_number), 'duplicate game');
    current.set(game.leg_number, game);
    gameIndex.set(game.tie_key, current);
  }
  const results = {};
  for (const node of bracket.nodes) {
    const stored = gameIndex.get(node.id);
    const tieWinner = map.get(node.id).tie_break_winner_player_id;
    if (!stored?.size) {
      check(tieWinner == null, 'tie-break without games');
      continue;
    }
    const state = evaluateInterseasonBracket(bracket, results).ties.find((s) => s.id === node.id);
    check(node.special !== 'bracket-reset' || state.status === 'ready', 'inactive reset game');
    check(state.status === 'ready', `game without ready participants ${node.id}`);
    check(stored.size <= node.legs, 'too many legs');
    const legs = [];
    for (const [n, game] of [...stored.entries()].sort(([a], [b]) => a - b)) {
      check(n <= node.legs, 'invalid leg number');
      const expectedA = n === 1 ? state.playerA : state.playerB;
      const expectedB = n === 1 ? state.playerB : state.playerA;
      check(game.player_a_id === expectedA && game.player_b_id === expectedB, 'stale game participants');
      if (game.status === 'scheduled') {
        check(game.goals_a === null && game.goals_b === null, 'scheduled game has goals');
        continue;
      }
      check(game.status === 'approved', 'unknown game status');
      check([game.goals_a, game.goals_b].every(g => Number.isInteger(g) && g >= 0 && g <= 99), 'invalid approved goals');
      // The engine needs only the approved scores in canonical A/B orientation.
      // One approved leg is incomplete, even if it was leg 2.
      legs.push({ goalsA: n === 1 ? game.goals_a : game.goals_b,
        goalsB: n === 1 ? game.goals_b : game.goals_a, approved: true });
    }
    if (legs.length > 0) {
      const result = { playerA: state.playerA, playerB: state.playerB, legs };
      if (tieWinner != null) result.tieBreakWinnerId = tieWinner;
      results[node.id] = result;
    } else {
      check(tieWinner == null, 'tie-break without approved games');
    }
  }
  const evaluated = evaluateInterseasonBracket(bracket, results);
  return { names, nodes: evaluated.ties, championId: evaluated.championId,
    finalistId: evaluated.finalistId, finished: evaluated.finished,
    resetRequired: evaluated.resetRequired, games };
}
