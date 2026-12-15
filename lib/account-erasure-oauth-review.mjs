// REVIEW ONLY. Server-only module; no browser import, no live route registration.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { erasureActorAllowed, erasureReviewEnabled, erasureConfirmationValid, erasureFreshProofValid } from './account-erasure-entry-review.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const snow=/^[0-9]{17,20}$/;
const age=300_000;
export const erasureCookie='__Secure-il-erasure-proof';
export const erasurePath='/api/player-account/erasure';
export const erasureCallback='https://ironleague.com.ua'+erasurePath+'/callback';
const prefix='il-erasure-oauth-v1-';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validActor=a=>object(a)&&typeof a.userId==='string'&&uuid.test(a.userId)&&typeof a.sessionId==='string'&&uuid.test(a.sessionId)&&typeof a.discordId==='string'&&snow.test(a.discordId);
const exactKeys=(x,keys)=>object(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
const same=(a,b)=>validActor(a)&&validActor(b)&&a.userId===b.userId&&a.discordId===b.discordId&&a.sessionId===b.sessionId;
const sameIdentity=(a,b)=>validActor(a)&&validActor(b)&&a.userId===b.userId&&a.discordId===b.discordId;
export function erasureOAuthPilotEnabled(env){
 return env?.IRON_LEAGUE_ACCOUNT_ERASURE_OAUTH_PILOT_ENABLED==='true'&&
 (env.IRON_LEAGUE_ACCOUNT_ERASURE_ENABLED===undefined||env.IRON_LEAGUE_ACCOUNT_ERASURE_ENABLED==='false')&&
 erasureReviewEnabled({...env,IRON_LEAGUE_ACCOUNT_ERASURE_ENABLED:'true'});
}
export function erasureOAuthPilotDiscordAllowed(env,id){
 if(!erasureOAuthPilotEnabled(env)||typeof id!=='string'||!snow.test(id)||typeof env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS!=='string')return false;
 const ids=env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS.split(',').map(x=>x.trim());
 return ids.length>=1&&ids.length<=10&&ids.every(x=>snow.test(x))&&new Set(ids).size===ids.length&&ids.includes(id);
}
export function erasureOAuthActorAllowed(env,a,mode='live'){
 return validActor(a)&&(mode==='pilot'?erasureOAuthPilotDiscordAllowed(env,a.discordId):mode==='live'&&erasureReviewEnabled(env)&&erasureActorAllowed(a,env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS));
}
// Domain separation: a pilot proof cannot be consumed by the live workflow.
export function erasureOAuthPilotKey(key){return keyValid(key)?createHmac('sha256',key).update('iron-league:erasure-oauth-pilot:v1').digest('hex'):'';}
const allowed=erasureOAuthActorAllowed;
const keyValid=k=>typeof k==='string'&&k.length>=32&&k.length<=4096;
const timestamp=t=>Number.isSafeInteger(t)&&t>0;
function shape(x,now){
 if(!object(x)||x.v!==1||!uuid.test(typeof x.id==='string'?x.id:'')||!validActor(x.original)||!exactKeys(x.original,['userId','discordId','sessionId'])||!timestamp(x.issuedAt)||!timestamp(now)||x.issuedAt>now||now-x.issuedAt>age)return false;
 if(x.stage==='start')return exactKeys(x,['v','id','stage','original','issuedAt']);
 return x.stage==='verified'&&exactKeys(x,['v','id','stage','original','issuedAt','fresh','verifiedAt'])&&validActor(x.fresh)&&exactKeys(x.fresh,['userId','discordId','sessionId'])&&sameIdentity(x.original,x.fresh)&&x.fresh.sessionId!==x.original.sessionId&&timestamp(x.verifiedAt)&&x.verifiedAt>=x.issuedAt&&x.verifiedAt<=now;
}
const sign=(payload,key)=>createHmac('sha256',key).update('iron-league:erasure-proof:v1\0').update(payload).digest();
function seal(x,key,now){if(!keyValid(key)||!shape(x,now))return null;const p=Buffer.from(JSON.stringify(x)).toString('base64url');return p+'.'+sign(p,key).toString('base64url');}
export function readErasureCookie(value,key,now){
 if(!keyValid(key)||typeof value!=='string'||value.length>2048||!/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]{43}$/.test(value))return null;
 try{const [p,s]=value.split('.');const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s||!timingSafeEqual(b,sign(p,key)))return null;
 const bytes=Buffer.from(p,'base64url');if(bytes.toString('base64url')!==p)return null;const x=JSON.parse(bytes.toString('utf8'));return shape(x,now)?x:null;}catch{return null;}
}
const minimal=a=>({userId:a.userId,discordId:a.discordId,sessionId:a.sessionId});
export function beginErasureOAuth(env,actor,key,now,mode='live'){
 if(!allowed(env,actor,mode)||!keyValid(key)||!timestamp(now))return null;
 const id=randomUUID();const state={v:1,id,stage:'start',original:minimal(actor),issuedAt:now};
 return {cookie:seal(state,key,now),storageKey:prefix+id,redirectTo:erasureCallback};
}
export function erasureOAuthStorageKey(state){return object(state)&&typeof state.id==='string'&&uuid.test(state.id)?prefix+state.id:null;}
export function erasureOAuthCookieName(name,storageKey){return typeof storageKey==='string'&&storageKey.startsWith(prefix)&&typeof name==='string'&&(name===storageKey||name.startsWith(storageKey+'-')||name.startsWith(storageKey+'.'))&&/^[a-zA-Z0-9_.-]{1,180}$/.test(name);}
// Callback requires independently verified original and newly exchanged sessions.
// Nothing destructive is called from this GET flow.
export function finishErasureOAuth(env,state,original,fresh,key,now,mode='live'){
 if(!shape(state,now)||state.stage!=='start'||!allowed(env,original,mode)||!allowed(env,fresh,mode)||!same(state.original,original)||!sameIdentity(original,fresh)||original.sessionId===fresh.sessionId)return null;
 return seal({...state,stage:'verified',fresh:minimal(fresh),verifiedAt:now},key,now);
}
export function erasureAuthorizeUrl(value){try{const u=new URL(value);const p=u.searchParams;return u.origin==='https://mrihbcbmpzenhepaglcm.supabase.co'&&!u.username&&!u.password&&!u.hash&&u.pathname==='/auth/v1/authorize'&&p.getAll('provider').length===1&&p.get('provider')==='discord'&&p.getAll('redirect_to').length===1&&p.get('redirect_to')===erasureCallback&&p.getAll('code_challenge_method').length===1&&p.get('code_challenge_method')==='s256'&&p.getAll('code_challenge').length===1&&/^[a-zA-Z0-9_-]{43}$/.test(p.get('code_challenge')??'')?u.href:null;}catch{return null;}}
// Use a fresh verified actor from each isolated session at final POST, not cookie claims alone.
export function confirmedErasureRequest(env,state,original,fresh,body,now){
 if(!shape(state,now)||state.stage!=='verified'||!allowed(env,original)||!allowed(env,fresh)||!same(state.original,original)||!same(state.fresh,fresh)||!erasureConfirmationValid(body))return null;
 const proof={jobId:state.id,userId:fresh.userId,discordId:fresh.discordId,sessionId:fresh.sessionId,previousSessionId:original.sessionId,provider:'discord',verifiedAt:state.verifiedAt};
 if(!erasureFreshProofValid(fresh,proof,now))return null;
 return {p_job:state.id,p_user:fresh.userId,p_discord:fresh.discordId,p_previous_session:original.sessionId,p_fresh_session:fresh.sessionId,p_issued_ms:state.issuedAt,p_verified_ms:state.verifiedAt};
}
