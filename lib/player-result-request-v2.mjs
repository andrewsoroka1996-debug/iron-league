// Isolated Phase 7A contract. Only trusted server callers may use the service.
import { randomUUID, createHash } from 'node:crypto';
import { imageSignature, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from './player-image-operation.mjs';
import { optimizePlayerImage } from './player-image-adapters.mjs';
export const RESULT_V2_IMPLEMENTED = false;
export const RESULT_EVIDENCE_BUCKET = 'iron-result-evidence-v2';
export const RESULT_V2_MAX_BODY = MAX_IMAGE_BYTES + 32 * 1024;
export const RESULT_EVIDENCE_SETTINGS = Object.freeze({width:2560,height:2560,quality:94,alphaQuality:100,effort:4,limitInputPixels:MAX_IMAGE_PIXELS,fit:'inside',withoutEnlargement:true});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pid=/^[a-z0-9-]{1,80}$/;
const discord=/^[0-9]{17,20}$/;
const exact=(v,re)=>typeof v==='string'&&!/[\r\n]/.test(v)&&re.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const goal=v=>Number.isInteger(v)&&v>=0&&v<=99;
const generation=v=>exact(v,/^(0|[1-9][0-9]{0,18})$/)&&BigInt(v)<=BigInt('9223372036854775807');
const actorValid=a=>object(a)&&exact(a.playerId,pid)&&exact(a.userId,uuid)&&exact(a.discordId,discord);
const states=new Set(['reserved','pending','amended','rejected','approved','superseded','cancelled']);
export function parseResultTargetKey(key){
  if(typeof key!=='string'||/[\r\n]/.test(key))return null;
  const parts=key.split(':');
  if(parts.length===2&&parts[0]==='season'&&exact(parts[1],/^[A-Za-z0-9_-]{1,128}$/))return {kind:'season',matchId:parts[1]};
  if(parts.length===4&&parts[0]==='interseason'&&exact(parts[1],uuid)&&exact(parts[2],/^[ULG][1-9][0-9]?-[1-9][0-9]?$/)&&['1','2'].includes(parts[3]))return {kind:'interseason',tournamentId:parts[1],tieKey:parts[2],legNumber:Number(parts[3])};
  return null;
}
export function validResultReason(reason){
  if(typeof reason!=='string'||reason!==reason.trim()||reason.length<12||reason.length>1000)return false;
  const words=reason.match(/[\p{L}]{2,}/gu)??[];
  return words.length>=3&&new Set(words.map(w=>w.toLocaleLowerCase())).size>=3&&!/([\p{L}])\1{7,}/iu.test(reason);
}
// A submitted score is always in official A/B orientation (home/away for season).
// The browser cannot select the author, storage path, state, or official mutation.
export function parseResultDraft(raw){
  const keys=['key','generation','playerA','playerB','goalsA','goalsB','previousId','reason'];
  if(!object(raw)||Object.keys(raw).length!==keys.length||keys.some(k=>!Object.hasOwn(raw,k))||
    !parseResultTargetKey(raw.key)||!generation(raw.generation)||!exact(raw.playerA,pid)||!exact(raw.playerB,pid)||raw.playerA===raw.playerB||
    !goal(raw.goalsA)||!goal(raw.goalsB)||(raw.previousId!==null&&!exact(raw.previousId,uuid))||
    (raw.reason!==null&&!validResultReason(raw.reason)))return null;
  return Object.fromEntries(keys.map(k=>[k,raw[k]]));
}
export async function parseResultV2Form(form){
  const keys=[...form.keys()];
  if(keys.length<1||keys.length>2||form.getAll('draft').length!==1||keys.some(k=>!['draft','file'].includes(k))||form.getAll('file').length>1)return null;
  const raw=form.get('draft');if(typeof raw!=='string'||raw.length>3500)return null;
  let draft;try{draft=parseResultDraft(JSON.parse(raw));}catch{return null;}
  if(!draft)return null;
  const file=form.get('file');
  if(file===null)return draft.reason===null?null:{draft};
  if(draft.reason!==null||!(file instanceof File)||file.size<=0||file.size>MAX_IMAGE_BYTES)return null;
  const bytes=new Uint8Array(await file.arrayBuffer());
  return bytes.length===file.size&&imageSignature(bytes,file.type)?{draft,bytes,mime:file.type}:null;
}
export async function optimizeResultEvidence(sharp,bytes,mime){
  const output=await optimizePlayerImage(sharp,bytes,mime,RESULT_EVIDENCE_SETTINGS);
  if(!imageSignature(output,'image/webp'))throw Error('Evidence exceeds transfer/storage limit');
  return output;
}
const pathFor=id=>`v2/${id}.webp`;
function bound(row,op){
  return object(row)&&row.id===op.id&&row.target_key===op.draft.key&&row.generation===op.draft.generation&&
    row.player_id===op.actor.playerId&&row.auth_user_id===op.actor.userId&&row.discord_id===op.actor.discordId&&
    row.player_a===op.draft.playerA&&row.player_b===op.draft.playerB&&row.goals_a===op.draft.goalsA&&row.goals_b===op.draft.goalsB&&
    row.previous_id===op.draft.previousId&&row.no_evidence_reason===op.draft.reason&&row.evidence_path===op.evidencePath&&
    row.evidence_sha256===op.evidenceHash&&row.evidence_bytes===op.evidenceBytes&&states.has(row.state);
}
export function projectOwnResultReceipt(row,actor){
  if(!actorValid(actor)||!object(row)||!exact(row.id,uuid)||row.auth_user_id!==actor.userId||row.discord_id!==actor.discordId||row.player_id!==actor.playerId||
    !parseResultTargetKey(row.target_key)||!generation(row.generation)||!states.has(row.state)||!goal(row.goals_a)||!goal(row.goals_b)||
    !exact(row.player_a,pid)||!exact(row.player_b,pid)||row.player_a===row.player_b||![row.player_a,row.player_b].includes(actor.playerId)||
    (row.evidence_path!==null&&row.evidence_path!==pathFor(row.id))||
    (row.evidence_path===null?!validResultReason(row.no_evidence_reason):row.no_evidence_reason!==null))return null;
  return {id:row.id,key:row.target_key,generation:row.generation,state:row.state,playerA:row.player_a,playerB:row.player_b,goalsA:row.goals_a,goalsB:row.goals_b,evidenceExpected:row.evidence_path!==null,evidenceConfirmed:row.evidence_path!==null&&typeof row.submitted_at==='string'&&Number.isFinite(Date.parse(row.submitted_at)),reason:row.no_evidence_reason,decisionReason:typeof row.decision_reason==='string'?row.decision_reason:null};
}
export function parseResultTargetSnapshot(row,actor,key){
  if(!actorValid(actor)||!parseResultTargetKey(key)||!object(row)||row.key!==key||!generation(row.generation)||
    !exact(row.playerA,pid)||!exact(row.playerB,pid)||row.playerA===row.playerB||![row.playerA,row.playerB].includes(actor.playerId)||
    typeof row.pending!=='boolean'||typeof row.busy!=='boolean'||(row.previousId!==null&&!exact(row.previousId,uuid))||
    (row.ownReservedId!==null&&(!row.busy||!exact(row.ownReservedId,uuid))))return null;
  return {key,generation:row.generation,playerA:row.playerA,playerB:row.playerB,pending:row.pending,busy:row.busy,previousId:row.previousId,ownReservedId:row.ownReservedId};
}
export async function readResultV2Snapshot(actor,key,deps){
  if(!actorValid(actor)||!parseResultTargetKey(key))return {status:'invalid'};
  try{const row=await deps.snapshot(actor,key);if(row===null)return {status:'unavailable'};const target=parseResultTargetSnapshot(row,actor,key);return target?{status:'ready',target}:{status:'unavailable'};}catch{return {status:'unavailable'};}
}
export async function readResultV2Receipt(actor,id,cancel,deps){
  if(!actorValid(actor)||!exact(id,uuid)||typeof cancel!=='boolean')return {status:'invalid'};
  try{const row=await deps.readReceipt(actor,id,cancel);const receipt=row?.id===id?projectOwnResultReceipt(row,actor):null;return receipt?{status:'ready',receipt}:{status:'unavailable'};}catch{return {status:'unavailable'};}
}
// One call per game. Reserve a durable version BEFORE attempting any upload.
// Amendments never remove the old pending version until the new version is finalized.
// Unknown reserve/upload/finalize outcomes are NOT proof of failure. No remove/retry.
export async function submitResultV2(actor,raw,deps){
  if(!actorValid(actor)||!object(raw))return {status:'invalid'};
  const draft=parseResultDraft(raw.draft);
  if(!draft||![draft.playerA,draft.playerB].includes(actor.playerId))return {status:'invalid'};
  const verifiedActor={playerId:actor.playerId,userId:actor.userId,discordId:actor.discordId};
  let optimized=null;
  if(draft.reason===null){
    if(!imageSignature(raw.bytes,raw.mime))return {status:'invalid'};
    try{optimized=Buffer.from(await deps.optimize(Buffer.from(raw.bytes),raw.mime));if(!imageSignature(optimized,'image/webp'))return {status:'invalid'};}
    catch{return {status:'invalid'};}
  }else if(raw.bytes!==undefined||raw.mime!==undefined)return {status:'invalid'};
  const id=randomUUID();
  const op={id,actor:verifiedActor,draft,evidencePath:optimized?pathFor(id):null,evidenceHash:optimized?createHash('sha256').update(optimized).digest('hex'):null,evidenceBytes:optimized?optimized.length:null};
  const receipt=status=>({status,receiptId:id});
  let reserve;
  try{reserve=await deps.reserve(op);}catch{return receipt('uncertain');}
  if(!object(reserve)||reserve.created!==true||!bound(reserve.row,op)||reserve.row.state!=='reserved')return receipt('uncertain');
  if(optimized){
    try{const ack=await deps.upload(RESULT_EVIDENCE_BUCKET,op.evidencePath,optimized);if(ack?.path!==op.evidencePath)return receipt('uncertain');}
    catch{return receipt('uncertain');}
  }
  let row;
  try{row=await deps.finalize(op);}catch{/* Only a read is safe after an unknown outcome. */}
  if(!bound(row,op)||row.state==='reserved'){
    try{row=await deps.inspect(op);}catch{return receipt('uncertain');}
  }
  if(!bound(row,op)||row.state==='reserved')return receipt('uncertain');
  return receipt(row.state);
}
// Exact RPC bridge for the review-only 7A SQL. It is not mounted by any live route.
export function createResultV2Adapters(client,optimize){
  const rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw Error('Result request RPC unavailable');return data;};
  const identity=actor=>({p_player:actor.playerId,p_user:actor.userId,p_discord:actor.discordId});
  const who=op=>identity(op.actor);
  return {optimize,
    snapshot:(actor,key)=>rpc('il_result_request_snapshot_v2',{...identity(actor),p_key:key}),
    readReceipt:(actor,id,cancel)=>rpc('il_result_request_inspect_v2',{p_id:id,...identity(actor),p_cancel:cancel}),
    reserve:op=>rpc('il_result_request_reserve_v2',{p_id:op.id,...who(op),p_key:op.draft.key,p_generation:op.draft.generation,p_a:op.draft.playerA,p_b:op.draft.playerB,p_ga:op.draft.goalsA,p_gb:op.draft.goalsB,p_previous:op.draft.previousId,p_hash:op.evidenceHash,p_bytes:op.evidenceBytes,p_reason:op.draft.reason}),
    finalize:op=>rpc('il_result_request_finalize_v2',{p_id:op.id,...who(op)}),
    inspect:op=>rpc('il_result_request_inspect_v2',{p_id:op.id,...who(op),p_cancel:false}),
    upload:async(bucket,path,bytes)=>{if(bucket!==RESULT_EVIDENCE_BUCKET||(typeof path!=='string'||!path.startsWith('v2/')||!path.endsWith('.webp')||!exact(path.slice(3,-5),uuid)))throw Error('Invalid evidence target');const {data,error}=await client.storage.from(bucket).upload(path,bytes,{contentType:'image/webp',upsert:false,cacheControl:'0'});if(error||data?.path!==path)throw Error('Evidence upload unconfirmed');return data;}
  };
}
