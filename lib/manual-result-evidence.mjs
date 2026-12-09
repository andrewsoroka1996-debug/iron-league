// Server-only orchestration prototype: trusted admin authentication/admission and DB CAS adapter required.
import { randomUUID, createHash } from 'node:crypto';
import { resultUuid } from './player-result-v2-contract.mjs';
import { imageSignature, MAX_IMAGE_BYTES } from './player-image-operation.mjs';
import { parsePublicResultCard, proofGeneration, proofPath, PROOF_BUCKET } from './public-result-evidence.mjs';
const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const actorValid = a => obj(a) && resultUuid(a.userId) && typeof a.discordId === 'string' && !/[\r\n]/.test(a.discordId) && /^[0-9]{17,20}$/.test(a.discordId);
const cardEqual = (a,b) => a && b && ['key','participantType','a','b','goalsA','goalsB'].every(k=>a[k]===b[k]);
export function parseManualEvidenceDraft(raw){
 if(!obj(raw)||Object.keys(raw).length!==2||!Object.hasOwn(raw,'card')||!Object.hasOwn(raw,'generation')||!proofGeneration(raw.generation))return null;
 const card=parsePublicResultCard(raw.card);return card?{card,generation:raw.generation}:null;
}
function bound(row,op){
 return obj(row)&&row.id===op.id&&row.userId===op.actor.userId&&row.discordId===op.actor.discordId&&row.generation===op.generation&&cardEqual(parsePublicResultCard(row.card),op.card)&&row.path===op.path&&row.sha256===op.sha256&&row.bytes===op.bytes;
}
// No caller UUID, actor, path or state. On uncertain outcomes never retry a write, remove an object,
// or imply that the screenshot is public. DB adapter must grant upload only on newly created reservation.
export async function attachManualResultEvidence(enabled, actor, raw, bytes, mime, deps){
 if(enabled!==true)return {status:'disabled'};
 const draft=parseManualEvidenceDraft(raw);
 if(!actorValid(actor)||!draft||!imageSignature(bytes,mime))return {status:'invalid'};
 let optimized;try{optimized=await deps.optimize(bytes,mime);}catch{return {status:'invalid'};}
 if(!imageSignature(optimized,'image/webp')||optimized.byteLength>MAX_IMAGE_BYTES)return {status:'invalid'};
 const id=randomUUID();
 const op={id,actor:{userId:actor.userId,discordId:actor.discordId},...draft,path:proofPath('manual',id),sha256:createHash('sha256').update(optimized).digest('hex'),bytes:optimized.byteLength};
 const uncertain=()=>({status:'uncertain',receiptId:id});
 let reservation;try{reservation=await deps.reserve(op);}catch{return uncertain();}
 if(!bound(reservation,op)||reservation.state!=='reserved'||reservation.created!==true||reservation.current!==true)return uncertain();
 try{const ack=await deps.upload(PROOF_BUCKET,op.path,optimized);if(ack?.path!==op.path)return uncertain();}catch{return uncertain();}
 const ready=row=>bound(row,op)&&row.state==='ready'&&row.current===true&&row.metadataReady===true;
 try{if(ready(await deps.finalize(op)))return {status:'ready',receiptId:id};}catch{/* unknown finalization; one read only */}
 try{if(ready(await deps.inspect(op)))return {status:'ready',receiptId:id};}catch{/* remains uncertain */}
 return uncertain();
}
