// Isolated server-side protocol. No live client, environment, route or automatic cleanup.
import {randomUUID} from 'node:crypto';
import {imageSignature,imageSettings,storedImageOperation} from './player-image-operation.mjs';
import {publicProfileImageUrl} from './player-cabinet-images.mjs';

const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const player=v=>typeof v==='string'&&/^[a-z0-9-]{1,80}$/.test(v)&&!/[\r\n]/.test(v);
const slots=['emblem','game_profile','main_squad'];
const action=v=>v==='replace'||v==='delete';
const actor=v=>object(v)&&['player','admin'].includes(v.kind)&&uuid(v.userId)&&typeof v.discordId==='string'&&/^[0-9]{17,20}$/.test(v.discordId)&&!/[\r\n]/.test(v.discordId);
const target=v=>object(v)&&player(v.playerId)&&slots.includes(v.slot)&&actor(v.actor);
const binding=v=>target(v)&&action(v.action)&&uuid(v.intentId);
const generation=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&!/[\r\n]/.test(v)&&(v.length<19||v<='9223372036854775807');
const issuable=v=>generation(v)&&v!=='9223372036854775807';
const timestamp=v=>typeof v==='string'&&v.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const copyTarget=v=>({playerId:v.playerId,slot:v.slot,actor:{kind:v.actor.kind,userId:v.actor.userId,discordId:v.actor.discordId}});
const copyBinding=v=>({...copyTarget(v),action:v.action,intentId:v.intentId});
const outcome=(status,intentId)=>({status,intentId});
const uncertain=id=>outcome('uncertain',id);
const invalid=()=>({status:'invalid'});
const consumedStates=['pending','committed','aborted'];
const unusedStates=['issued','cancelled','expired','stale'];
const terminal=v=>v==='committed'||v==='aborted';

function currentUrl(p,slot,path){
  if(path===null)return null;
  if(slot!=='emblem')return publicProfileImageUrl(p,slot,path);
  if(typeof path!=='string'||path.length>512||!path.startsWith(p+'/')||! /^[a-z0-9-]+\/[a-z0-9_./-]+$/.test(path)||/[\r\n]/.test(path)||path.split('/').some(x=>!x||x==='.'||x==='..'))return null;
  return `https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/${path}`;
}
function statusReply(row,id){
  if(!object(row)||row.intentId!==id)return null;
  if(consumedStates.includes(row.state)&&exact(row,['intentId','state','operationId'])&&row.operationId===id)return outcome(row.state,id);
  if(unusedStates.includes(row.state)&&exact(row,['intentId','state','expiresAt'])&&timestamp(row.expiresAt))return {...outcome(row.state,id),expiresAt:row.expiresAt};
  return null;
}
function boundRow(row,b){
  return exact(row,['id','player_id','slot','action','actor_kind','actor_user_id','actor_discord_id'])&&row.id===b.intentId&&row.player_id===b.playerId&&row.slot===b.slot&&row.action===b.action&&row.actor_kind===b.actor.kind&&row.actor_user_id===b.actor.userId&&row.actor_discord_id===b.actor.discordId;
}
function operation(row,b){
  const op=storedImageOperation(row);
  return op&&op.id===b.intentId&&op.playerId===b.playerId&&op.slot===b.slot&&op.action===b.action&&op.actor.kind===b.actor.kind&&op.actor.userId===b.actor.userId&&op.actor.discordId===b.actor.discordId?op:null;
}
function sameOperation(a,b){return a&&b&&a.bucket===b.bucket&&a.oldPath===b.oldPath&&a.newPath===b.newPath;}

/** Caller must independently verify current owner/admin and exact target. Dependencies are trusted server adapters. */
export function createPlayerImageIntentService(deps){
  const readStatus=async(b,cancel)=>{
    // The immutable binding must be checked before inspect/cancel/consume, not after a mutation.
    if(!boundRow(await deps.readBinding(b.intentId),b))return uncertain(b.intentId);
    return statusReply(await deps.inspect(b,cancel),b.intentId)??uncertain(b.intentId);
  };
  return {
    async snapshot(input){
      if(!target(input))return invalid();
      const b=copyTarget(input);
      try{
        const r=await deps.snapshot(b);
        if(!exact(r,['version','pending','currentPath'])||typeof r.pending!=='boolean'||(r.pending?r.version!==null:!generation(r.version)))return {status:'unavailable'};
        const url=currentUrl(b.playerId,b.slot,r.currentPath);
        if(r.currentPath!==null&&url===null)return {status:'unavailable'};
        return {status:'ready',slot:b.slot,version:r.version,pending:r.pending,url};
      }catch{return {status:'unavailable'};}
    },
    async issue(input){
      if(!target(input)||!action(input.action)||!issuable(input.version))return invalid();
      const b={...copyTarget(input),action:input.action,intentId:randomUUID(),version:input.version};
      try{
        const r=statusReply(await deps.issue(b),b.intentId);
        // New server-generated ID; any unexpected outcome is uncertain, not authority to consume.
        return r?.status==='issued'?r:uncertain(b.intentId);
      }catch{return uncertain(b.intentId);}
    },
    async inspect(input,cancel=false){
      if(!binding(input)||typeof cancel!=='boolean')return invalid();
      const b=copyBinding(input);
      try{return await readStatus(b,cancel);}catch{return uncertain(b.intentId);}
    },
    async consume(input){
      if(!binding(input)||(input.action==='replace'?!imageSignature(input.bytes,input.mime):input.bytes!==undefined||input.mime!==undefined))return invalid();
      const b=copyBinding(input);
      const bytes=input.action==='replace'?new Uint8Array(input.bytes):undefined,mime=input.mime;
      let reserved;
      try{
        if(!boundRow(await deps.readBinding(b.intentId),b))return uncertain(b.intentId);
        reserved=await deps.consume(b);
      }catch{return uncertain(b.intentId);}
      if(!object(reserved))return uncertain(b.intentId);
      if(reserved.created===false){
        const {created,...rest}=reserved;
        const r=statusReply(rest,b.intentId);
        return r&&r.status!=='issued'?r:uncertain(b.intentId);
      }
      if(reserved.created!==true)return uncertain(b.intentId);
      const op=operation(reserved.operation,b);
      if(!op)return uncertain(b.intentId);
      if(op.state==='committed'&&exact(reserved,['created','operation','noop'])&&reserved.noop===true&&b.action==='delete'&&op.oldPath===null)return outcome('committed',b.intentId);
      if(!exact(reserved,['created','operation'])||op.state!=='pending'||(b.action==='delete'&&op.oldPath===null))return uncertain(b.intentId);
      const resolve=async resolution=>{
        try{
          const r=operation(await deps.resolve(b,resolution),b);
          if(sameOperation(op,r)&&terminal(r.state))return outcome(r.state,b.intentId);
        }catch{/* A lost resolve response may be reconciled once, not repeated. */}
        try{
          const r=await readStatus(b,false);
          if(terminal(r.status))return r;
        }catch{/* Unconfirmed terminal state. */}
        return uncertain(b.intentId);
      };
      if(b.action==='replace'){
        let optimized;
        try{
          optimized=await deps.optimize(bytes,mime,imageSettings(b.slot));
          if(!imageSignature(optimized,'image/webp'))throw Error('Invalid optimized image');
        }catch{return resolve('abort');} // No upload started.
        try{await deps.upload(op.bucket,op.newPath,optimized);}catch{return uncertain(b.intentId);}
      }
      return resolve('commit');
    },
  };
}

/** Fixed RPCs only. No legacy RPC fallback, direct DML, remove or cleanup method. */
export function createPlayerImageIntentAdapters(client,optimize){
  const rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw Error('Image intent RPC unavailable');return data;};
  const actorArgs=b=>({p_kind:b.actor.kind,p_user:b.actor.userId,p_discord:b.actor.discordId});
  const idArgs=b=>({p_id:b.intentId,...actorArgs(b)});
  return {
    snapshot:b=>rpc('il_player_image_intent_snapshot_v4',{p_player:b.playerId,p_slot:b.slot,...actorArgs(b)}),
    issue:b=>rpc('il_player_image_intent_issue_v4',{...idArgs(b),p_player:b.playerId,p_slot:b.slot,p_action:b.action,p_expected:b.version}),
    readBinding:async id=>{
      const {data,error}=await client.from('il_player_image_intents').select('id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id').eq('id',id).maybeSingle();
      if(error)throw Error('Image intent binding unavailable');return data;
    },
    inspect:(b,cancel)=>rpc('il_player_image_intent_inspect_v4',{...idArgs(b),p_cancel:cancel}),
    consume:b=>rpc('il_player_image_intent_consume_v4',idArgs(b)),
    resolve:(b,resolution)=>rpc('il_player_image_intent_resolve_v4',{...idArgs(b),p_resolution:resolution}),
    optimize,
    upload:async(bucket,path,bytes)=>{
      const {data,error}=await client.storage.from(bucket).upload(path,bytes,{contentType:'image/webp',upsert:false,cacheControl:'3600'});
      if(error||data?.path!==path)throw Error('Image upload unconfirmed');
    },
  };
}
