import 'server-only';
import { season4 } from '../data/seasons/season-4';
import { players } from '../data/players';
import { associationCatalog } from '../data/associations/catalog';
import { playerCabinetEnabled } from './player-cabinet-interseason.mjs';
import { COOP_TEAM_LIMIT, COOP_GAME_LIMIT, ASSOCIATION_RANK_LIMIT, loadCoopMembership, loadAssociationMembership, type CabinetTeams, type CoopRosterRow, type AssociationRankRow } from './player-cabinet-teams.mjs';
import type { SeasonCabinetRow } from './player-cabinet-season.mjs';

/** Internal reader, called only from the verified linked-owner branch. */
export async function loadVerifiedCabinetTeams(playerId:string):Promise<CabinetTeams> {
  if (!playerCabinetEnabled(process.env)) return {coop:{kind:'not-ready'},association:{kind:'not-ready'}};
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(playerId)) return {coop:{kind:'unavailable'},association:{kind:'unavailable'}};
  const [coop,association] = await Promise.all([
    loadCoopMembership(playerId,season4.id,{
      async roster(season) {
        const {supabase}=await import('./supabase');
        const {data,error,count}=await supabase.from('coop_teams').select('id,season,name,player_1_id,player_2_id',{count:'exact'})
          .eq('season',season).order('id').limit(COOP_TEAM_LIMIT+1);
        if (error||!data) throw new Error('Co-op roster read failed');
        return {rows:data as CoopRosterRow[],count};
      },
      async games(season,teamId) {
        const {supabase}=await import('./supabase');
        const {data,error,count}=await supabase.from('matches').select('id,season,competition,division,stage,group_name,round,leg,participant_type,home_id,away_id,home_goals,away_goals,status,series_id,series_home_id,series_away_id,is_tiebreak',{count:'exact'})
          .eq('season',season).eq('competition','iron-coop-cup').eq('participant_type','team')
          .or(`home_id.eq.${teamId},away_id.eq.${teamId}`).order('id').limit(COOP_GAME_LIMIT+1);
        if (error||!data) throw new Error('Co-op game read failed');
        return {rows:data as SeasonCabinetRow[],count};
      },
    },new Map(players.map(p=>[p.id,p.nickname]))),
    loadAssociationMembership(playerId,season4.id,async season=>{
      // Existing public association page uses the privileged rank reader too;
      // no new browser grants. Return only the verified owner's projection.
      const {supabaseAdmin}=await import('./supabase-admin');
      const {data,error,count}=await supabaseAdmin.from('association_seed_ranks').select('season,player_id,rank,association_id',{count:'exact'})
        .eq('season',season).order('player_id').limit(ASSOCIATION_RANK_LIMIT+1);
      if (error||!data) throw new Error('Association rank read failed');
      return {rows:data as AssociationRankRow[],count};
    },new Map(associationCatalog.map(a=>[a.id,a.name]))),
  ]);
  return {coop,association};
}
