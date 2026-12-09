import 'server-only';
import { accountWriteEnabled } from './player-account-request-policy';
import { playerCabinetEnabled } from './player-cabinet-interseason.mjs';
import { ADMIN_CUTOVER_IMPLEMENTED,imageWriteSwitches,validImagePlayerId } from './player-image-adapters.mjs';
import type { CabinetImages } from './player-cabinet-images.mjs';

/** Internal only: caller has verified the linked owner and canonical production session.
 * No service-role import or image schema read before the shared source fence and schema gate. */
export async function loadVerifiedCabinetImages(playerId:string):Promise<CabinetImages>{
  if(!ADMIN_CUTOVER_IMPLEMENTED || !playerCabinetEnabled(process.env) || !accountWriteEnabled(process.env) || process.env.IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY!=='true')return {kind:'not-ready'};
  if(!validImagePlayerId(playerId))return {kind:'unavailable'};
  try{
    const {loadAuthorizedImageInventory}=await import('./player-image-inventory-server');
    return await loadAuthorizedImageInventory(playerId,imageWriteSwitches(process.env,ADMIN_CUTOVER_IMPLEMENTED));
  }catch{return {kind:'unavailable'};}
}
