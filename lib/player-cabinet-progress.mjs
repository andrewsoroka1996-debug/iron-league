import { groupCabinetGames } from './player-cabinet-season.mjs';

/** Counts actual games only. Administrative closure is not a played game. */
export function calendarProgress(games) {
  const counts = { total: games.length, played: 0, scheduled: 0, closed: 0, other: 0 };
  for (const game of games) {
    if (game.status === 'finished') counts.played++;
    else if (game.status === 'scheduled') counts.scheduled++;
    else if (game.status === 'closed_unplayed') counts.closed++;
    else counts.other++;
  }
  const resolved = counts.played + counts.closed;
  return { ...counts, resolved, remaining: counts.total - resolved,
    percent: counts.total ? resolved === counts.total ? 100 : Math.min(99.9, Math.round(resolved / counts.total * 1000) / 10) : null };
}

export function competitionProgress(games) {
  const buckets = new Map();
  for (const game of games) {
    if (!buckets.has(game.competitionKey)) buckets.set(game.competitionKey, []);
    buckets.get(game.competitionKey).push(game);
  }
  return [...buckets].map(([key, rows]) => ({ key, label: rows[0].competitionLabel,
    source: rows[0].source, season: rows[0].season, progress: calendarProgress(rows) }))
    .sort((a,b) => a.label.localeCompare(b.label,'uk') || a.key.localeCompare(b.key));
}

/** Keep true two-leg groups intact, then organize visible groups by competition and opponent ID.
 * Ordinary matches sharing an opponent remain independent; no new aggregates are calculated.
 * Filters select the inner groups, never unrelated games against that opponent. */
export function opponentMatchGroups(games, filters) {
  const query = filters.opponent.trim().toLocaleLowerCase('uk');
  const selected = groupCabinetGames(games).filter(group => group.games.some(g =>
    (filters.status === 'all' || g.status === filters.status) &&
    (filters.competition === 'all' || g.competitionKey === filters.competition) &&
    (!query || g.opponentName.toLocaleLowerCase('uk').includes(query) || g.opponentId.toLowerCase().includes(query))));
  const buckets = new Map();
  for (const group of selected) {
    const g = group.games[0];
    const key = JSON.stringify([g.competitionKey, g.opponentId]);
    if (!buckets.has(key)) buckets.set(key, { key, competitionKey: g.competitionKey,
      competitionLabel: g.competitionLabel, season: g.season, opponentId: g.opponentId,
      opponentName: g.opponentName, groups: [] });
    buckets.get(key).groups.push(group);
  }
  return [...buckets.values()].map(bucket => ({ ...bucket,
    progress: calendarProgress(bucket.groups.flatMap(group => group.games)) }))
    .sort((a,b) => Number(b.progress.scheduled > 0) - Number(a.progress.scheduled > 0) ||
      a.competitionLabel.localeCompare(b.competitionLabel,'uk') ||
      a.opponentName.localeCompare(b.opponentName,'uk') || a.key.localeCompare(b.key));
}
