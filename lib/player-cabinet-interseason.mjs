/** Read-only projection; accepts only a verified published snapshot, not a client command. */
import { prepareInterseasonAdminView } from './interseason-admin-view.mjs';

export function playerCabinetEnabled(env) {
  return env.NODE_ENV === 'production' && env.VERCEL_ENV === 'production' &&
    env.PLAYER_ACCOUNTS_ENABLED === 'true' && env.IRON_LEAGUE_PLAYER_CABINET_ENABLED === 'true' &&
    env.IRON_LEAGUE_E2E_TEST_ONLY !== 'true' && env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED !== 'true';
}

export const CABINET_MEMBERSHIP_LIMIT = 100;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const playerIdValid = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && id === id.trim();
function requireValue(value, message) { if (!value) throw new Error(`Cabinet: ${message}`); }

/** The public reader checks awards; additionally enforce the full actual game schedule
 * and graph completion via the existing stricter read-only admin adapter. */
export function projectPersonalInterseason(snapshot, playerId) {
  requireValue(playerIdValid(playerId), 'invalid player');
  const t = snapshot.tournament;
  requireValue(uuid.test(t.id) && typeof t.title === 'string' && t.title.trim().length > 0, 'invalid event');
  const view = prepareInterseasonAdminView(snapshot);
  requireValue(snapshot.participants.some(p => p.player_id === playerId), 'membership changed');
  requireValue(snapshot.ties.every(tie => tie.tie_break_winner_player_id === null) &&
    view.nodes.every(n => n.status !== 'tie-break-required'), 'nonofficial result');
  const personalNodes = view.nodes.filter(n => n.playerA === playerId || n.playerB === playerId);
  const own = personalNodes.flatMap(n => n.matches.map(g => {
    const first = g.player_a_id === playerId;
    requireValue(first !== (g.player_b_id === playerId), 'foreign game');
    const opponentId = first ? g.player_b_id : g.player_a_id;
    return { key: `${t.id}:${n.id}:${g.leg_number}`, tieKey: n.id, leg: g.leg_number,
      bracket: n.bracket, round: n.round, legsRequired: n.legs,
      opponentId, opponentName: view.names[opponentId], playerIsA: first,
      goalsFor: first ? g.goals_a : g.goals_b, goalsAgainst: first ? g.goals_b : g.goals_a,
      status: g.status };
  }));
  const scheduled = own.filter(g => g.status === 'scheduled').length;
  const approved = own.filter(g => g.status === 'approved').length;
  const losses = personalNodes.filter(n => n.status === 'complete' && n.loserId === playerId).length;
  const state = view.championId === playerId ? 'champion' : view.finalistId === playerId ? 'finalist' :
    view.status === 'completed' || losses >= 2 || personalNodes.some(n => n.status === 'disqualified') ? 'eliminated' : scheduled > 0 ? 'playing' : 'waiting';
  requireValue(!(['eliminated','champion','finalist'].includes(state) && scheduled > 0), 'terminal player has scheduled games');
  return { id: t.id, slug: view.slug, title: view.title, eventStatus: view.status, state, scheduled, approved,
    games: own, currentTies: personalNodes.filter(n => n.status === 'ready' || n.status === 'in-progress' || n.status === 'waiting')
      .map(n => ({tieKey:n.id, bracket:n.bracket, round:n.round, status:n.status})) };
}

/** Discovery can race with a replacement; never return a misleading partial list.
 * New memberships appearing after discovery are visible on the next request.
 * No global 30-event cap, and no invented event on errors. */
export async function loadPersonalInterseason(playerId, schemaReady, readers) {
  if (schemaReady !== true) return { kind: 'not-ready' };
  try {
    requireValue(playerIdValid(playerId), 'invalid player');
    const ids = await readers.memberships(playerId);
    requireValue(Array.isArray(ids) && ids.length <= CABINET_MEMBERSHIP_LIMIT &&
      ids.every(id => typeof id === 'string' && uuid.test(id)) && new Set(ids).size === ids.length, 'membership inventory');
    if (ids.length === 0) return { kind: 'ready', events: [] };
    const events = await readers.events(ids);
    requireValue(Array.isArray(events) && events.length === ids.length &&
      new Set(events.map(e => e.id)).size === ids.length && events.every(e => ids.includes(e.id)), 'event inventory');
    const result = [];
    for (const event of events) {
      // Historical imports will have their own adapter (Phase 8).
      if (event.kind === 'historical') continue;
      requireValue(event.kind === 'double_elimination' && ['active','completed'].includes(event.status) &&
        typeof event.slug === 'string' && event.slug.length >= 3 && event.slug.length <= 90 && slug.test(event.slug), 'event metadata');
      const snapshot = await readers.snapshot(event.slug);
      requireValue(snapshot && snapshot.tournament.id === event.id && snapshot.tournament.slug === event.slug, 'snapshot unavailable');
      result.push(projectPersonalInterseason(snapshot, playerId));
    }
    return { kind: 'ready', events: result.sort((a,b) => Number(b.eventStatus === 'active') - Number(a.eventStatus === 'active') || a.title.localeCompare(b.title,'uk') || a.id.localeCompare(b.id)) };
  } catch {
    return { kind: 'unavailable' };
  }
}
