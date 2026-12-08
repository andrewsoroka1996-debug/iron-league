import 'server-only';
import type { PublicPlayer } from './dynamic-player-profiles-server';
import { ADMIN_CUTOVER_IMPLEMENTED } from './player-image-adapters.mjs';
import { loadPublicPlayerImages,publicPlayerImagesEnabled,type PublicPlayerImages } from './player-public-images.mjs';

/** Internal public-page reader. Caller has already resolved an approved public identity.
 * The new table denies browser roles, so the server projects only committed public pointers. */
export async function loadResolvedPublicPlayerImages(player:PublicPlayer):Promise<PublicPlayerImages>{
  const enabled=publicPlayerImagesEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED);
  if(!enabled)return {kind:'not-ready'};
  if(player.source!=='legacy'&&player.source!=='dynamic')return {kind:'unavailable'};
  return loadPublicPlayerImages(player.id,enabled,async id=>{
    const {supabaseAdmin}=await import('./supabase-admin');
    const {data,error,count}=await supabaseAdmin.from('il_player_profile_images')
      .select('player_id,slot,image_path',{count:'exact'}).eq('player_id',id).limit(3);
    if(error||!Array.isArray(data))throw Error('Public image inventory unavailable');
    return {rows:data,count};
  });
}
