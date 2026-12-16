// Live mode uses the general SQL scope; the older admin OAuth pilot is non-destructive.
import 'server-only';
import { accountErasureDeploymentReady, accountErasureOAuthPilotReady } from './account-erasure-deployment';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { createRequestSession } from './player-session-server';
import { productionSessionConfig, createSessionCookieBridge } from './player-session-policy';
import { checkAccountPost, readAccountJson } from './player-account-request-policy';
import { getDiscordProviderId } from './discord-identity-provider-id';
import { erasureReviewEnabled } from './account-erasure-entry-review.mjs';
import { beginErasureOAuth, finishErasureOAuth, confirmedErasureRequest, readErasureCookie, erasureCookie, erasurePath, erasureAuthorizeUrl, erasureOAuthStorageKey, erasureOAuthCookieName, erasureOAuthActorAllowed, erasureOAuthPilotKey, type ErasureOAuthMode } from './account-erasure-oauth-review.mjs';
import { runClaimedErasureReview } from './account-erasure-supabase-review.mjs';
const base='https://ironleague.com.ua';
const settings=base+'/account';
const opts={path:erasurePath,secure:true,httpOnly:true,sameSite:'lax' as const};
type Actor={userId:string;discordId:string;sessionId:string};
const key=()=>process.env.SUPABASE_SECRET_KEY??'';
const gate=(request:NextRequest)=>accountErasureDeploymentReady()&&erasureReviewEnabled(process.env)&&request.nextUrl.origin===base&&!!productionSessionConfig(process.env,request.headers.get('host'),request.headers.get('x-forwarded-proto'));
const oauthMode=(request:NextRequest):ErasureOAuthMode|null=>gate(request)?'live':accountErasureOAuthPilotReady()&&request.nextUrl.origin===base&&!!productionSessionConfig(process.env,request.headers.get('host'),request.headers.get('x-forwarded-proto'))?'pilot':null;
const proofKey=(mode:ErasureOAuthMode)=>mode==='pilot'?erasureOAuthPilotKey(key()):key();
const noStore=(response:NextResponse)=>{response.headers.set('Cache-Control','private, no-store');response.headers.set('Vary','Cookie');response.headers.set('Referrer-Policy','no-referrer');return response;};
const json=(status:number,body:unknown)=>noStore(NextResponse.json(body,{status}));
const redirect=(state:'verified'|'error',mode:ErasureOAuthMode='live')=>noStore(NextResponse.redirect(settings+(mode==='pilot'?'?erasurePilot=':'?erasure=')+state+'#cabinet-section-settings',303));
function clearIsolated(request:NextRequest,response:NextResponse){
 response.cookies.set(erasureCookie,'',{...opts,maxAge:0});
 for(const {name} of request.cookies.getAll())if(/^il-erasure-oauth-v1-[0-9a-f-]{36}(?:[.-][a-zA-Z0-9_.-]+)?$/.test(name))response.cookies.set(name,'',{...opts,maxAge:0});
}
function isolated(request:NextRequest,storageKey:string,issuedAt:number){
 const config=productionSessionConfig(process.env,request.headers.get('host'),request.headers.get('x-forwarded-proto'));
 if(!config)throw Error('Unavailable');
 // Only this challenge's isolated cookies enter this client; main login cookies are never read/written.
 const bridge=createSessionCookieBridge<CookieOptions>(()=>request.cookies.getAll().filter(x=>erasureOAuthCookieName(x.name,storageKey)),(name,value)=>{if(!erasureOAuthCookieName(name,storageKey))throw Error('Cookie namespace mismatch');request.cookies.set(name,value);});
 const client=createServerClient(config.url,config.key,{cookieOptions:{name:storageKey,...opts},cookies:{getAll:bridge.getAll,setAll:bridge.setAll}});
 return {client,apply(response:NextResponse){bridge.apply(response.headers,(name,value,options)=>{if(!erasureOAuthCookieName(name,storageKey))throw Error('Cookie namespace mismatch');response.cookies.set(name,value,{...opts,maxAge:value&&options.maxAge!==0?Math.max(0,Math.floor((issuedAt+300000-Date.now())/1000)):0});});}};
}
// getUser verifies actual Auth identity. getClaims verifies the JWT/session ID.
async function actorOf(client:ReturnType<typeof createServerClient>,jwt?:string,mode:ErasureOAuthMode='live'):Promise<Actor|null>{
 const u=await client.auth.getUser(jwt); if(u.error||!u.data.user)return null;
 const c=await client.auth.getClaims(jwt); const claims=c.data?.claims;
 const identities=u.data.user.identities?.filter((x: {provider?: string})=>x.provider==='discord')??[];
 const discordId=identities.length===1?getDiscordProviderId(identities[0]):null;
 const a={userId:u.data.user.id,discordId:discordId??'',sessionId:typeof claims?.session_id==='string'?claims.session_id:''};
 if(c.error||claims?.sub!==a.userId||!erasureOAuthActorAllowed(process.env,a,mode))return null;
 if(mode==='live'){const access=await client.rpc('il_account_erasure_self_access_v1');if(access.error||access.data!==true)return null;const scope=await client.rpc('il_account_erasure_general_access_v1');if(scope.error||scope.data!==true)return null;}
 return a;
}
export async function startErasure(request:NextRequest){
 const mode=oauthMode(request);if(!mode)return json(404,{status:'unavailable'});
 if(!checkAccountPost(request,process.env,'application/json',20_000).ok||request.nextUrl.search)return json(403,{status:'denied'});
 const original=createRequestSession(request);if(!original)return json(403,{status:'denied'});
 try{
  const body=await readAccountJson(request);if(!body.ok||JSON.stringify(body.value)!=='{}')return json(400,{status:'denied'});
  const actor=await actorOf(original.client,undefined,mode);const now=Date.now();
  const start=beginErasureOAuth(process.env,actor,proofKey(mode),now,mode);if(!start)return json(403,{status:'denied'});
  const client=isolated(request,start.storageKey,now);
  const oauth=await client.client.auth.signInWithOAuth({provider:'discord',options:{redirectTo:start.redirectTo,queryParams:{scope:'identify',prompt:'consent'},skipBrowserRedirect:true}});
  const url=!oauth.error&&erasureAuthorizeUrl(oauth.data.url);if(!url)return json(503,{status:'unavailable'});
  const response=json(200,{status:'redirect',url});clearIsolated(request,response);
  original.applyAuthCookies(response);client.apply(response);response.cookies.set(erasureCookie,start.cookie,{...opts,maxAge:300});return response;
 }catch{return json(503,{status:'unavailable'});}
}
export async function callbackErasure(request:NextRequest){
 const mode=oauthMode(request);if(!mode)return json(404,{status:'unavailable'});
 const fail=()=>{const response=redirect('error',mode);clearIsolated(request,response);return response;};
 try{
  const state=readErasureCookie(request.cookies.get(erasureCookie)?.value,proofKey(mode),Date.now());
  const codes=request.nextUrl.searchParams.getAll('code');
  if(state?.stage!=='start'||codes.length!==1||!codes[0]||codes[0].length>4096||request.nextUrl.searchParams.has('error'))return fail();
  const original=createRequestSession(request);if(!original)return fail();
  const before=await actorOf(original.client,undefined,mode);if(!before||before.userId!==state.original.userId||before.discordId!==state.original.discordId||before.sessionId!==state.original.sessionId)return fail();
  const storageKey=erasureOAuthStorageKey(state);if(!storageKey)return fail();
  const client=isolated(request,storageKey,state.issuedAt);
  const exchange=await client.client.auth.exchangeCodeForSession(codes[0]);
  if(exchange.error||!exchange.data.session?.access_token)return fail();
  const fresh=await actorOf(client.client,exchange.data.session.access_token,mode);
  const verified=finishErasureOAuth(process.env,state,before,fresh,proofKey(mode),Date.now(),mode);
  if(mode==='pilot'){
   // Never send isolated access/refresh tokens or a signed verified proof to the browser.
   // Only sign out a separately verified session, never the original main session.
   const claims=await client.client.auth.getClaims(exchange.data.session.access_token);
   const sid=claims.data?.claims?.session_id;
   if(claims.error||typeof sid!=='string'||!sid||sid===before.sessionId)return fail();
   const ended=await client.client.auth.signOut({scope:'local'});
   if(ended.error||!verified)return fail();
   // Check the original login survives the fresh exchange and local sign-out.
   const after=await actorOf(original.client,undefined,mode);
   if(!after||after.userId!==before.userId||after.discordId!==before.discordId||after.sessionId!==before.sessionId)return fail();
   const response=redirect('verified','pilot');clearIsolated(request,response);original.applyAuthCookies(response);return response;
  }
  if(!verified)return fail();
  // Same-account, independently verified LIVE erasure re-authentication.
  // Never deliver this isolated session with a legacy email grant. If renewal
  // is needed, the original cabinet session survives and erasure can restart.
  if(mode==='live'&&process.env.VERCEL_ENV==='production'&&process.env.IRON_LEAGUE_PHASE18_ORDINARY_ENABLED==='true'){
   const authUser=await client.client.auth.getUser(exchange.data.session.access_token);
   if(authUser.error||!authUser.data.user||authUser.data.user.id!==before.userId)return fail();
   const {runPhase18OrdinaryTransition}=await import('./phase18-ordinary-transition-server');
   const transition=await runPhase18OrdinaryTransition(client.client,authUser.data.user,exchange.data.session,before.discordId);
   if(transition==='renew')return fail();
  }
  const response=redirect('verified');original.applyAuthCookies(response);client.apply(response);
  response.cookies.set(erasureCookie,verified,{...opts,maxAge:Math.max(0,Math.floor((state.issuedAt+300000-Date.now())/1000))});return response;
 }catch{return fail();}
}
export async function confirmErasure(request:NextRequest){
 if(!gate(request))return json(404,{status:'unavailable'});
 if(!checkAccountPost(request,process.env,'application/json',20_000).ok||request.nextUrl.search)return json(403,{status:'denied'});
 const result=(status:number,body:unknown)=>{const response=json(status,body);clearIsolated(request,response);return response;};
 let accepted=false;
 try{
  const state=readErasureCookie(request.cookies.get(erasureCookie)?.value,key(),Date.now());if(state?.stage!=='verified')return result(403,{status:'denied'});
  const original=createRequestSession(request);const storageKey=erasureOAuthStorageKey(state);if(!original||!storageKey)return result(403,{status:'denied'});
  const body=await readAccountJson(request);if(!body.ok)return result(400,{status:'denied'});
  const before=await actorOf(original.client);const client=isolated(request,storageKey,state.issuedAt);const fresh=await actorOf(client.client);
  const args=confirmedErasureRequest(process.env,state,before,fresh,body.value,Date.now());if(!args)return result(403,{status:'denied'});
  // Do not import privileged code before verified same-account POST and typed confirmation.
  const {supabaseAdmin}=await import('./supabase-admin');
  // From here a lost reply is ambiguous. No automatic second start or fallback.
  accepted=true;
  const begun=await supabaseAdmin.rpc('il_account_erasure_confirm_general_v2',args);
  if(begun.error||begun.data?.id!==args.p_job||begun.data?.accepted!==true)return result(409,{status:'incomplete'});
  const final=await runClaimedErasureReview(args.p_job,supabaseAdmin);
  if(final?.status!=='completed'||final.id!==args.p_job)return result(409,{status:'incomplete'});
  const response=result(200,{status:'completed'});
  for(const {name} of request.cookies.getAll())if(/^sb-mrihbcbmpzenhepaglcm-auth-token(?:\.\d+)?$/.test(name))response.cookies.set(name,'',{path:'/',secure:true,sameSite:'lax',maxAge:0});
  return response;
 }catch{return result(accepted?409:503,{status:accepted?'incomplete':'unavailable'});}
}
