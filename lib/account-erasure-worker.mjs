// REVIEW ONLY. No live route or production adapter. All identities and paths
// originate from a private, durable, server-side job, never a request payload.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pid = /^[a-z0-9-]{1,80}$/;
const snowflake = /^[0-9]{17,20}$/;
const exact = (x, re) => typeof x === 'string' && re.test(x);
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const key = f => `${f.bucket}/${f.path}`;
const maxFiles = 256;
const unavailable = () => ({status:'unavailable'});
const incomplete = id => ({status:'incomplete',id});
function fileValid(f, player) {
  if (!obj(f) || Object.keys(f).sort().join(',') !== 'bucket,path' || typeof f.path !== 'string') return false;
  const p = f.path.split('/');
  if (f.bucket === 'iron-result-evidence-v2') return p.length===2 && p[0]==='v2' && p[1].endsWith('.webp') && exact(p[1].slice(0,-5),uuid);
  if (f.bucket === 'player-profile-images') return exact(player,pid) && p.length===3 && p[0]===player && ['game_profile','main_squad'].includes(p[1]) && p[2].endsWith('.webp') && exact(p[2].slice(0,-5),uuid);
  return false; // Never remove emblems, news or manually attached evidence.
}
function parseJob(j,id) {
  if (!obj(j)||j.id!==id||!exact(id,uuid)||!['blocked','cleaning','auth_pending','completed'].includes(j.state)||!Array.isArray(j.files)||j.files.length>maxFiles) return null;
  if(j.state==='completed') return j.authUserId===null&&j.discordId===null&&j.playerId===null&&j.files.length===0&&j.dbClean===true?j:null;
  if(!exact(j.authUserId,uuid)||!exact(j.discordId,snowflake)||!(j.playerId===null||exact(j.playerId,pid))||!j.files.every(f=>fileValid(f,j.playerId))||new Set(j.files.map(key)).size!==j.files.length) return null;
  if(j.state==='blocked')return j.dbClean===false&&j.files.length===0?j:null;
  return j.dbClean===true&&(j.state!=='auth_pending'||j.files.length===0)?j:null;
}
const sameActor=(a,b)=>a.authUserId===b.authUserId&&a.discordId===b.discordId&&a.playerId===b.playerId;
// Adapter contract: readJob + transition receipts must be authoritative DB reads;
// prepare atomically checks fence/inventory and scrubs DB, retaining exact file plan;
// filesDone atomically verifies no live references / absent objects and moves to auth_pending;
// finish verifies the exact Auth user absent and scrubs job identifiers. No transition
// may grant access to a different actor. All transitions are idempotent for same job.
// Observe methods return exact identifiers + definitive state, not a guessed 404.
// Unknown external outcome never advances a durable state or reports success.
export async function continueErasureReview(id,d) {
  if(!exact(id,uuid))return unavailable();
  let j;
  try {j=parseJob(await d.readJob(id),id);} catch{return unavailable();}
  if(!j)return unavailable();
  if(j.state==='completed')return {status:'completed',id};
  const original=j;
  try {
    if(j.state==='blocked') {
      j=parseJob(await d.prepare(id),id);
      if(!j||j.state!=='cleaning'||!sameActor(original,j))return incomplete(id);
    }
    if(j.state==='cleaning') {
      for(const f of j.files){
        const observe=async()=>{const r=await d.observeFile(id,f);return obj(r)&&r.bucket===f.bucket&&r.path===f.path&&['present','absent'].includes(r.state)?r.state:null;};
        const before=await observe();
        if(before===null)return incomplete(id);
        if(before==='present'){
          // A transport failure stops this run; a later run starts with observation.
          const r=await d.removeFile(id,f);
          if(!obj(r)||r.bucket!==f.bucket||r.path!==f.path||r.state!=='removed')return incomplete(id);
          if(await observe()!=='absent')return incomplete(id);
        }
      }
      j=parseJob(await d.filesDone(id),id);
      if(!j||j.state!=='auth_pending'||!sameActor(original,j))return incomplete(id);
    }
    if(j.state!=='auth_pending')return incomplete(id);
    const user=j.authUserId;
    const observeAuth=async()=>{const r=await d.observeAuth(id,user);return obj(r)&&r.userId===user&&['present','absent'].includes(r.state)?r.state:null;};
    const before=await observeAuth();
    if(before===null)return incomplete(id);
    if(before==='present'){
      const r=await d.deleteAuth(id,user);
      if(!obj(r)||r.userId!==user||r.state!=='deleted')return incomplete(id);
      if(await observeAuth()!=='absent')return incomplete(id);
    }
    j=parseJob(await d.finish(id),id);
    return j?.state==='completed'?{status:'completed',id}:incomplete(id);
  }catch{return incomplete(id);}
}
