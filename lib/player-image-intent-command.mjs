// Browser-safe strict command/response contracts. No authorization decisions here.
import {CABINET_IMAGE_SLOTS,publicProfileImageUrl,cabinetImageForm} from './player-cabinet-images.mjs';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const intentUuid=v=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export const intentSlot=v=>CABINET_IMAGE_SLOTS.includes(v);
export const intentAction=v=>v==='replace'||v==='delete';
export const intentVersion=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&!/\s/.test(v)&&(v.length<19||v<='9223372036854775807');
const time=v=>typeof v==='string'&&v.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
export function parseIntentCommand(v){
 if(!object(v))return null;
 if(['inventory','history'].includes(v.mode)&&exact(v,['mode']))return {mode:v.mode};
 if(!intentSlot(v.slot)||!intentAction(v.action))return null;
 if(v.mode==='issue'&&exact(v,['mode','slot','action','version'])&&intentVersion(v.version)&&v.version!=='9223372036854775807')return {mode:v.mode,slot:v.slot,action:v.action,version:v.version};
 if(['inspect','cancel'].includes(v.mode)&&exact(v,['mode','slot','action','intentId'])&&intentUuid(v.intentId))return {mode:v.mode,slot:v.slot,action:v.action,intentId:v.intentId};
 return null;
}
export function intentUploadForm(slot,action,id,file){
 if(!intentUuid(id))return null;
 const form=cabinetImageForm(slot,action,file);if(!form)return null;form.set('intentId',id);return form;
}
export function parseIntentOutcome(v,expectedId){
 if(!object(v)||!intentUuid(v.intentId)||(expectedId!==undefined&&v.intentId!==expectedId))return null;
 if(['committed','aborted','pending','uncertain'].includes(v.status)&&exact(v,['status','intentId']))return {status:v.status,intentId:v.intentId};
 if(['issued','cancelled','expired','stale'].includes(v.status)&&exact(v,['status','intentId','expiresAt'])&&time(v.expiresAt))return {status:v.status,intentId:v.intentId,expiresAt:v.expiresAt};
 return null;
}
const origin='https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/';
function safeUrl(id,slot,url){
 if(url===null)return true;
 if(typeof url!=='string')return false;
 const prefix=origin+(slot==='emblem'?'player-emblems/':'player-profile-images/');
 if(!url.startsWith(prefix))return false;const path=url.slice(prefix.length);
 if(slot!=='emblem')return publicProfileImageUrl(id,slot,path)===url;
 return path.length<=512&&path.startsWith(id+'/')&&/^[a-z0-9-]+\/[a-z0-9_./-]+$/.test(path)&&!/\s/.test(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..');
}
export function parseIntentInventory(id,v){
 if(!exact(v,['status','playerId','slots'])||v.status!=='ready'||v.playerId!==id||!Array.isArray(v.slots)||v.slots.length!==3)return null;
 if(!v.slots.every((s,i)=>exact(s,['status','slot','version','pending','url'])&&s.status==='ready'&&s.slot===CABINET_IMAGE_SLOTS[i]&&typeof s.pending==='boolean'&&(s.pending?s.version===null:intentVersion(s.version))&&safeUrl(id,s.slot,s.url)))return null;
 return v.slots.map(s=>({slot:s.slot,version:s.version,pending:s.pending,url:s.url}));
}
export function parseIntentHistory(id,v){
 if(!exact(v,['status','playerId','receipts','total','truncated'])||v.status!=='history'||v.playerId!==id||!Array.isArray(v.receipts)||!Number.isSafeInteger(v.total)||v.total<0||v.receipts.length!==Math.min(20,v.total)||v.truncated!==(v.total>20))return null;
 const ids=new Set();let previous=Infinity;
 for(const r of v.receipts){if(!exact(r,['intentId','slot','action','issuedAt'])||!intentUuid(r.intentId)||ids.has(r.intentId)||!intentSlot(r.slot)||!intentAction(r.action)||!time(r.issuedAt)||Date.parse(r.issuedAt)>previous)return null;ids.add(r.intentId);previous=Date.parse(r.issuedAt);}
 return v;
}
