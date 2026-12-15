// Maintenance-only orchestration; no credentials, no old RPC, no automatic retry.
import {createHash,randomUUID} from 'node:crypto';
import {storedImageOperation} from './player-image-operation.mjs';
import {intentUuid} from './player-image-intent-command.mjs';
import {validImagePlayerId} from './player-image-adapters.mjs';
import {RECOVERY_ATTESTATION} from './player-image-recovery.mjs';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const discord=v=>typeof v==='string'&&/^[0-9]{17,20}$/.test(v)&&!/\s/.test(v);
const validAdmin=a=>a?.kind==='admin'&&intentUuid(a.userId)&&discord(a.discordId);
const time=v=>typeof v==='string'&&v.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const unavailable=()=>({status:'unavailable'});
const uncertain=attemptId=>({status:'uncertain',...(attemptId?{attemptId}:{})});
const sameOp=(a,b)=>a&&b&&JSON.stringify([a.id,a.playerId,a.slot,a.action,a.actor,a.bucket,a.oldPath,a.newPath])===JSON.stringify([b.id,b.playerId,b.slot,b.action,b.actor,b.bucket,b.oldPath,b.newPath]);
export function parseMaintenanceCommand(v){
 if(!object(v)||!validImagePlayerId(v.playerId))return null;
 if(v.mode==='audit'&&exact(v,['mode','playerId']))return {mode:'audit',playerId:v.playerId};
 if(!intentUuid(v.operationId))return null;
 if(v.mode==='detail'&&exact(v,['mode','playerId','operationId']))return {mode:v.mode,playerId:v.playerId,operationId:v.operationId};
 if(v.attestation!==RECOVERY_ATTESTATION||typeof v.previewHash!=='string'||v.previewHash.length!==64||!/^[0-9a-f]{64}$/.test(v.previewHash))return null;
 const common=['mode','playerId','operationId','previewHash','attestation'];
 if(['abort','cleanup'].includes(v.mode)&&exact(v,common))return {mode:v.mode,playerId:v.playerId,operationId:v.operationId,previewHash:v.previewHash,attestation:v.attestation};
 if(v.mode==='reconcile'&&exact(v,[...common,'attemptId','observation'])&&intentUuid(v.attemptId)&&['present','absent'].includes(v.observation))return {...v};
 return null;
}
function resolutionFor(op,row,allowRemovedActor=false){
 if(op.state==='pending')return row===null?{ok:true,resolver:null}:null;
 if(!row||row.operation_id!==op.id||row.resolution!==op.state||row.resolved_at!==op.resolvedAt||!['player','admin'].includes(row.resolver_kind)||!((intentUuid(row.resolver_user_id)&&discord(row.resolver_discord_id))||(allowRemovedActor&&['committed','aborted'].includes(op.state)&&row.resolver_user_id===null&&row.resolver_discord_id===null))||!['resolve','begin_noop'].includes(row.source)||(row.source==='begin_noop'&&op.state!=='committed'))return null;
 return {ok:true,resolver:{kind:row.resolver_kind,userId:row.resolver_user_id,discordId:row.resolver_discord_id,source:row.source}};
}
/** Exact resolver records; inconsistent multi-query observations are unavailable, not a fabricated audit. */
export async function enrichImageAudit(audit,readResolutions){
 if(audit.kind!=='ready')return audit;
 try{
  const rows=await readResolutions(audit.operations.map(o=>o.id));
  if(!Array.isArray(rows)||rows.length>audit.operations.length||new Set(rows.map(r=>r.operation_id)).size!==rows.length||rows.some(r=>!audit.operations.some(o=>o.id===r.operation_id)))throw Error('Invalid audit');
  const operations=audit.operations.map(op=>{
   const checked=resolutionFor(op,rows.find(r=>r.operation_id===op.id)??null,true);if(!checked)throw Error('Resolution drift');
   return {...op,resolvedBy:checked.resolver};
  });
  return {...audit,operations};
 }catch{return {kind:'unavailable'};}
}
function attemptProjection(row,op,path){
 if(!object(row)||!intentUuid(row.id)||row.operation_id!==op.id||row.bucket!==op.bucket||row.image_path!==path||!intentUuid(row.started_user_id)||!discord(row.started_discord_id)||!time(row.started_at)||!['started','uncertain','acknowledged','present_after_drain'].includes(row.state))return null;
 const terminal=['acknowledged','present_after_drain'].includes(row.state);
 if(terminal?(!intentUuid(row.resolved_user_id)||!discord(row.resolved_discord_id)||!time(row.resolved_at)||!(row.state==='acknowledged'?['api_removed','reconciled_absent'].includes(row.outcome):row.outcome==='reconciled_present')):(row.resolved_user_id!==null||row.resolved_discord_id!==null||row.resolved_at!==null||row.outcome!==null))return null;
 return {attemptId:row.id,state:row.state,startedAt:row.started_at,startedBy:{userId:row.started_user_id,discordId:row.started_discord_id},resolvedAt:row.resolved_at,resolvedBy:terminal?{userId:row.resolved_user_id,discordId:row.resolved_discord_id}:null,outcome:row.outcome};
}
async function detail(command,actor,deps){
 const op=storedImageOperation(await deps.readOperation(command.operationId));
 if(!op||op.id!==command.operationId||op.playerId!==command.playerId)return null;
 const binding=await deps.readBinding(op.id);
 if(!binding||binding.id!==op.id||binding.operation_id!==op.id||binding.player_id!==op.playerId||binding.slot!==op.slot||binding.action!==op.action||binding.actor_kind!==op.actor.kind||binding.actor_user_id!==op.actor.userId||binding.actor_discord_id!==op.actor.discordId)return null;
 const checked=resolutionFor(op,await deps.readResolution(op.id));if(!checked)return null;
 const path=op.state==='pending'?null:op.state==='committed'?op.oldPath:op.newPath;
 const queue=await deps.readQueue(op.id);
 if(path===null?queue!==null:(!queue||queue.operation_id!==op.id||queue.bucket!==op.bucket||queue.image_path!==path||!(queue.cleaned_at===null||time(queue.cleaned_at))))return null;
 const raw=await deps.readAttempts(op.id);
 if(!object(raw)||!Array.isArray(raw.rows)||!Number.isSafeInteger(raw.count)||raw.count!==raw.rows.length||raw.count>50||(path===null&&raw.count!==0))return null;
 const attempts=raw.rows.map(r=>attemptProjection(r,op,path));
 if(attempts.some(a=>!a)||new Set(attempts.map(a=>a.attemptId)).size!==attempts.length)return null;
 const active=attempts.filter(a=>a.state!=='present_after_drain');
 if(active.length>1||(queue&&((queue.cleaned_at!==null)!==(active[0]?.state==='acknowledged'))))return null;
 const view={status:'detail',operationId:op.id,playerId:op.playerId,slot:op.slot,action:op.action,state:op.state,initiatedBy:op.actor,resolvedBy:checked.resolver,retired:queue?{bucket:queue.bucket,path:queue.image_path,cleanedAt:queue.cleaned_at}:null,attempts};
 // Only internal values are hashed; the exact actor and immutable operation bind the confirmation.
 const previewHash=hash([op,checked,queue,attempts,actor]);
 return {op,queue,active:active[0]??null,view:{...view,previewHash}};
}
/** Admin has confirmed external drain before any write. A timeout is not proof. */
export async function runImageMaintenance(input,actor,deps){
 const command=parseMaintenanceCommand(input);
 if(!validAdmin(actor)||!command||command.mode==='audit')return {status:'invalid'};
 let d;
 try{d=await detail(command,actor,deps);}catch{return unavailable();}
 if(!d)return unavailable();
 if(command.mode==='detail')return d.view;
 if(command.previewHash!==d.view.previewHash)return {status:'stale'};
 if(command.mode==='abort'){
  if(d.op.state!=='pending')return {status:'stale'};
  try{const r=storedImageOperation(await deps.abort(d.op.id,actor));if(sameOp(d.op,r)&&r.state!=='pending')return {status:r.state,operationId:r.id};}catch{/* read actual result once */}
  try{const r=await detail(command,actor,deps);if(r&&sameOp(d.op,r.op)&&r.op.state!=='pending')return {status:r.op.state,operationId:r.op.id};}catch{/* unknown */}
  return uncertain();
 }
 if(!d.queue||d.queue.cleaned_at!==null)return {status:'stale'};
 if(command.mode==='reconcile'){
  if(!d.active||!['started','uncertain'].includes(d.active.state)||d.active.attemptId!==command.attemptId)return {status:'stale'};
  try{
   const result=await deps.finish(command.attemptId,command.observation==='present'?'reconciled_present':'reconciled_absent',actor);
   if(result?.attemptId===command.attemptId&&['acknowledged','present_after_drain'].includes(result.state)&&typeof result.changed==='boolean')return {status:result.state,attemptId:command.attemptId};
  }catch{/* reconcile manually; no automatic retry */}
  return uncertain(command.attemptId);
 }
 if(command.mode!=='cleanup'||d.active)return {status:'stale'};
 const id=randomUUID();let grant;
 try{grant=await deps.claim(id,d.op.id,actor);}catch{return uncertain(id);}
 if(!exact(grant,['created','attemptId','state','bucket','path'])||grant.created!==true||grant.attemptId!==id||grant.state!=='started'||grant.bucket!==d.queue.bucket||grant.path!==d.queue.image_path)return uncertain(id);
 // Positive exact response is required. Any transport/response ambiguity is journaled as uncertain.
 let removed=false;
 try{removed=await deps.remove(grant.bucket,grant.path)===true;}catch{/* no retry */}
 try{
  const result=await deps.finish(id,removed?'api_removed':'uncertain',actor);
  if(removed&&result?.attemptId===id&&result.state==='acknowledged'&&result.outcome==='api_removed'&&typeof result.changed==='boolean')return {status:'acknowledged',attemptId:id};
 }catch{/* durable attempt retained */}
 return uncertain(id);
}
export function createImageMaintenanceAdapters(client){
 const rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw Error('Recovery unavailable');return data;};
 const single=async(table,fields,col,id)=>{const {data,error}=await client.from(table).select(fields).eq(col,id).maybeSingle();if(error)throw Error('Recovery read unavailable');return data;};
 const args=a=>({p_user:a.userId,p_discord:a.discordId,p_attestation:RECOVERY_ATTESTATION});
 const resFields='operation_id,resolver_kind,resolver_user_id,resolver_discord_id,resolution,source,resolved_at';
 return {
  readOperation:id=>single('il_player_image_operations','id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id,bucket,state,old_path,new_path,resolved_at','id',id),
  readBinding:id=>single('il_player_image_intents','id,operation_id,player_id,slot,action,actor_kind,actor_user_id,actor_discord_id','id',id),
  readResolution:id=>single('il_player_image_resolutions',resFields,'operation_id',id),
  readResolutions:async ids=>{if(!ids.length)return [];const {data,error}=await client.from('il_player_image_resolutions').select(resFields).in('operation_id',ids).limit(51);if(error)throw Error('Audit unavailable');return data;},
  readQueue:id=>single('il_player_image_cleanup','operation_id,bucket,image_path,cleaned_at','operation_id',id),
  readAttempts:async id=>{const {data,error,count}=await client.from('il_player_image_cleanup_attempts').select('id,operation_id,bucket,image_path,started_at,started_user_id,started_discord_id,state,resolved_at,resolved_user_id,resolved_discord_id,outcome',{count:'exact'}).eq('operation_id',id).order('started_at').order('id').limit(51);if(error)throw Error('Cleanup history unavailable');return {rows:data,count};},
  abort:(id,a)=>rpc('il_player_image_intent_resolve_v4',{p_id:id,p_resolution:'abort',p_kind:'admin',p_user:a.userId,p_discord:a.discordId}),
  claim:(id,operationId,a)=>rpc('il_player_image_cleanup_claim_v3',{p_attempt:id,p_operation:operationId,...args(a)}),
  finish:(id,outcome,a)=>rpc('il_player_image_cleanup_finish_v3',{p_attempt:id,p_outcome:outcome,...args(a)}),
  remove:async(bucket,path)=>{const {data,error}=await client.storage.from(bucket).remove([path]);return !error&&Array.isArray(data)&&data.length===1&&data[0]?.name===path;},
 };
}
