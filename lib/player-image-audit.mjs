// Internal read-only audit projection. No live imports, no recovery or cleanup actions.
import {storedHistoricalImageOperation} from './player-image-operation.mjs';
import {validImagePlayerId} from './player-image-adapters.mjs';
export const IMAGE_AUDIT_LIMIT=50;
const uuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const slots=['emblem','game_profile','main_squad'];
const states=['pending','committed','aborted'];
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fields='id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id,bucket,state,old_path,new_path,created_at,resolved_at';
const timestamp=v=>typeof v==='string'&&v.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
export function parseImageAuditFilters(value){
  if(!object(value)||Object.keys(value).some(k=>!['playerId','operationId','slot','state'].includes(k)))return null;
  const out={};
  if(Object.hasOwn(value,'playerId')){if(!validImagePlayerId(value.playerId))return null;out.playerId=value.playerId;}
  if(Object.hasOwn(value,'operationId')){if(!uuid(value.operationId))return null;out.operationId=value.operationId;}
  if(Object.hasOwn(value,'slot')){if(!slots.includes(value.slot))return null;out.slot=value.slot;}
  if(Object.hasOwn(value,'state')){if(!states.includes(value.state))return null;out.state=value.state;}
  return out;
}
const unavailable=()=>({kind:'unavailable'});
/** Caller must be a verified admin. The list is a bounded observation, not proof of quiescence. */
export async function loadImageOperationAudit(filters,readRows){
  const query=parseImageAuditFilters(filters);
  if(!query)return {kind:'invalid'};
  try{
    const result=await readRows(query);
    if(!object(result)||!Array.isArray(result.rows)||!Number.isSafeInteger(result.count)||result.count<0||
       result.rows.length!==Math.min(IMAGE_AUDIT_LIMIT,result.count)||(query.operationId&&result.count>1))return unavailable();
    const ids=new Set(),pending=new Set(),operations=[];let previous=Infinity;
    for(const row of result.rows){
      const op=storedHistoricalImageOperation(row);
      if(!op||ids.has(op.id)||!timestamp(row.created_at)||
         (op.resolvedAt!==null&&(!timestamp(op.resolvedAt)||Date.parse(op.resolvedAt)<Date.parse(row.created_at)))||
         (query.playerId&&op.playerId!==query.playerId)||(query.operationId&&op.id!==query.operationId)||
         (query.slot&&op.slot!==query.slot)||(query.state&&op.state!==query.state))return unavailable();
      const created=Date.parse(row.created_at);
      if(created>previous)return unavailable();previous=created;ids.add(op.id);
      const key=`${op.playerId}:${op.slot}`;
      if(op.state==='pending'){if(pending.has(key))return unavailable();pending.add(key);}
      operations.push({id:op.id,playerId:op.playerId,slot:op.slot,action:op.action,state:op.state,
        createdAt:row.created_at,resolvedAt:op.resolvedAt,initiatedBy:op.actor,resolvedBy:null});
    }
    return {kind:'ready',operations,total:result.count,truncated:result.count>IMAGE_AUDIT_LIMIT};
  }catch{return unavailable();}
}
/** Internal adapter, no mutation methods. Exact count and bounded latest rows, no pagination claim. */
export async function readImageOperationAudit(client,filters){
  return loadImageOperationAudit(filters,async query=>{
    let read=client.from('il_player_image_operations').select(fields,{count:'exact'});
    if(query.playerId)read=read.eq('player_id',query.playerId);
    if(query.operationId)read=read.eq('id',query.operationId);
    if(query.slot)read=read.eq('slot',query.slot);
    if(query.state)read=read.eq('state',query.state);
    const {data,error,count}=await read.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(IMAGE_AUDIT_LIMIT);
    if(error)throw Error('Image audit unavailable');
    return {rows:data,count};
  });
}
