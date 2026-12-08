// Internal server adapters. No credentials or network initialization in this module.
import { MAX_IMAGE_BYTES, imageSignature } from './player-image-operation.mjs';
// Shared source fence for both the owner API and its cabinet UI. Do not open before admin cutover and runtime review.
export const ADMIN_CUTOVER_IMPLEMENTED=false;
export const IMAGE_MULTIPART_MAX_BYTES = MAX_IMAGE_BYTES + 32 * 1024;
export function imageWriteSwitches(env, cutoverImplemented) {
  return cutoverImplemented === true && env.IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY === 'true' &&
    env.IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED === 'true' &&
    (env.IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE === undefined || env.IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE === 'false');
}
export function validImagePlayerId(id) {
  return typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id) && !/[\r\n]/.test(id);
}
export async function parsePlayerImageForm(form) {
  const slot=form.get('slot'), action=form.get('action');
  if (!['emblem','game_profile','main_squad'].includes(slot) || !['replace','delete'].includes(action)) return null;
  const expected = action==='replace' ? ['slot','action','file'] : ['slot','action'];
  const keys = [...form.keys()];
  if (keys.length!==expected.length || expected.some(key=>form.getAll(key).length!==1) || keys.some(key=>!expected.includes(key))) return null;
  if (action==='delete') return {slot,action};
  const file=form.get('file');
  if (!(file instanceof File) || file.size<=0 || file.size>MAX_IMAGE_BYTES) return null;
  const bytes=new Uint8Array(await file.arrayBuffer());
  return imageSignature(bytes,file.type) ? {slot,action,bytes,mime:file.type} : null;
}

/** Decode a single still image; no EXIF/GPS or other input metadata is retained. */
export async function optimizePlayerImage(sharp,bytes,mime,settings) {
  if (!imageSignature(bytes,mime)) throw new Error('Invalid image');
  const options={limitInputPixels:settings.limitInputPixels,failOn:'warning',pages:1};
  const input=Buffer.from(bytes);
  const decoder=sharp(input,options);
  const metadata=await decoder.metadata();
  const expected={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp'}[mime];
  if (metadata.format!==expected || !Number.isSafeInteger(metadata.width) || !Number.isSafeInteger(metadata.height) ||
      metadata.width<1 || metadata.height<1 || metadata.width*metadata.height>settings.limitInputPixels ||
      (metadata.pages!==undefined && metadata.pages!==1)) throw new Error('Invalid image metadata');
  const {data,info}=await decoder.rotate().resize({width:settings.width,height:settings.height,fit:settings.fit,withoutEnlargement:settings.withoutEnlargement})
    .webp({quality:settings.quality,alphaQuality:settings.alphaQuality,effort:settings.effort}).toBuffer({resolveWithObject:true});
  if (info.format!=='webp' || !Number.isSafeInteger(info.width) || !Number.isSafeInteger(info.height) || info.width<1 || info.height<1 ||
      info.width>settings.width || info.height>settings.height || !imageSignature(data,'image/webp')) throw new Error('Invalid optimized image');
  return data;
}

// Never retry begin/upload on transport errors. The engine reconciles only terminal DB state.
export function createPlayerImageAdapters(client,optimize) {
  const rpc=async(name,args)=>{
    const {data,error}=await client.rpc(name,args);
    if(error) throw new Error('Image RPC failed');
    return data;
  };
  const actor=op=>({p_kind:op.actor.kind,p_user:op.actor.userId,p_discord:op.actor.discordId});
  const operationFields='id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id,bucket,state,old_path,new_path,resolved_at';
  return {
    begin:op=>rpc('il_player_image_begin_v1',{p_id:op.id,p_player:op.playerId,p_slot:op.slot,p_action:op.action,...actor(op)}),
    resolve:(op,resolution)=>rpc('il_player_image_resolve_v1',{p_id:op.id,p_resolution:resolution,...actor(op)}),
    readOperation:async id=>{
      const {data,error}=await client.from('il_player_image_operations').select(operationFields).eq('id',id).maybeSingle();
      if(error) throw new Error('Image status unavailable');
      return data;
    },
    listPending:async playerId=>{
      const {data,error,count}=await client.from('il_player_image_operations').select(operationFields,{count:'exact'}).eq('player_id',playerId).eq('state','pending').order('slot').limit(4);
      if(error) throw new Error('Image status unavailable');
      return {rows:data,count};
    },
    optimize,
    upload:async(bucket,path,bytes)=>{
      const {data,error}=await client.storage.from(bucket).upload(path,bytes,{contentType:'image/webp',upsert:false,cacheControl:'3600'});
      if(error || data?.path!==path) throw new Error('Image upload unconfirmed');
    },
    candidates:()=>rpc('il_player_image_cleanup_candidates_v1',{}),
    remove:async(bucket,path)=>{
      const {error}=await client.storage.from(bucket).remove([path]);
      if(error) throw new Error('Image removal unconfirmed');
    },
    ack:(bucket,path)=>rpc('il_player_image_cleanup_ack_v1',{p_bucket:bucket,p_path:path}),
  };
}
