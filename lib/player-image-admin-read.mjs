// Browser-safe catalogue, request and inventory validation. No credentials or network.
import { classifyAdminImageTarget } from './player-image-admin-policy.mjs';
import { CABINET_IMAGE_SLOTS, publicProfileImageUrl } from './player-cabinet-images.mjs';
const PAGE=250, LEGACY_MAX=500, DYNAMIC_MAX=2500;
const ORIGIN='https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const idValid=id=>typeof id==='string'&&/^[a-z0-9-]{1,80}$/.test(id)&&!/[\r\n]/.test(id);
const nickValid=n=>typeof n==='string'&&n.length>0&&n.length<=128&&n.trim().length>0&&!/[\x00-\x1f\x7f]/.test(n);
const unavailable=()=>({kind:'unavailable'});
const nickKey=n=>n.normalize('NFC').trim().toLowerCase();
export function parseAdminImageReadQuery(query){
  if([...query.keys()].length!==1)return null;
  if(query.get('view')==='catalog')return {view:'catalog'};
  const playerId=query.get('playerId');
  return idValid(playerId)?{view:'inventory',playerId}:null;
}
export function emptyAdminImageReadBody(value){return exact(value,[]);}
export function encodeAdminImagePassword(value){
  if(typeof value!=='string'||!value.length||value.length>1024)return null;
  try{return encodeURIComponent(value);}catch{return null;}
}
// Exact totals and bounded pages, never silently return a partial or malformed list.
async function readAll(reader,max){
  const result=[],seen=new Set();let total=null;
  for(let offset=0;offset<=max;offset+=PAGE){
    const page=await reader(offset,offset+PAGE-1);
    if(!object(page)||!Array.isArray(page.rows)||!Number.isSafeInteger(page.count)||page.count<0||page.count>max||
      (total!==null&&page.count!==total)||page.rows.length!==Math.min(PAGE,page.count-offset))throw Error('Incomplete catalogue');
    total=page.count;
    for(const row of page.rows){
      if(!object(row)||!idValid(row.id)||seen.has(row.id))throw Error('Invalid or repeated catalogue ID');
      seen.add(row.id);result.push(row);
    }
    if(result.length===total)return result;
  }
  throw Error('Catalogue limit');
}
export async function loadAdminImageCatalog(legacyPlayers,dynamicEnabled,readers){
  try{
    if(typeof dynamicEnabled!=='boolean'||!Array.isArray(legacyPlayers)||!legacyPlayers.length||legacyPlayers.length>LEGACY_MAX)return unavailable();
    const legacy=await readAll(readers.legacy,LEGACY_MAX);
    const dynamic=await readAll(readers.dynamic,DYNAMIC_MAX);
    const staticIds=new Set(),names=new Set();const players=[];
    const legacyIds=new Set(legacy.map(r=>r.id));const dynamicIds=new Set(dynamic.map(r=>r.id));
    for(const p of legacyPlayers){
      if(!idValid(p.id)||!nickValid(p.nickname)||staticIds.has(p.id)||!legacyIds.has(p.id)||dynamicIds.has(p.id))return unavailable();
      staticIds.add(p.id);names.add(nickKey(p.nickname));players.push({id:p.id,nickname:p.nickname,source:'legacy'});
    }
    if(staticIds.size!==legacyIds.size)return unavailable();
    for(const row of dynamic){
      if(!nickValid(row.nickname)||names.has(nickKey(row.nickname))||classifyAdminImageTarget(row.id,legacyPlayers,true,{rows:[],count:0},{rows:[row],count:1})!=='dynamic')return unavailable();
      names.add(nickKey(row.nickname));
      if(dynamicEnabled)players.push({id:row.id,nickname:row.nickname,source:'dynamic'});
    }
    return {kind:'ready',players:players.sort((a,b)=>a.nickname.localeCompare(b.nickname,'uk',{sensitivity:'base'})||a.id.localeCompare(b.id))};
  }catch{return unavailable();}
}
export function parseAdminImageCatalog(value){
  if(!exact(value,['kind','players'])||value.kind!=='ready'||!Array.isArray(value.players)||!value.players.length||value.players.length>LEGACY_MAX+DYNAMIC_MAX)return null;
  const ids=new Set();let legacy=0,dynamic=0;
  for(const p of value.players){
    if(!exact(p,['id','nickname','source'])||!idValid(p.id)||!nickValid(p.nickname)||ids.has(p.id)||!['legacy','dynamic'].includes(p.source))return null;
    ids.add(p.id);if(p.source==='legacy')legacy++;else dynamic++;
  }
  return legacy>0&&legacy<=LEGACY_MAX&&dynamic<=DYNAMIC_MAX?value.players:null;
}
function validUrl(id,slot,url){
  if(url===null)return true;
  if(typeof url!=='string'||url.length>1024)return false;
  const prefix=ORIGIN+(slot==='emblem'?'player-emblems/':'player-profile-images/');
  if(!url.startsWith(prefix))return false;
  const path=url.slice(prefix.length);
  if(slot!=='emblem')return publicProfileImageUrl(id,slot,path)===url;
  return path.length<=512&&path.startsWith(id+'/')&&/^[a-z0-9-]+\/[a-z0-9_./-]+$/.test(path)&&!/[\r\n]/.test(path)&&!path.split('/').some(s=>!s||s==='.'||s==='..');
}
export function parseAdminImageInventory(playerId,value){
  if(!idValid(playerId)||!exact(value,['kind','playerId','images'])||value.kind!=='ready'||value.playerId!==playerId)return null;
  const images=value.images;
  if(!exact(images,['kind','canWrite','slots'])||images.kind!=='ready'||typeof images.canWrite!=='boolean'||!Array.isArray(images.slots)||images.slots.length!==3)return null;
  for(let i=0;i<3;i++){
    const s=images.slots[i];if(!exact(s,['slot','pending','url'])||s.slot!==CABINET_IMAGE_SLOTS[i]||typeof s.pending!=='boolean'||!validUrl(playerId,s.slot,s.url))return null;
  }
  return images;
}
