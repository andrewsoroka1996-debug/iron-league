import 'server-only';
import { players } from '../data/players';
import { dynamicProfilesEnabled } from './dynamic-player-profiles-server';
import { validImagePlayerId } from './player-image-adapters.mjs';
import { classifyAdminImageTarget, type AdminImageTarget } from './player-image-admin-policy.mjs';

/** Internal only: call after canonical request, verified admin, password and admission.
 * The RPC repeats the exclusive-catalogue check in its own transaction. */
export async function resolveAdminImageTarget(playerId:string):Promise<AdminImageTarget>{
  if(!validImagePlayerId(playerId))return 'unknown';
  try{
    const {supabaseAdmin}=await import('./supabase-admin');
    const [legacy,dynamic]=await Promise.all([
      supabaseAdmin.from('il_legacy_players').select('id',{count:'exact'}).eq('id',playerId).limit(2),
      supabaseAdmin.from('player_profiles').select('id,nickname',{count:'exact'}).eq('id',playerId).limit(2),
    ]);
    if(legacy.error||dynamic.error)return 'unavailable';
    return classifyAdminImageTarget(playerId,players,dynamicProfilesEnabled(),{rows:legacy.data,count:legacy.count},{rows:dynamic.data,count:dynamic.count});
  }catch{return 'unavailable';}
}
