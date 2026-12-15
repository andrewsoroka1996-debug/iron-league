// REVIEW ONLY: no route, no credentials, no live grants. The caller must be a
// trusted server entry point with independently authenticated job authority.
import {randomUUID} from 'node:crypto';
import {continueErasureReview} from './account-erasure-worker.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=()=>{throw Error('Erasure adapter unavailable');};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const jobShape=j=>obj(j)?{id:j.id,state:j.state,authUserId:j.auth_user_id,discordId:j.discord_id,playerId:j.player_id,files:j.files,dbClean:j.db_clean}:null;
const sameFile=(r,f)=>obj(r)&&r.bucket===f.bucket&&r.path===f.path;
const stateOK=r=>r?.state==='present'||r?.state==='absent';
// A successful scoped listing corroborates database metadata. It is not proof
// of physical purge from infrastructure/backups. Ambiguous replies fail closed.
export async function runClaimedErasureReview(id,client){
 if(typeof id!=='string'||!uuid.test(id))return {status:'unavailable'};
 const token=randomUUID(); let claimed=false, uncertain=false, finished=false;
 const rpc=async(action,extra={})=>{
  const r=await client.rpc('il_account_erasure_worker_review_v1',{p_job:id,p_token:token,p_action:action,p_bucket:null,p_path:null,p_user:null,...extra});
  if(!obj(r)||r.error!==null||!obj(r.data))fail(); return r.data;
 };
 const checkId=job=>{if(job?.id!==id)fail();return job;};
 const fileArgs=f=>({p_bucket:f.bucket,p_path:f.path});
 const observeFile=async(_,f)=>{
  const db=await rpc('file_state',fileArgs(f));if(!sameFile(db,f)||!stateOK(db))fail();
  const parts=f.path.split('/'),name=parts.pop();
  const r=await client.storage.from(f.bucket).list(parts.join('/'),{limit:100,offset:0,search:name,sortBy:{column:'name',order:'asc'}});
  if(!obj(r)||r.error!==null||!Array.isArray(r.data)||r.data.length>=100||r.data.some(x=>!obj(x)||typeof x.name!=='string'))fail();
  const matches=r.data.filter(x=>x.name===name);
  if(matches.length>1||matches.some(x=>typeof x.id!=='string'||!uuid.test(x.id)))fail();
  const state=matches.length?'present':'absent';if(db.state!==state)fail();return {...f,state};
 };
 const observeAuth=async(_,user)=>{
  const db=await rpc('auth_state',{p_user:user});if(db.userId!==user||!stateOK(db))fail();
  const r=await client.auth.admin.getUserById(user);
  if(!obj(r))fail();
  if(db.state==='present') {if(r.error!==null||r.data?.user?.id!==user)fail();}
  else if(r.error?.code!=='user_not_found'||r.error?.status!==404||r.data?.user!=null)fail();
  return {userId:user,state:db.state};
 };
 try{
  const first=checkId(jobShape(await rpc('claim')));claimed=first.state!=='completed';
  const d={
   readJob:async()=>first,
   prepare:async()=>checkId(jobShape(await rpc('prepare'))),
   observeFile,
   removeFile:async(_,f)=>{
    // Recheck current claim and exact file prior to external mutation.
    if((await observeFile(id,f)).state!=='present')fail();
    uncertain=true;
    const r=await client.storage.from(f.bucket).remove([f.path]);
    if(!obj(r)||r.error!==null||!Array.isArray(r.data)||r.data.length!==1||r.data[0]?.name!==f.path)fail();
    if((await observeFile(id,f)).state!=='absent')fail();uncertain=false;
    return {...f,state:'removed'};
   },
   filesDone:async()=>checkId(jobShape(await rpc('files_done'))),
   observeAuth,
   deleteAuth:async(_,user)=>{
    if((await observeAuth(id,user)).state!=='present')fail();uncertain=true;
    const r=await client.auth.admin.deleteUser(user,false);
    // GoTrue hard-delete may return an empty user object. Never accept a
    // contradictory identity or an error; independently verify actual absence.
    if(!obj(r)||r.error!==null||!obj(r.data))fail();
    const returned=r.data.user;
    if(returned!=null&&(!obj(returned)||(Object.keys(returned).length!==0&&returned.id!==user)))fail();
    if(Object.hasOwn(r.data,'id')&&r.data.id!==user)fail();
    if((await observeAuth(id,user)).state!=='absent')fail();uncertain=false;
    return {userId:user,state:'deleted'};
   },
   finish:async()=>{const j=checkId(jobShape(await rpc('finish')));finished=j.state==='completed';return j;}
  };
  const result=await continueErasureReview(id,d);
  // Only release a known-safe claim. Unknown external result retains it for
  // independently verified recovery; never advertise a destructive retry.
  if(claimed&&!finished&&!uncertain){const r=await rpc('release');if(r.id!==id||r.released!==true)fail();}
  return result;
 }catch{return {status:claimed?'incomplete':'unavailable',...(claimed?{id}:{})};}
}
