import 'server-only';
import sharp from 'sharp';
import { supabaseAdmin } from './supabase-admin';
import { optimizePlayerImage } from './player-image-adapters.mjs';
import { createPlayerImageIntentAdapters,createPlayerImageIntentService } from './player-image-intent-v4.mjs';
import { CABINET_IMAGE_SLOTS } from './player-cabinet-images.mjs';
import { parseIntentHistory,type IntentCommand,type IntentUploadCommand } from './player-image-intent-command.mjs';
import type {ImageActor} from './player-image-operation.mjs';

/** Only after verified owner/admin and exact target. No v1 fallback or automatic cleanup. */
export async function dispatchVerifiedImageIntent(playerId:string,actor:ImageActor,command:IntentCommand|IntentUploadCommand) {
  const service=createPlayerImageIntentService(createPlayerImageIntentAdapters(supabaseAdmin,(bytes,mime,settings)=>optimizePlayerImage(sharp,bytes,mime,settings)));
  const target={playerId,actor};
  if(command.mode==='inventory'){
    const slots=await Promise.all(CABINET_IMAGE_SLOTS.map(slot=>service.snapshot({...target,slot})));
    return slots.every(s=>s.status==='ready')?{status:'ready',playerId,slots}:{status:'unavailable'};
  }
  if(command.mode==='history'){
    const {data,error,count}=await supabaseAdmin.from('il_player_image_intents').select('id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id,issued_at',{count:'exact'})
      .eq('player_id',playerId).eq('actor_kind',actor.kind).eq('actor_user_id',actor.userId).eq('actor_discord_id',actor.discordId).order('issued_at',{ascending:false}).order('id',{ascending:false}).limit(20);
    if(error||count===null||!Array.isArray(data)||data.some(r=>r.player_id!==playerId||r.actor_kind!==actor.kind||r.actor_user_id!==actor.userId||r.actor_discord_id!==actor.discordId))return {status:'unavailable'};
    const result={status:'history',playerId,total:count,truncated:count>20,receipts:data.map(r=>({intentId:r.id,slot:r.slot,action:r.action,issuedAt:r.issued_at}))};
    return parseIntentHistory(playerId,result)??{status:'unavailable'};
  }
  if(command.mode==='issue')return service.issue({...target,...command});
  if(command.mode==='inspect'||command.mode==='cancel')return service.inspect({...target,...command},command.mode==='cancel');
  if(command.mode==='consume')return service.consume({...target,...command});
  return {status:'invalid'};
}
