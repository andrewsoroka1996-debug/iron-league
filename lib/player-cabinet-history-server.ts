import 'server-only';
import {players} from '../data/players';
import {playerCabinetEnabled} from './player-cabinet-interseason.mjs';
import {interseasonStatsEnabled} from './player-interseason-stats.mjs';
import {SEASON_MATCH_LIMIT,type SeasonCabinetRow} from './player-cabinet-season.mjs';
import {COOP_TEAM_LIMIT,COOP_GAME_LIMIT,type CoopRosterRow} from './player-cabinet-teams.mjs';
import {loadCabinetHistory,type CabinetHistory} from './player-cabinet-history.mjs';
const columns='id,season,competition,division,stage,group_name,round,leg,participant_type,home_id,away_id,home_goals,away_goals,status,series_id,series_home_id,series_away_id,is_tiebreak,played_at';
/** Internal historical reader; only call after the existing server verifies linked ownership. */
export async function loadVerifiedCabinetHistory(playerId:string):Promise<CabinetHistory>{
  if(!playerCabinetEnabled(process.env))return {personal:{kind:'not-ready'},coop:{kind:'not-ready'},archive:{kind:'not-ready'}};
  return readPublicHistory(playerId,async()=>{
    if(!interseasonStatsEnabled(process.env))return null;
    const {listHistoricalEvents}=await import('./interseason-history-server');return listHistoricalEvents();
  });
}
async function readPublicHistory(playerId:string,archive:Parameters<typeof loadCabinetHistory>[1]['archive']):Promise<CabinetHistory>{
  return loadCabinetHistory(playerId,{
    async personal(season,id){
      const {supabase}=await import('./supabase');
      const {data,error,count}=await supabase.from('matches').select(columns,{count:'exact'})
        .eq('season',season).eq('participant_type','player').or(`home_id.eq.${id},away_id.eq.${id}`).order('id').limit(SEASON_MATCH_LIMIT+1);
      if(error||!data)throw Error('Historical personal read failed');return {rows:data as SeasonCabinetRow[],count};
    },
    async coopRoster(season){
      const {supabase}=await import('./supabase');
      const {data,error,count}=await supabase.from('coop_teams').select('id,season,name,player_1_id,player_2_id',{count:'exact'}).eq('season',season).order('id').limit(COOP_TEAM_LIMIT+1);
      if(error||!data)throw Error('Historical Co-op roster read failed');return {rows:data as CoopRosterRow[],count};
    },
    async coopGames(season){
      const {supabase}=await import('./supabase');
      const {data,error,count}=await supabase.from('matches').select(columns,{count:'exact'}).eq('season',season).eq('participant_type','team').eq('competition','iron-coop-cup').order('id').limit(COOP_GAME_LIMIT+1);
      if(error||!data)throw Error('Historical Co-op games read failed');return {rows:data as SeasonCabinetRow[],count};
    },
    archive,
  },new Map(players.map(p=>[p.id,p.nickname])));
}

/** Dev-only read of public sports data, never the private cabinet or Auth. */
export async function loadLocalCabinetHistoryPreview(){
  if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_CABINET_HISTORY_PREVIEW!=='true')throw Error('Preview disabled');
  const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??'');
  if(url.origin!=='https://mrihbcbmpzenhepaglcm.supabase.co'||url.pathname!=='/'||url.username||url.password||url.search||url.hash)throw Error('Unexpected public source');
  const playerId='andrew-sm';
  const history=await readPublicHistory(playerId,async()=>{
    const [{default:archiveJson},{validateHistoricalArchive}]=await Promise.all([import('../data/interseason-history.json'),import('./interseason-history.mjs')]);
    return validateHistoricalArchive(archiveJson as import('./interseason-history.mjs').HistoricalArchive,players).events;
  });
  let images:import('./player-cabinet-images.mjs').CabinetImages={kind:'unavailable'};
  try{
    // The public emblem metadata table is server-readable only. This is an exact
    // read of the fixed public player, not an owner inventory or private data read.
    const {supabaseAdmin}=await import('./supabase-admin');
    const {projectCabinetImages}=await import('./player-cabinet-images.mjs');
    const {data,error,count}=await supabaseAdmin.from('player_emblems').select('player_id,image_path',{count:'exact'}).eq('player_id',playerId).limit(2);
    if(!error&&data)images=projectCabinetImages(playerId,{rows:data,count},{rows:[],count:0},{rows:[],count:0},false);
  }catch{/* Only the public emblem can be absent; historical data remain independent. */}
  return {history,images};
}
