import { hasConsistentInterseasonAwards } from "./interseason-completion.mjs";
import { prepareInterseasonAdminView } from "./interseason-admin-view.mjs";
import { preparePublishedInterseasonView } from "./interseason-public-bracket.mjs";
import { expectedGames } from "./interseason-result-plan.mjs";

const check = (c, m) => {
  if (!c) throw new Error("Interseason disqualification: " + m);
};
const key = (g) => g.tie_key + ":" + g.leg_number;
const samePair = (a, b) =>
  a.player_a_id === b.player_a_id && a.player_b_id === b.player_b_id;

export function planDoubleDisqualification(snapshot, command) {
  const before = prepareInterseasonAdminView(snapshot);
  if ("awards" in snapshot)
    check(
      hasConsistentInterseasonAwards(snapshot.tournament, snapshot.awards),
      "awards",
    );
  const undo = command?.kind === "undo-double-disqualification";
  check(command?.kind === "double-disqualify" || undo, "command");
  check(
    before.revision < 2147483647 &&
      (before.status === "active" || (undo && before.status === "completed")),
    "event status",
  );
  const node = before.nodes.find((n) => n.id === command.tieKey);
  check(
    node &&
      node.playerA &&
      node.playerB &&
      node.playerA === command.playerA &&
      node.playerB === command.playerB,
    "stale pair",
  );
  check(
    undo
      ? node.status === "disqualified"
      : ["ready", "in-progress"].includes(node.status),
    "tie status",
  );
  const oldTie = snapshot.ties.find((t) => t.tie_key === node.id);
  const tieUpdate = {
    tie_key: node.id,
    disqualified_player_a_id: undo ? null : node.playerA,
    disqualified_player_b_id: undo ? null : node.playerB,
  };
  const ties = snapshot.ties.map((t) =>
    t.tie_key === node.id ? { ...t, ...tieUpdate } : t,
  );
  const approved = snapshot.games.filter((g) => g.status === "approved");
  // Existing approved results and identities must still be valid in the graph.
  // If undo would invalidate a dependent result/disqualification, the adapter rejects.
  const after = preparePublishedInterseasonView(
    snapshot.tournament,
    snapshot.participants,
    ties,
    approved,
  );
  const expected = new Map(expectedGames(after).map((g) => [key(g), g]));
  const kept = [],
    removedGames = [];
  for (const g of snapshot.games) {
    const wanted = expected.get(key(g));
    if (g.status === "approved") {
      check(
        (wanted && samePair(g, wanted)) ||
          after.nodes.some(
            (n) => n.id === g.tie_key && n.status === "disqualified",
          ),
        "approved result would change",
      );
      kept.push(g);
      expected.delete(key(g));
      continue;
    }
    if (wanted && samePair(g, wanted)) {
      kept.push(g);
      expected.delete(key(g));
    } else removedGames.push(g);
  }
  const newGames = [...expected.values()];
  const completion = {
    status: after.finished ? "completed" : "active",
    champion_player_id: after.championId,
    finalist_player_id: after.finalistId,
  };
  const awards = ["champion", "finalist"].flatMap((award) =>
    completion[award + "_player_id"]
      ? [{ award, player_id: completion[award + "_player_id"] }]
      : [],
  );
  const afterSnapshot = {
    ...snapshot,
    tournament: {
      ...snapshot.tournament,
      ...completion,
      dq_outcome: after.finished && !after.finalistId,
      revision: before.revision + 1,
    },
    ties,
    games: [...kept, ...newGames],
    awards,
  };
  const verified = prepareInterseasonAdminView(afterSnapshot);
  const changedTies = verified.nodes.flatMap((n, i) => {
    const b = before.nodes[i];
    return [
      "status",
      "playerA",
      "playerB",
      "winnerId",
      "loserId",
      "aggregateA",
      "aggregateB",
    ].some((k) => b[k] !== n[k])
      ? [{ before: b, after: n }]
      : [];
  });
  return {
    oldTie,
    tieUpdate,
    removedGames,
    newGames,
    completion,
    changedTies,
    afterSnapshot,
  };
}

import { interseasonResultsEnabled } from "./interseason-result-contract.mjs";
import { parseInterseasonRevertRequest } from "./interseason-revert-plan.mjs";
export function dqEnabled(env) {
  return (
    interseasonResultsEnabled(env) &&
    env.IRON_LEAGUE_INTERSEASON_DQ_ENABLED === "true"
  );
}
export function parseDQ(body) {
  const kind = body?.command?.kind;
  check(
    body?.slug === "iron-cup-ukraine" &&
      ["double-disqualify", "undo-double-disqualification"].includes(kind),
    "scope",
  );
  const { tieKey, playerA, playerB } = body.command;
  const valid = parseInterseasonRevertRequest({
    ...body,
    command: {
      kind: "revert-game",
      tieKey,
      playerA,
      playerB,
      legNumber: 1,
      goalsA: 0,
      goalsB: 0,
    },
  });
  return { ...valid, command: { kind, tieKey, playerA, playerB } };
}
