import { loadPersonalInterseason } from './player-cabinet-interseason.mjs';

export const INTERSEASON_STATS_IMPLEMENTED = false;
export function interseasonStatsEnabled(env, implemented = INTERSEASON_STATS_IMPLEMENTED) {
  if (implemented !== true || env.NODE_ENV !== 'production' || env.VERCEL_ENV !== 'production' ||
      env.IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED !== 'true' || env.IRON_LEAGUE_PUBLIC_INTERSEASON_STATS_ENABLED !== 'true' ||
      env.IRON_LEAGUE_E2E_TEST_ONLY === 'true' || env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED === 'true') return false;
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return url.origin === 'https://mrihbcbmpzenhepaglcm.supabase.co' && url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
const empty = () => ({matches:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDifference:0});
export function combineCareerStats(seasonal, interseason) {
  const result = empty();
  for (const key of ['matches','wins','draws','losses','goalsFor','goalsAgainst']) result[key] = seasonal[key] + interseason[key];
  result.goalDifference = result.goalsFor - result.goalsAgainst;
  return result;
}
/** Only the existing strict graph projection can feed this aggregate. */
export function summarizeInterseason(events) {
  const stats = empty(), awards = [], seen = new Set(), gameKeys = new Set(), slugs = new Set();
  for (const event of events) {
    if (seen.has(event.id) || slugs.has(event.slug)) throw Error('Repeated event');
    seen.add(event.id); slugs.add(event.slug);
    if (event.state === 'champion' || event.state === 'finalist') {
      if (event.eventStatus !== 'completed') throw Error('Unfinished award');
      awards.push({slug:event.slug,title:event.title,award:event.state});
    }
    let approved = 0, scheduled = 0;
    for (const game of event.games) {
      if (gameKeys.has(game.key) || !game.key.startsWith(event.id + ':')) throw Error('Repeated or foreign game');
      gameKeys.add(game.key);
      if (game.status === 'scheduled' && game.goalsFor === null && game.goalsAgainst === null) { scheduled++; continue; }
      if (game.status !== 'approved' || ![game.goalsFor,game.goalsAgainst].every(x => Number.isInteger(x) && x >= 0 && x <= 99)) throw Error('Invalid game');
      approved++;
      stats.matches++;
      stats.goalsFor += game.goalsFor;
      stats.goalsAgainst += game.goalsAgainst;
      if (game.goalsFor > game.goalsAgainst) stats.wins++;
      else if (game.goalsFor < game.goalsAgainst) stats.losses++;
      else stats.draws++;
    }
    if (approved !== event.approved || scheduled !== event.scheduled) throw Error('Incomplete games');
  }
  stats.goalDifference = stats.goalsFor - stats.goalsAgainst;
  return {kind:'ready',stats,tournaments:seen.size,champions:awards.filter(a=>a.award==='champion').length,finalists:awards.filter(a=>a.award==='finalist').length,awards};
}
/** Historical events are NOT silently skipped in career totals. DB historical events remain rejected; the immutable archive is a separate input. Membership inventory is rechecked. */
export async function loadInterseasonStats(playerId, enabled, readers, historicalEvents = []) {
  if (enabled !== true) return {kind:'not-ready'};
  try {
    let initial;
    const result = await loadPersonalInterseason(playerId,true,{
      ...readers,
      async memberships(id) { initial = await readers.memberships(id); return initial; },
      async events(ids) {
        const rows = await readers.events(ids);
        if (!Array.isArray(rows) || rows.some(r=>r.kind==='historical')) throw Error('Historical adapter not ready');
        return rows;
      },
    });
    if (result.kind !== 'ready') return {kind:'unavailable'};
    const current = await readers.memberships(playerId);
    if (!Array.isArray(current) || current.length !== initial.length || new Set(current).size !== current.length || current.some(id=>!initial.includes(id))) return {kind:'unavailable'};
    return summarizeInterseason([...result.events, ...historicalEvents]);
  } catch { return {kind:'unavailable'}; }
}
