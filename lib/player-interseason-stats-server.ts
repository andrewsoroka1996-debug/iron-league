import 'server-only';
import type { PublicPlayer } from './dynamic-player-profiles-server';
import { getHistoricalStatsEvents, listHistoricalProfiles } from './interseason-history-server';
import { CABINET_MEMBERSHIP_LIMIT } from './player-cabinet-interseason.mjs';
import { interseasonStatsEnabled, loadInterseasonStats, type InterseasonStats } from './player-interseason-stats.mjs';

/** Resolved public player only; no authentication, actor, audit or evidence data projected. */
export async function loadResolvedInterseasonStats(player:PublicPlayer):Promise<InterseasonStats> {
  if (!interseasonStatsEnabled(process.env)) return {kind:'not-ready'};
  if (listHistoricalProfiles().some(p=>p.id===player.id||p.nickname.toLowerCase()===player.nickname.toLowerCase())) return {kind:'unavailable'};
  if (player.source !== 'legacy' && player.source !== 'dynamic') return {kind:'unavailable'};
  try {
    const {supabaseAdmin} = await import('./supabase-admin');
    const {getPublishedInterseason} = await import('./interseason-public-data');
    return await loadInterseasonStats(player.id,true,{
      async memberships(id) {
        const {data,error,count} = await supabaseAdmin.from('il_interseason_participants')
          .select('tournament_id',{count:'exact'}).eq('player_id',id).order('tournament_id').limit(CABINET_MEMBERSHIP_LIMIT+1);
        if (error || !data || count !== data.length) throw Error('Incomplete memberships');
        return data.map(row=>row.tournament_id as string);
      },
      async events(ids) {
        const {data,error,count} = await supabaseAdmin.from('il_interseason_tournaments')
          .select('id,slug,kind,status',{count:'exact'}).in('id',ids).limit(CABINET_MEMBERSHIP_LIMIT+1);
        if (error || !data || count !== data.length) throw Error('Incomplete events');
        return data;
      },
      snapshot:getPublishedInterseason,
    },getHistoricalStatsEvents(player.id));
  } catch { return {kind:'unavailable'}; }
}
