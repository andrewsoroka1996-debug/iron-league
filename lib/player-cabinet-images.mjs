// Shared browser-safe projection and request policy. No privileged SDK or node:crypto imports.
export const CABINET_IMAGE_SLOTS = Object.freeze(['emblem','game_profile','main_squad']);
export const CABINET_IMAGE_MAX_BYTES = 3*1024*1024;
const ORIGIN='https://mrihbcbmpzenhepaglcm.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idValid=id=>typeof id==='string'&&/^[a-z0-9-]{1,80}$/.test(id)&&!/[\r\n]/.test(id);
const uuidValid=id=>typeof id==='string'&&id.length===36&&UUID.test(id);
const slotValid=slot=>CABINET_IMAGE_SLOTS.includes(slot);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const unavailable=()=>({kind:'unavailable'});
function pathValid(path,playerId,slot){
  if(typeof path!=='string'||path.length>512||!path.startsWith(playerId+'/')||/[\r\n]/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..'))return false;
  if(slot==='emblem')return /^[a-z0-9-]+\/[a-z0-9_./-]+$/.test(path);
  const parts=path.split('/');return parts.length===3&&parts[1]===slot&&parts[2].endsWith('.webp')&&uuidValid(parts[2].slice(0,-5));
}
// Public readers reuse the exact screenshot path and bucket validation; never accept a caller URL.
export function publicProfileImageUrl(playerId,slot,path){
  if(!idValid(playerId)||!['game_profile','main_squad'].includes(slot)||!pathValid(path,playerId,slot))return null;
  return `${ORIGIN}/storage/v1/object/public/player-profile-images/${path}`;
}
function exactRows(result,max){return object(result)&&Array.isArray(result.rows)&&result.rows.length<=max&&result.count===result.rows.length&&result.rows.every(object);}
export function projectCabinetImages(playerId,emblems,images,pending,canWrite){
  if(!idValid(playerId)||typeof canWrite!=='boolean'||!exactRows(emblems,1)||!exactRows(images,2)||!exactRows(pending,3))return unavailable();
  const paths=new Map(),pendingSlots=new Set(),ids=new Set();
  for(const [rows,emblem] of [[emblems.rows,true],[images.rows,false]])for(const row of rows){
    const slot=emblem?'emblem':row.slot;
    if(row.player_id!==playerId||!slotValid(slot)||(!emblem&&slot==='emblem')||paths.has(slot)||!pathValid(row.image_path,playerId,slot))return unavailable();
    paths.set(slot,row.image_path);
  }
  for(const row of pending.rows){
    if(row.player_id!==playerId||row.state!=='pending'||!slotValid(row.slot)||!uuidValid(row.id)||ids.has(row.id)||pendingSlots.has(row.slot)||row.old_path!==(paths.get(row.slot)??null))return unavailable();
    ids.add(row.id);pendingSlots.add(row.slot);
  }
  return {kind:'ready',canWrite,slots:CABINET_IMAGE_SLOTS.map(slot=>({slot,pending:pendingSlots.has(slot),url:paths.has(slot)?(slot==='emblem'?`${ORIGIN}/storage/v1/object/public/player-emblems/${paths.get(slot)}`:publicProfileImageUrl(playerId,slot,paths.get(slot))):null}))};
}
export async function loadCabinetImages(playerId,enabled,canWrite,readers){
  if(enabled!==true)return {kind:'not-ready'};
  if(!idValid(playerId))return unavailable();
  try{
    const [emblems,images,pending]=await Promise.all([readers.emblems(playerId),readers.images(playerId),readers.pending(playerId)]);
    return projectCabinetImages(playerId,emblems,images,pending,canWrite);
  }catch{return unavailable();}
}
const EXT=Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
export function validCabinetImageFile(file){return typeof File!=='undefined'&&file instanceof File&&Object.hasOwn(EXT,file.type)&&file.size>0&&file.size<=CABINET_IMAGE_MAX_BYTES;}
export function cabinetImageForm(slot,action,file){
  if(!slotValid(slot)||!['replace','delete'].includes(action)||(action==='replace'?!validCabinetImageFile(file):file!==undefined))return null;
  const form=new FormData();form.set('slot',slot);form.set('action',action);
  if(action==='replace')form.set('file',file,`image.${EXT[file.type]}`);
  return form;
}
// Only the exact API success envelope is success. Network errors, malformed bodies, 5xx and unexpected responses are uncertain.
export function cabinetImageReply(status,body){
  if(object(body)&&status===200&&body.success===true&&body.status==='committed')return {kind:'committed'};
  if(object(body)&&status===409&&body.status==='aborted'&&body.success!==true)return {kind:'aborted'};
  if(object(body)&&[400,401,403,404,413,415,429].includes(status)&&typeof body.error==='string'&&body.success!==true&&body.status===undefined)return {kind:'rejected',status};
  return {kind:'uncertain',operationId:object(body)&&uuidValid(body.operationId)?body.operationId:null};
}
