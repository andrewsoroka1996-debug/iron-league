/**
 * Iron League interseason Double Elimination — pure bracket engine, v1.
 *
 * No database, network, filesystem, account or UI dependencies.
 * Source of truth is a 64-slot upper bracket, with exactly 48 or 64 players.
 * One "tie" = two approved games, except upper/lower finals and both grand
 * finals, which are one game. BYEs never create games or statistics.
 *
 * Results are an explicit, fully approved snapshot. Each result includes
 * participant identities to reject stale scores after a bracket correction.
 *
 * Aggregate ties do NOT silently apply away-goals, penalties or any other
 * invented Champions League rule: the deciding winner must be recorded by a
 * later adapter after verifying the real Iron League rules.
 */

export const INTERSEASON_FORMATS = Object.freeze([48, 64]);
const UPPER_ROUND_SIZES = Object.freeze([32, 16, 8, 4, 2, 1]);
const LOWER_ROUND_SIZES = Object.freeze([16, 16, 8, 8, 4, 4, 2, 2, 1, 1]);

const seed = (playerId) => ({ kind: 'seed', playerId });
const empty = () => ({ kind: 'empty' });
const winner = (tieId) => ({ kind: 'winner', tieId });
const loser = (tieId) => ({ kind: 'loser', tieId });

function assert(condition, message) {
  if (!condition) throw new Error(`Interseason bracket: ${message}`);
}

/**
 * @param {{ participantCount: 48 | 64, firstRoundPairs: Array<[string, string | null]> }} config
 * @returns {{ participantCount: 48 | 64, nodes: Array<object>, participantIds: string[] }}
 *
 * Pair 1, 3, 5, ..., 31 contain exactly one player in 48-player mode.
 * Pair 2, 4, 6, ..., 32 contain two. 64-player mode: every pair has two.
 */
export function buildInterseasonBracket(config) {
  assert(config !== null && typeof config === 'object', 'config must be an object');
  const { participantCount, firstRoundPairs } = config;
  assert(INTERSEASON_FORMATS.includes(participantCount), 'only 48 or 64 participants are supported');
  assert(Array.isArray(firstRoundPairs) && firstRoundPairs.length === 32,
    'exactly 32 upper-round-1 pair positions are required');

  const seen = new Set();
  const normalized = [];
  firstRoundPairs.forEach((pair, i) => {
    assert(Array.isArray(pair) && pair.length === 2, `pair ${i + 1} must have two slots`);
    const [first, second] = pair;
    assert(typeof first === 'string' && first.trim().length > 0 && first === first.trim(),
      `pair ${i + 1}: first player ID is invalid`);
    const shouldBeBye = participantCount === 48 && i % 2 === 0;
    assert(shouldBeBye ? second === null :
      (typeof second === 'string' && second.trim().length > 0 && second === second.trim()),
      `pair ${i + 1}: ${shouldBeBye ? 'second slot must be BYE' : 'second player is required'}`);
    for (const id of [first, second]) {
      if (id === null) continue;
      assert(!seen.has(id), `duplicate player ID: ${id}`);
      seen.add(id);
    }
    normalized.push([first, second]);
  });
  assert(seen.size === participantCount, `expected ${participantCount} unique participants`);

  const nodes = [];
  const add = (bracket, round, index, sourceA, sourceB, legs, special = null) => {
    const id = `${bracket}${round}-${index + 1}`;
    nodes.push({ id, bracket, round, index: index + 1, legs, sourceA, sourceB, special });
    return id;
  };
  const ref = (bracket, round, i) => `${bracket}${round}-${i + 1}`;

  // Upper bracket: U1..U6, winner of two adjacent ties progresses.
  for (let r = 1; r <= UPPER_ROUND_SIZES.length; r += 1) {
    for (let i = 0; i < UPPER_ROUND_SIZES[r - 1]; i += 1) {
      const [a, b] = r === 1
        ? [seed(normalized[i][0]), normalized[i][1] === null ? empty() : seed(normalized[i][1])]
        : [winner(ref('U', r - 1, i * 2)), winner(ref('U', r - 1, i * 2 + 1))];
      add('U', r, i, a, b, r === 6 ? 1 : 2);
    }
  }

  // Lower bracket (64-slot classical crossover layout):
  // L1: U1 losers paired by neighboring U1 slots (16 ties).
  // L2: L1 winners meet U2 losers from the OTHER neighboring group.
  // L3/L5/L7/L9: lower winners halve by pairing neighbors.
  // L4/L6/L8: new upper losers enter crossed (i xor 1) to reduce rematches.
  // L10: lower finalist meets loser of the upper final.
  for (let r = 1; r <= LOWER_ROUND_SIZES.length; r += 1) {
    const count = LOWER_ROUND_SIZES[r - 1];
    for (let i = 0; i < count; i += 1) {
      let a;
      let b;
      if (r === 1) {
        a = loser(ref('U', 1, i * 2));
        b = loser(ref('U', 1, i * 2 + 1));
      } else if (r === 2) {
        a = winner(ref('L', 1, i));
        b = loser(ref('U', 2, i ^ 1));
      } else if (r === 10) {
        a = winner('L9-1');
        b = loser('U6-1');
      } else if (r % 2 === 1) {
        a = winner(ref('L', r - 1, i * 2));
        b = winner(ref('L', r - 1, i * 2 + 1));
      } else {
        const upperRound = r / 2 + 1;
        a = winner(ref('L', r - 1, i));
        b = loser(ref('U', upperRound, i ^ 1));
      }
      add('L', r, i, a, b, r === 10 ? 1 : 2);
    }
  }

  // Upper champion has zero lost ties; lower champion has one.
  add('G', 1, 0, winner('U6-1'), winner('L10-1'), 1, 'grand-final');
  // Only activated if the lower champion defeats the upper champion in G1.
  add('G', 2, 0, loser('G1-1'), winner('G1-1'), 1, 'bracket-reset');
  return { participantCount, participantIds: [...seen], nodes };
}

const isResolved = node => Boolean(node && ['complete', 'bye', 'empty', 'disqualified'].includes(node.status));

function sourceValue(source, states) {
  if (source.kind === 'seed') return { resolved: true, playerId: source.playerId };
  if (source.kind === 'empty') return { resolved: true, playerId: null };
  const prior = states.get(source.tieId);
  assert(prior !== undefined, `broken source reference ${source.tieId}`);
  if (!isResolved(prior)) {
    return { resolved: false, playerId: null };
  }
  return { resolved: true, playerId: source.kind === 'winner' ? prior.winnerId : prior.loserId };
}

function validateLeg(leg, id, legIndex) {
  assert(leg && typeof leg === 'object' && !Array.isArray(leg),
    `${id} leg ${legIndex}: invalid result`);
  for (const field of ['goalsA', 'goalsB']) {
    assert(Number.isInteger(leg[field]) && leg[field] >= 0 && leg[field] <= 99,
      `${id} leg ${legIndex}: ${field} must be integer 0..99`);
  }
  assert(typeof leg.approved === 'boolean', `${id} leg ${legIndex}: approved must be boolean`);
}

/**
 * @param {ReturnType<typeof buildInterseasonBracket>} bracket
 * @param {Record<string, {playerA: string, playerB: string, legs: Array<{goalsA: number, goalsB: number, approved: boolean}>, tieBreakWinnerId?: string}>} results
 * @returns {{ ties: Array<object>, championId: string | null, finalistId: string | null, finished: boolean, resetRequired: boolean | null }}
 *
 * Only approved complete ties advance players. Incomplete results remain visible
 * but cannot drive downstream routes. All result identities are checked.
 */
export function evaluateInterseasonBracket(bracket, results = {}) {
  assert(bracket && Array.isArray(bracket.nodes), 'invalid bracket');
  assert(results && typeof results === 'object' && !Array.isArray(results), 'results must be a map');
  const nodeIds = new Set(bracket.nodes.map((node) => node.id));
  for (const id of Object.keys(results)) {
    assert(nodeIds.has(id), `unknown result tie ID ${id}`);
  }
  const states = new Map();

  for (const node of bracket.nodes) {
    const raw = results[node.id];
    // G2 is a conditional match; not needed unless the lower-bracket finalist wins G1.
    if (node.special === 'bracket-reset') {
      const grand = states.get('G1-1');
      const resetRequired = grand?.status === 'complete' && grand.winnerId === grand.playerB;
      if (!resetRequired) {
        assert(raw === undefined, 'bracket-reset result exists when reset is not required');
        states.set(node.id, {
          ...node, status: isResolved(grand) ? 'not-needed' : 'conditional',
          playerA: null, playerB: null, winnerId: null, loserId: null,
          aggregateA: null, aggregateB: null,
        });
        continue;
      }
    }

    const a = sourceValue(node.sourceA, states);
    const b = sourceValue(node.sourceB, states);
    if (!a.resolved || !b.resolved) {
      assert(raw === undefined, `${node.id}: stale result has unresolved source`);
      states.set(node.id, {
        ...node, status: 'waiting', playerA: a.resolved ? a.playerId : null,
        playerB: b.resolved ? b.playerId : null, winnerId: null, loserId: null,
        aggregateA: null, aggregateB: null,
      });
      continue;
    }
    const playerA = a.playerId;
    const playerB = b.playerId;
    assert(playerA !== playerB || playerA === null, `${node.id}: same player on both sides`);
    if (playerA === null || playerB === null) {
      assert(raw === undefined, `${node.id}: BYE may not have played results`);
      const winnerId = playerA ?? playerB;
      states.set(node.id, {
        ...node, status: winnerId === null ? 'empty' : 'bye',
        playerA, playerB, winnerId, loserId: null, aggregateA: null, aggregateB: null,
      });
      continue;
    }

    if (raw === undefined) {
      states.set(node.id, {
        ...node, status: 'ready', playerA, playerB, winnerId: null,
        loserId: null, aggregateA: null, aggregateB: null,
      });
      continue;
    }
    assert(raw && typeof raw === 'object' && !Array.isArray(raw), `${node.id}: invalid result object`);
    assert(raw.playerA === playerA && raw.playerB === playerB,
      `${node.id}: stale result — participants changed`);
    assert(raw.doubleDisqualified === undefined || raw.doubleDisqualified === true, `${node.id}: invalid disqualification`);
    assert(Array.isArray(raw.legs) && raw.legs.length >= (raw.doubleDisqualified ? 0 : 1) && raw.legs.length <= node.legs,
      `${node.id}: invalid leg count`);
    raw.legs.forEach((leg, i) => validateLeg(leg, node.id, i + 1));
    const allApproved = raw.legs.length === node.legs && raw.legs.every((leg) => leg.approved);
    const aggregateA = raw.legs.reduce((sum, leg) => sum + leg.goalsA, 0);
    const aggregateB = raw.legs.reduce((sum, leg) => sum + leg.goalsB, 0);
    if (raw.doubleDisqualified) {
      assert(raw.legs.every(leg => leg.approved) && !allApproved && raw.tieBreakWinnerId === undefined,
        `${node.id}: disqualification requires an unfinished tie`);
      states.set(node.id, {
        ...node, status: 'disqualified', playerA, playerB, winnerId: null, loserId: null,
        aggregateA: raw.legs.length ? aggregateA : null, aggregateB: raw.legs.length ? aggregateB : null,
        approvedLegs: raw.legs.length,
      });
      continue;
    }
    let winnerId = null;
    let loserId = null;
    let status = 'in-progress';
    if (!allApproved) {
      assert(raw.tieBreakWinnerId === undefined,
        `${node.id}: cannot resolve tie before all games are approved`);
    } else if (aggregateA === aggregateB && raw.tieBreakWinnerId === undefined) {
      status = 'tie-break-required';
    } else {
      if (aggregateA === aggregateB) {
        assert(raw.tieBreakWinnerId === playerA || raw.tieBreakWinnerId === playerB,
          `${node.id}: invalid tie-break winner`);
        winnerId = raw.tieBreakWinnerId;
      } else {
        assert(raw.tieBreakWinnerId === undefined,
          `${node.id}: tie-break winner only allowed for equal aggregate`);
        winnerId = aggregateA > aggregateB ? playerA : playerB;
      }
      loserId = winnerId === playerA ? playerB : playerA;
      status = 'complete';
    }
    states.set(node.id, {
      ...node, status, playerA, playerB, winnerId, loserId,
      aggregateA, aggregateB, approvedLegs: raw.legs.filter((leg) => leg.approved).length,
    });
  }

  const gf1 = states.get('G1-1');
  const gf2 = states.get('G2-1');
  const gf1Complete = gf1?.status === 'complete';
  const resetRequired = isResolved(gf1) ? gf1Complete && gf1.winnerId === gf1.playerB : null;
  const finished = Boolean(isResolved(gf1) && (!resetRequired || isResolved(gf2)));
  const final = finished ? (resetRequired ? gf2 : gf1) : null;
  return {
    ties: bracket.nodes.map((node) => states.get(node.id)),
    championId: final?.winnerId ?? null,
    finalistId: final?.loserId ?? null,
    finished,
    resetRequired,
  };
}
