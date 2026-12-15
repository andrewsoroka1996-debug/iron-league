// REVIEW ONLY. Not a Next.js route. No privileged client or live grants.
// Verified actor and fresh proof must be created by the trusted server; never
// pass browser JSON as either. Fresh OAuth exchange + same Discord identity,
// one-time confirmation, and session binding are required at the boundary.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const discord=/^[0-9]{17,20}$/;
const exact=(x,re)=>typeof x==='string'&&re.test(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const unavailable=()=>({status:'unavailable'});
const denied=()=>({status:'denied'});
const maxAgeMs=5*60*1000;
export function erasureReviewEnabled(env){
 return env?.NODE_ENV==='production'&&env.VERCEL_ENV==='production'&&env.PLAYER_ACCOUNTS_ENABLED==='true'&&
 env.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED==='true'&&env.IRON_LEAGUE_ACCOUNT_ERASURE_ENABLED==='true'&&
 env.IRON_LEAGUE_E2E_TEST_ONLY!=='true'&&env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED!=='true'&&
 typeof env.NEXT_PUBLIC_SUPABASE_URL==='string'&&env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/,'')==='https://mrihbcbmpzenhepaglcm.supabase.co';
}
export function erasureConfirmationValid(body){return obj(body)&&Object.keys(body).sort().join(',')==='confirmation'&&body.confirmation==='ВИДАЛИТИ';}
// Distinguish invalid admin configuration from an ordinary non-admin account.
export function erasureOrdinaryDiscordAllowed(discordId,adminEnv){
 if(!exact(discordId,discord)||typeof adminEnv!=='string')return false;
 const ids=adminEnv.split(',').map(x=>x.trim());
 return ids.length>=1&&ids.length<=10&&ids.every(x=>exact(x,discord))&&new Set(ids).size===ids.length&&!ids.includes(discordId);
}
export function erasureActorAllowed(actor,adminEnv){
 return obj(actor)&&exact(actor.userId,uuid)&&exact(actor.sessionId,uuid)&&erasureOrdinaryDiscordAllowed(actor.discordId,adminEnv);
}
export function erasureFreshProofValid(actor,proof,now){
 return obj(actor)&&obj(proof)&&Number.isSafeInteger(now)&&exact(proof.jobId,uuid)&&exact(proof.previousSessionId,uuid)&&
 exact(proof.sessionId,uuid)&&proof.previousSessionId!==proof.sessionId&&proof.sessionId===actor.sessionId&&
 proof.userId===actor.userId&&proof.discordId===actor.discordId&&proof.provider==='discord'&&
 Number.isSafeInteger(proof.verifiedAt)&&proof.verifiedAt<=now&&now-proof.verifiedAt<=maxAgeMs;
}
// beginConfirmed must atomically consume the authenticated challenge and start
// exactly this job, enforce protected account checks in SQL and return a minimal
// receipt. The job ID is server-generated, not a bearer credential. No fallback.
export async function beginConfirmedErasureReview({env,body,actor,proof,now},d){
 if(!erasureReviewEnabled(env))return unavailable();
 if(!erasureConfirmationValid(body)||!erasureActorAllowed(actor,env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)||!erasureFreshProofValid(actor,proof,now))return denied();
 try{
  const r=await d.beginConfirmed({jobId:proof.jobId,userId:actor.userId,discordId:actor.discordId,sessionId:actor.sessionId});
  if(!obj(r)||r.id!==proof.jobId||r.accepted!==true)return {status:'incomplete'};
  const result=await d.run(proof.jobId);
  if(!obj(result)||result.id!==proof.jobId||!['completed','incomplete'].includes(result.status))return {status:'incomplete'};
  return {status:result.status};
 }catch{return {status:'incomplete'};}
}
// A session gate may be used on protected account reads and the OAuth callback.
// Never interpret a failed or malformed response as permission.
export async function erasureReadAccessReview(actor,check){
 if(!obj(actor)||!exact(actor.userId,uuid)||!exact(actor.discordId,discord))return false;
 try{const r=await check({userId:actor.userId,discordId:actor.discordId});return obj(r)&&Object.keys(r).join(',')==='blocked'&&r.blocked===false;}catch{return false;}
}
