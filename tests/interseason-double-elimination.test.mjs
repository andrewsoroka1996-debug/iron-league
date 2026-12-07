import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInterseasonBracket,
  evaluateInterseasonBracket,
} from '../lib/interseason-double-elimination.mjs';

function makePairs(count) {
  let next = 1;
  return Array.from({ length: 32 }, (_, index) => {
    const first = `p${next++}`;
    const second = count === 48 && index % 2 === 0 ? null : `p${next++}`;
    return [first, second];
  });
}
function build(count) {
  return buildInterseasonBracket({ participantCount: count, firstRoundPairs: makePairs(count) });
}
function byId(snapshot, id) {
  return snapshot.ties.find((tie) => tie.id === id);
}
function result(tie, side = 'A', twoLegTie = false) {
  return {
    playerA: tie.playerA,
    playerB: tie.playerB,
    legs: Array.from({ length: tie.legs }, (_, i) => ({
      goalsA: twoLegTie ? (i === 0 ? 1 : 0) : side === 'A' ? 2 : 0,
      goalsB: twoLegTie ? (i === 0 ? 0 : 1) : side === 'B' ? 2 : 0,
      approved: true,
    })),
  };
}
function approveMatching(results, predicate, side = 'A') {
  const snapshot = evaluateInterseasonBracket(results.bracket, results.map);
  for (const tie of snapshot.ties) {
    if (tie.status === 'ready' && predicate(tie)) results.map[tie.id] = result(tie, side);
  }
  return evaluateInterseasonBracket(results.bracket, results.map);
}

test('only 48 or 64 unique participants; interleaved BYE pattern enforced', () => {
  for (const count of [48, 64]) {
    const bracket = build(count);
    assert.equal(bracket.participantIds.length, count);
    assert.equal(bracket.nodes.length, 127); // 63 upper + 62 lower + GF + conditional reset
    assert.equal(bracket.nodes.filter((n) => n.legs === 1).length, 4);
  }
  assert.throws(() => buildInterseasonBracket({ participantCount: 56, firstRoundPairs: makePairs(48) }), /only 48 or 64/);
  const wrong48 = makePairs(48);
  wrong48[0] = ['p1', 'p49'];
  assert.throws(() => buildInterseasonBracket({ participantCount: 48, firstRoundPairs: wrong48 }), /must be BYE/);
  const dup = makePairs(64);
  dup[2][1] = dup[0][0];
  assert.throws(() => buildInterseasonBracket({ participantCount: 64, firstRoundPairs: dup }), /duplicate/);
});

test('48 players: upper round 1 has 16 real ties and 16 BYEs; lower round 1 is all BYE', () => {
  const bracket = build(48);
  const state = { bracket, map: {} };
  let snapshot = evaluateInterseasonBracket(bracket, state.map);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'U' && n.round === 1 && n.status === 'ready').length, 16);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'U' && n.round === 1 && n.status === 'bye').length, 16);
  snapshot = approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 1);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 1 && n.status === 'bye').length, 16);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 1 && n.status === 'ready').length, 0);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'U' && n.round === 2 && n.status === 'ready').length, 16);
  snapshot = approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 2);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 2 && n.status === 'ready').length, 16);
  assert.ok(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 2).every((tie) => tie.playerA && tie.playerB));
});

test('64 players: full upper round 1 and 16 real lower round-1 ties', () => {
  const bracket = build(64);
  const state = { bracket, map: {} };
  let snapshot = evaluateInterseasonBracket(bracket, state.map);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'U' && n.round === 1 && n.status === 'ready').length, 32);
  snapshot = approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 1);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 1 && n.status === 'ready').length, 16);
  snapshot = approveMatching(state, (tie) => tie.bracket === 'L' && tie.round === 1);
  snapshot = approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 2);
  assert.equal(snapshot.ties.filter((n) => n.bracket === 'L' && n.round === 2 && n.status === 'ready').length, 16);
});

test('both games must be approved; a level aggregate requires explicit resolution', () => {
  const bracket = build(48);
  const original = evaluateInterseasonBracket(bracket, {});
  const tie = byId(original, 'U1-2');
  const first = {
    playerA: tie.playerA, playerB: tie.playerB,
    legs: [{ goalsA: 2, goalsB: 1, approved: true }, { goalsA: 1, goalsB: 0, approved: false }],
  };
  assert.equal(byId(evaluateInterseasonBracket(bracket, { 'U1-2': first }), 'U1-2').status, 'in-progress');
  const tied = { ...first, legs: [
    { goalsA: 1, goalsB: 0, approved: true },
    { goalsA: 0, goalsB: 1, approved: true },
  ] };
  assert.equal(byId(evaluateInterseasonBracket(bracket, { 'U1-2': tied }), 'U1-2').status, 'tie-break-required');
  assert.equal(byId(evaluateInterseasonBracket(bracket, {
    'U1-2': { ...tied, tieBreakWinnerId: tie.playerB },
  }), 'U1-2').winnerId, tie.playerB);
  assert.throws(() => evaluateInterseasonBracket(bracket, {
    'U1-2': { ...first, playerA: 'wrong-player' },
  }), /stale result/);
  assert.throws(() => evaluateInterseasonBracket(bracket, {
    'U1-2': { ...tied, tieBreakWinnerId: 'not-a-participant' },
  }), /tie-break winner/);
});

function playCompleteTournament(count, forceReset, resetWinner = 'A', alternate = false) {
  const bracket = build(count);
  const results = {};
  let snapshot;
  let completed = false;
  for (let step = 0; step < 130; step += 1) {
    snapshot = evaluateInterseasonBracket(bracket, results);
    if (snapshot.finished) { completed = true; break; }
    const ready = snapshot.ties.filter((tie) => tie.status === 'ready');
    assert.ok(ready.length > 0, `${count} players: tournament deadlocked on step ${step}`);
    for (const tie of ready) {
      const side = tie.id === 'G1-1' && forceReset ? 'B'
        : tie.id === 'G2-1' ? resetWinner
        : alternate ? (tie.index % 2 ? 'A' : 'B') : 'A';
      results[tie.id] = result(tie, side);
    }
  }
  assert.ok(completed, `${count}: tournament never finished`);
  assert.equal(snapshot.resetRequired, forceReset);
  assert.ok(snapshot.championId);
  assert.ok(snapshot.finalistId);
  assert.notEqual(snapshot.championId, snapshot.finalistId);
  assert.equal(byId(snapshot, 'G2-1').status, forceReset ? 'complete' : 'not-needed');
  const actualTies = snapshot.ties.filter((tie) => tie.status === 'complete');
  assert.equal(actualTies.length, 2 * count - 2 + Number(forceReset),
    `${count}: number of played series must match double elimination formula`);
  assert.equal(Object.keys(results).length, actualTies.length);
  // Finals U6, L10, G1 (and conditional G2) are one leg; all other real ties two legs.
  assert.ok(actualTies.every((tie) => results[tie.id].legs.length === tie.legs));
  return { bracket, results, snapshot };
}

for (const count of [48, 64]) {
  test(`${count}: complete tourney, upper finalist wins first grand final`, () => {
    const { snapshot } = playCompleteTournament(count, false);
    assert.equal(byId(snapshot, 'G1-1').winnerId, snapshot.championId);
  });
  test(`${count}: complete tourney, lower finalist wins then bracket reset`, () => {
    const { snapshot } = playCompleteTournament(count, true);
    assert.notEqual(byId(snapshot, 'G1-1').winnerId, snapshot.championId);
    assert.equal(byId(snapshot, 'G2-1').winnerId, snapshot.championId);
  });
}

test('reversing an earlier result fails closed when an already-entered downstream result becomes stale', () => {
  const bracket = build(48);
  const results = {};
  const initial = evaluateInterseasonBracket(bracket, results);
  const tie = byId(initial, 'U1-2');
  results[tie.id] = result(tie);
  let snapshot = evaluateInterseasonBracket(bracket, results);
  const next = byId(snapshot, 'U2-1');
  assert.equal(next.status, 'ready');
  results[next.id] = result(next);
  assert.equal(byId(evaluateInterseasonBracket(bracket, results), next.id).status, 'complete');
  delete results[tie.id];
  assert.throws(() => evaluateInterseasonBracket(bracket, results), /stale result has unresolved source/);
});

test('no stale result can be attached to an automatic BYE or inactive reset', () => {
  const bracket = build(48);
  assert.throws(() => evaluateInterseasonBracket(bracket, { 'U1-1': { playerA: 'p1', playerB: 'none', legs: [] } }), /BYE/);
  assert.throws(() => evaluateInterseasonBracket(bracket, { 'G2-1': { playerA: 'p1', playerB: 'p2', legs: [] } }), /reset result/);
});

test('lower round 2 crossings swap adjacent upper sources to avoid direct immediate replays', () => {
  const bracket = build(64);
  for (let i = 0; i < 16; i += 1) {
    const tie = bracket.nodes.find((node) => node.id === `L2-${i + 1}`);
    assert.deepEqual(tie.sourceA, { kind: 'winner', tieId: `L1-${i + 1}` });
    assert.deepEqual(tie.sourceB, { kind: 'loser', tieId: `U2-${(i ^ 1) + 1}` });
  }
});

for (const count of [48, 64]) {
  test(`${count}: lower-bracket champion can win the bracket-reset final`, () => {
    const { snapshot } = playCompleteTournament(count, true, 'B');
    assert.equal(byId(snapshot, 'G1-1').winnerId, snapshot.championId);
    assert.equal(byId(snapshot, 'G2-1').winnerId, snapshot.championId);
  });
  test(`${count}: alternate winners across rounds, both finale scenarios remain reachable`, () => {
    playCompleteTournament(count, false, 'A', true);
    playCompleteTournament(count, true, 'B', true);
  });
}

test('a partially confirmed 2-legged tie cannot open a dependent match', () => {
  const bracket = build(48);
  const initial = evaluateInterseasonBracket(bracket, {});
  const tie = byId(initial, 'U1-2');
  const partial = { playerA: tie.playerA, playerB: tie.playerB, legs: [
    { goalsA: 3, goalsB: 0, approved: true },
  ] };
  const state = evaluateInterseasonBracket(bracket, { 'U1-2': partial });
  assert.equal(byId(state, 'U1-2').status, 'in-progress');
  assert.equal(byId(state, 'U2-1').status, 'waiting');
});

test('the same opponent must not immediately reappear on lower round 2 after dropping from upper round 2', () => {
  for (const count of [48, 64]) {
    const bracket = build(count);
    const state = { bracket, map: {} };
    approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 1);
    approveMatching(state, (tie) => tie.bracket === 'L' && tie.round === 1);
    const snapshot = approveMatching(state, (tie) => tie.bracket === 'U' && tie.round === 2);
    for (const lower of snapshot.ties.filter((tie) => tie.bracket === 'L' && tie.round === 2)) {
      assert.equal(lower.status, 'ready');
      const dropped = snapshot.ties.find((tie) => tie.id === lower.sourceB.tieId);
      assert.notEqual(lower.playerA, dropped.winnerId, 'lower opponent should not be upper winner');
      const earlierPlayed = snapshot.ties.filter((tie) => tie.bracket === 'U' && tie.round === 1 && tie.status === 'complete');
      assert.equal(earlierPlayed.some((tie) => [tie.playerA, tie.playerB].includes(lower.playerA) && [tie.playerA, tie.playerB].includes(lower.playerB)), false);
    }
  }
});
