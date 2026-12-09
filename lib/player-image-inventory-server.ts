import 'server-only';
import { validImagePlayerId } from './player-image-adapters.mjs';
import { loadCabinetImages, type CabinetImages } from './player-cabinet-images.mjs';

/** Internal only: caller must independently authorize the exact target and schema. */
export async function loadAuthorizedImageInventory(playerId:string,canWrite:boolean):Promise<CabinetImages>{
  if(!validImagePlayerId(playerId))return {kind:'unavailable'};
  try{
    const {supabaseAdmin}=await import('./supabase-admin');
    const checked=(r:{data:unknown;error:unknown;count:number|null})=>{if(r.error||!Array.isArray(r.data))throw Error('Image inventory unavailable');return {rows:r.data,count:r.count};};
    return await loadCabinetImages(playerId,true,canWrite,{
      emblems:async id=>checked(await supabaseAdmin.from('player_emblems').select('player_id,image_path',{count:'exact'}).eq('player_id',id).limit(2)),
      images:async id=>checked(await supabaseAdmin.from('il_player_profile_images').select('player_id,slot,image_path',{count:'exact'}).eq('player_id',id).limit(3)),
      pending:async id=>checked(await supabaseAdmin.from('il_player_image_operations').select('id,player_id,slot,state,old_path',{count:'exact'}).eq('player_id',id).eq('state','pending').limit(4)),
    });
  }catch{return {kind:'unavailable'};}
}
