import 'server-only';
import { season4 } from '../data/seasons/season-4';
import { players } from '../data/players';
import { playerCabinetEnabled } from './player-cabinet-interseason.mjs';
import { loadPersonalSeason, SEASON_MATCH_LIMIT, type CabinetSeason, type SeasonCabinetRow } from './player-cabinet-season.mjs';

/** Same public/RLS read source as the existing seasonal calendar. Internal owner-only call.
 * Current supported season is the source-controlled upcoming Season 4, not archived seasons.
 * No inference from replacement standings, no result submission, no guessed week assignment. */
export async function loadVerifiedCabinetSeason(playerId: string): Promise<CabinetSeason> {
  const season = season4.id;
  if (!playerCabinetEnabled(process.env)) return {kind:'not-ready',season};
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(playerId)) return {kind:'unavailable',season};
  return loadPersonalSeason(playerId, season, async (id, selectedSeason) => {
    const { supabase } = await import('./supabase');
    const {data,error,count} = await supabase.from('matches')
      .select('id,season,competition,division,stage,group_name,round,leg,participant_type,home_id,away_id,home_goals,away_goals,status,series_id,series_home_id,series_away_id,is_tiebreak,played_at', {count:'exact'})
      .eq('season',selectedSeason).eq('participant_type','player')
      .or(`home_id.eq.${id},away_id.eq.${id}`).order('id',{ascending:true}).limit(SEASON_MATCH_LIMIT+1);
    if (error || !data) throw new Error('Seasonal match read failed');
    return {rows:data as SeasonCabinetRow[], count};
  }, new Map(players.map(p=>[p.id,p.nickname])));
}
