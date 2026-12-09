import 'server-only';
import { players } from '../data/players';
import { dynamicProfilesEnabled } from './dynamic-player-profiles-server';
import { loadAdminImageCatalog, type AdminImageCatalog } from './player-image-admin-read.mjs';

/** Internal: verified admin, password and shared schema gate required at caller. */
export async function loadVerifiedAdminImageCatalog():Promise<AdminImageCatalog>{
  try{
    const {supabaseAdmin}=await import('./supabase-admin');
    const checked=(r:{data:unknown;error:unknown;count:number|null})=>{if(r.error||!Array.isArray(r.data))throw Error('Catalogue unavailable');return {rows:r.data,count:r.count};};
    return await loadAdminImageCatalog(players,dynamicProfilesEnabled(),{
      legacy:async(start,end)=>checked(await supabaseAdmin.from('il_legacy_players').select('id',{count:'exact'}).order('id',{ascending:true}).range(start,end)),
      dynamic:async(start,end)=>checked(await supabaseAdmin.from('player_profiles').select('id,nickname',{count:'exact'}).order('id',{ascending:true}).range(start,end)),
    });
  }catch{return {kind:'unavailable'};}
}
