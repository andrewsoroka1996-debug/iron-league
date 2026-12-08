// Internal recovery policy. No timeout implies safety. Never retry an upload or commit on behalf of a player.
import {createHash} from 'node:crypto';
import {storedImageOperation,cleanRetiredPlayerImages} from './player-image-operation.mjs';
import {validImagePlayerId} from './player-image-adapters.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validUuid=v=>typeof v==='string'&&v.length===36&&uuid.test(v);
const validAdmin=a=>a?.kind==='admin'&&validUuid(a.userId)&&typeof a.discordId==='string'&&/^[0-9]{17,20}$/.test(a.discordId)&&!/[\r\n]/.test(a.discordId);
export const RECOVERY_ATTESTATION='writers-drained-and-storage-settled';
export function imageRecoverySwitches(env,cutoverImplemented) {
  return cutoverImplemented===true && env.IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY==='true' &&
    env.IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED==='false' && env.IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE==='true';
}
// Password stays in the request handler, never in a snapshot or hash.
export function parseImageRecoveryCommand(body) {
  if(!body||typeof body!=='object'||Array.isArray(body))return null;
  const {mode,password}=body;
  if(typeof password!=='string'||password.length<1||password.length>512)return null;
  const keys=mode==='list'?['mode','password','playerId']:mode==='preview'?['mode','password','operationId']:
    mode==='abort'?['mode','password','operationId','previewHash','attestation']:mode==='cleanup'?['mode','password','attestation']:[];
  if(!keys.length||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))return null;
  if(mode==='list')return validImagePlayerId(body.playerId)?{mode,playerId:body.playerId}:null;
  if(mode==='cleanup')return body.attestation===RECOVERY_ATTESTATION?{mode,attestation:body.attestation}:null;
  if(!validUuid(body.operationId))return null;
  if(mode==='preview')return {mode,operationId:body.operationId};
  return typeof body.previewHash==='string'&&body.previewHash.length===64&&/^[0-9a-f]{64}$/.test(body.previewHash)&&body.attestation===RECOVERY_ATTESTATION?
    {mode,operationId:body.operationId,previewHash:body.previewHash,attestation:body.attestation}:null;
}
const publicOp=({id,playerId,slot,action,bucket,oldPath,newPath,state,resolvedAt})=>({id,playerId,slot,action,bucket,oldPath,newPath,state,resolvedAt});
const stableOp=o=>[o.id,o.playerId,o.slot,o.action,o.actor.kind,o.actor.userId,o.actor.discordId,o.bucket,o.oldPath,o.newPath];
const hash=(o,actor)=>createHash('sha256').update(JSON.stringify([stableOp(o),o.state,o.resolvedAt,actor.userId,actor.discordId])).digest('hex');
const sameOp=(a,b)=>JSON.stringify(stableOp(a))===JSON.stringify(stableOp(b));
const unavailable=()=>({status:'unavailable'});
async function read(deps,id){const row=await deps.readOperation(id);if(row===null)return null;const o=storedImageOperation(row);if(!o||o.id!==id)throw new Error('Invalid operation');return o;}
export async function listPendingPlayerImages(playerId,deps) {
  if(!validImagePlayerId(playerId))return {status:'invalid'};
  try {
    const {rows,count}=await deps.listPending(playerId);
    if(!Array.isArray(rows)||rows.length>3||count!==rows.length)return unavailable();
    const ops=rows.map(storedImageOperation);
    if(ops.some(o=>!o||o.playerId!==playerId||o.state!=='pending')||new Set(ops.map(o=>o.slot)).size!==ops.length||new Set(ops.map(o=>o.id)).size!==ops.length)return unavailable();
    return {status:'ok',operations:ops.map(publicOp)};
  }catch{return unavailable();}
}
/** Caller MUST verify maintenance and external writer/Storage quiescence; the attestation is not technical proof. */
export async function recoverPlayerImage(command,actor,deps) {
  if(!validAdmin(actor)||!command||typeof command!=='object')return {status:'invalid'};
  if(command.mode==='list')return listPendingPlayerImages(command.playerId,deps);
  if(command.mode==='cleanup'){
    if(command.attestation!==RECOVERY_ATTESTATION)return {status:'invalid'};
    try{return {status:'cleanup',...await cleanRetiredPlayerImages(deps)};}catch{return unavailable();}
  }
  if(!['preview','abort'].includes(command.mode)||!validUuid(command.operationId)||
    (command.mode==='abort'&&(command.attestation!==RECOVERY_ATTESTATION||typeof command.previewHash!=='string')))return {status:'invalid'};
  let op;
  try{op=await read(deps,command.operationId);}catch{return unavailable();}
  if(!op)return {status:'not_found'}; // Missing row is NOT proof that a timed-out begin has settled.
  if(command.mode==='preview')return {status:op.state,operation:publicOp(op),...(op.state==='pending'?{previewHash:hash(op,actor)}:{})};
  if(op.state!=='pending'||command.previewHash!==hash(op,actor))return {status:'stale'};
  // Only abort, preserving the old pointer. No upload, commit, or immediate deletion.
  let resolved;
  try{resolved=storedImageOperation(await deps.resolve({...op,actor},'abort'));}catch{/* reconcile once */}
  if(!resolved||!sameOp(op,resolved)||resolved.state==='pending'){
    try{resolved=await read(deps,op.id);}catch{return {status:'uncertain'};}
  }
  if(!resolved||!sameOp(op,resolved)||resolved.state==='pending')return {status:'uncertain'};
  // A concurrent commit must never be reported as an abort.
  return {status:resolved.state,operation:publicOp(resolved)};
}
