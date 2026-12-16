import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';
const ts = createRequire(import.meta.url)('typescript');
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
const baseEnv = {NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_PHASE18_AGASSI_ENABLED:'true',IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:'111111111111111111,222222222222222222',IRON_LEAGUE_PHASE18_DISCORD_SECRET:'fixture-secret'};
// Test fixtures are synthetic. Substitute hash results only for the three fixed IDs;
// real crypto handles all other strings. No real account identifiers or tokens.
const U='11111111-1111-4111-8111-111111111111', I='22222222-2222-4222-8222-222222222222', S='33333333-3333-4333-8333-333333333333', D='333333333333333333';
const hashes = new Map([[U,'6e458f994e6add6ede3f73f66ed5e984'],[I,'a6d81cce6ca836737cb84fb4764015b6'],[D,'0ae78c9bcf2e36ab5a7a2d5b653898a7']]);
const crypto = {createHash:algorithm=>({update:value=>({digest:encoding=>hashes.get(value)??createHash(algorithm).update(value).digest(encoding)})})};
function load(path, modules={}, globals={}){
 const out=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,path);
 const cjs={exports:{}};
 runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];},Buffer,URL,URLSearchParams,AbortSignal,Headers,process:{env:baseEnv},...globals});
 return cjs.exports;
}
const provider=load('lib/discord-identity-provider-id.ts');
const {runPhase18AgassiTransition:run}=load('lib/phase18-agassi-transition-server.ts',{'server-only':{},'node:crypto':crypto,'./discord-identity-provider-id':provider});
const user=()=>({id:U,role:'authenticated',email:'',user_metadata:{email_verified:false},identities:[{provider:'discord',id:D,identity_id:I,identity_data:{sub:D,email_verified:false}}]});
const session=()=>({user:user(),access_token:'fresh-access',refresh_token:'fresh-refresh',provider_token:'fixture-provider-token'});
const claims=()=>({sub:U,role:'authenticated',session_id:S,email:'',user_metadata:{email_verified:false}});
function harness(options={}){
 const calls=[];
 const old=session(), fresh={...session(),access_token:'refreshed-access',refresh_token:'refreshed-refresh',provider_token:undefined};
 if(options.freshUser)fresh.user=options.freshUser;
 const client={auth:{getClaims:async token=>{calls.push('claims');return {data:{claims:token===old.access_token?(options.oldClaims??claims()):(options.newClaims??claims())},error:null};},refreshSession:async args=>{calls.push('refresh');assert.equal(args.refresh_token,old.refresh_token);return {data:{session:fresh},error:options.refreshError??null};},getUser:async token=>{calls.push('user');assert.equal(token,fresh.access_token);return {data:{user:options.actualUser??user()},error:null};},signOut:async arg=>{calls.push('local-signout');assert.equal(arg.scope,'local');return {error:options.signoutError??null};}},rpc:async name=>{calls.push('access');assert.equal(name,'il_account_erasure_self_access_v1');return {data:options.access??true,error:null};}};
 let reads=0;
 const fetcher=async (url,opts)=>{
  assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  if(url.endsWith('/@me')){calls.push('grant');reads++;assert.equal(opts.headers.Authorization,'Bearer fixture-provider-token');if(reads===2)return {status:options.rejectedStatus??401};return {ok:!options.grantReadError,json:async()=>({application:{id:options.app??'1572694933423525888'},user:{id:options.grantUser??D},scopes:options.scopes??['identify']})};}
  calls.push('revoke');assert.equal(url,'https://discord.com/api/oauth2/token/revoke');assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Basic '+Buffer.from('1572694933423525888:fixture-secret').toString('base64'));assert.equal(opts.body.get('token'),'fixture-provider-token');return {ok:!options.revokeError};
 };
 const cleanup=async args=>{calls.push(args.p_apply?'cleanup':'inspect');assert.equal(args.p_user,U);assert.equal(args.p_identity,I);assert.equal(args.p_discord,D);assert.equal(args.p_session,S);return options.receipt??{ok:true,status:args.p_apply?'cleared':'eligible'};};
 return {calls,run:()=>run(client,options.user??user(),options.noSession?null:old,options.discord??D,{...baseEnv,...options.env},fetcher,cleanup)};
}
test('18D.2/3 gate off, non-production and unrelated accounts never invoke any dependency',async()=>{
 for(const options of [{env:{IRON_LEAGUE_PHASE18_AGASSI_ENABLED:undefined}},{env:{IRON_LEAGUE_PHASE18_AGASSI_ENABLED:'false'}},{env:{VERCEL_ENV:'preview'}},{env:{NODE_ENV:'development'}},{user:{...user(),id:'44444444-4444-4444-8444-444444444444'},discord:'444444444444444444'}]){const h=harness(options);assert.equal(await h.run(),'unchanged');assert.deepEqual(h.calls,[]);}
});
test('18D.2/3 exact pilot and admin/identity guards precede any provider or privileged call',async()=>{
 for(const options of [{discord:'444444444444444444'},{user:{...user(),identities:[]}},{user:{...user(),identities:[{...user().identities[0],identity_id:S}]}},{env:{IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:D}},{env:{IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:'invalid'}},{env:{IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:'111111111111111111,111111111111111111'}},{noSession:true}]){const h=harness(options);await assert.rejects(h.run());assert.deepEqual(h.calls,[]);}
});
test('18D.2/3 wrong session claims prevent grant reads',async()=>{const h=harness({oldClaims:{...claims(),sub:I}});await assert.rejects(h.run());assert.deepEqual(h.calls,['claims']);});
test('18D.2/3 mismatched app/user or scope and failed grant read stop before cleanup/revoke',async()=>{
 for(const options of [{app:'wrong'},{grantUser:'wrong'},{scopes:['email']},{scopes:['identify','guilds']},{scopes:['identify','identify']},{grantReadError:true}]){const h=harness(options);await assert.rejects(h.run());assert.deepEqual(h.calls,['claims','grant']);}
});
test('18D.2/3 email grant uses inspection, one revoke and rejection check, then local signout only',async()=>{const h=harness({scopes:['identify','email']});assert.equal(await h.run(),'renew');assert.deepEqual(h.calls,['claims','grant','inspect','revoke','grant','local-signout']);});
test('18D.2/3 denied inspection or missing secret prevents revoke; unknown response never retries or cleans',async()=>{
 for(const [options,expected] of [[{env:{IRON_LEAGUE_PHASE18_DISCORD_SECRET:undefined}},['claims','grant']],[{receipt:{ok:false}},['claims','grant','inspect']],[{revokeError:true},['claims','grant','inspect','revoke']],[{rejectedStatus:200},['claims','grant','inspect','revoke','grant']],[{signoutError:{}},['claims','grant','inspect','revoke','grant','local-signout']]]){const h=harness({scopes:['identify','email'],...options});await assert.rejects(h.run());assert.deepEqual(h.calls,expected);}
});
test('18D.2/3 clean provider scope requires exact cleanup, refresh, new claims and verified user',async()=>{
 for(const status of ['clean','cleared']){const h=harness({receipt:{ok:true,status},env:{IRON_LEAGUE_PHASE18_DISCORD_SECRET:undefined}});assert.equal(await h.run(),'ready');assert.deepEqual(h.calls,['claims','grant','cleanup','refresh','claims','user','access']);}
});
test('18D.2/3 unknown cleanup receipt never refreshes; refresh failure or leaked email never yields ready',async()=>{
 for(const options of [{receipt:{ok:true,status:'eligible'}},{refreshError:{}},{newClaims:{...claims(),email:'fixture@example.invalid'}},{newClaims:{...claims(),user_metadata:{email:null,email_verified:false}}},{newClaims:{...claims(),session_id:I}},{freshUser:{...user(),email:'fixture@example.invalid'}},{freshUser:{...user(),identities:[{...user().identities[0],identity_data:{email:'fixture@example.invalid',email_verified:false}}]}},{actualUser:{...user(),user_metadata:{email:'fixture@example.invalid',email_verified:false}}},{access:false}]){const h=harness(options);await assert.rejects(h.run());assert.equal(h.calls.filter(c=>c==='cleanup').length,1);assert.equal(h.calls.filter(c=>c==='revoke').length,0);}
});
test('18D.2/3 source boundary after getUser/access, default-off, no admin transition, discard exchange cookies for renewal',()=>{
 const s=read('app/auth/public-callback/route.ts');const gate=s.indexOf('!adminTarget && process.env.VERCEL_ENV');assert.ok(gate>s.indexOf('if (access.error || access.data !== true) return failure'));assert.match(s,/IRON_LEAGUE_PHASE18_AGASSI_ENABLED === "true"/);assert.match(s,/exchange\?\.session/);assert.match(s,/if \(transition === "renew"\) \{[\s\S]*?return failure;/);assert.ok(s.indexOf('return failure;',gate)<s.indexOf('return success;',gate));assert.doesNotMatch(s,/SUPABASE_SECRET_KEY|PHASE18_DISCORD_SECRET/);
});
test('18D.2/3 review SQL blocked, exact target, erasure guard before locks, no browser/service grants or table ACL changes',()=>{
 const s=read('sql/REVIEW-ONLY-phase18-agassi-email-cleanup.sql');assert.ok(s.indexOf('RAISE EXCEPTION')<s.indexOf('CREATE FUNCTION'));assert.match(s,/ROLLBACK;\s*$/);assert.match(s,/SECURITY DEFINER/);assert.match(s,/SET search_path = pg_catalog, pg_temp/);assert.ok(s.indexOf('PERFORM public.il_account_erasure_guard_v1')<s.indexOf('FOR UPDATE'));assert.match(s,/il_prod_discord_allowlist_v1/);assert.match(s,/WHERE id=p_session AND user_id=p_user/);assert.ok(s.indexOf('IF NOT p_apply THEN RETURN')<s.indexOf('UPDATE auth.identities'));assert.match(s,/REVOKE ALL ON FUNCTION[^;]*FROM PUBLIC,anon,authenticated,service_role,supabase_auth_admin/);assert.doesNotMatch(s,/^\s*GRANT\b/im);assert.doesNotMatch(s,/\bDELETE FROM|\bTRUNCATE\b|\bALTER TABLE\b/i);assert.match(s,/to_jsonb\(l1\) IS DISTINCT FROM to_jsonb\(l0\)/);
});
function routeHarness({enabled='true',admin=false,transition='ready',fail=false,access=true}={}){
 const writes=[], calls=[];let bridge;
 class FakeResponse {constructor(body,opts={}){this.headers=new Headers(opts.headers);this.status=opts.status??200;this.writes=[];this.cookies={set:(...args)=>this.writes.push(args)};}static redirect(url){const r=new FakeResponse(null,{status:307});r.headers.set('Location',url);return r;}}
 const origin='https://ironleague.com.ua';
 const jar=new Map(admin?[['hint','/admin']]:[]);
 const client={auth:{exchangeCodeForSession:async code=>{calls.push('exchange');assert.equal(code,'fixture-code');bridge.setAll([{name:'sb-test-auth-token',value:'old-email-session',options:{path:'/'}},{name:'sb-test-auth-token.1',value:'old-chunk',options:{path:'/'}}]);return {data:{session:session()},error:null};},getUser:async()=>{calls.push('verified-user');return {data:{user:user()},error:null};}},rpc:async()=>{calls.push('access');return {data:access,error:null};}};
 const route=load('app/auth/public-callback/route.ts',{
 'next/server':{NextResponse:FakeResponse},'@supabase/ssr':{createServerClient:(url,key,options)=>{bridge=options.cookies;return client;}},
 '../../../lib/discord-identity-provider-id':provider,'../../../lib/player-public-oauth-policy':{PUBLIC_ORIGIN:origin,publicDiscordAuthEnabled:()=>true},
 '../../../lib/player-account-admin-access-policy':{adminDiscordIdentityAllowed:()=>true},'../../../lib/admin-access-policy':{adminAccessMode:()=> 'required'},
 '../../../lib/admin-login-return':{ADMIN_RETURN_COOKIE:'hint',ADMIN_RETURN_COOKIE_PATH:'/',parseAdminReturnPath:v=>v??null,adminLoginPath:()=>'/admin/login'},
 '../../../lib/phase18-agassi-transition-server':{runPhase18AgassiTransition:async(c,u,s,d)=>{calls.push('transition');assert.equal(c,client);assert.equal(u.id,U);assert.equal(s.user.id,U);assert.equal(d,D);if(fail)throw Error('failure');if(transition==='ready'){bridge.setAll([{name:'sb-test-auth-token',value:'refreshed-clean-session',options:{path:'/'}},{name:'sb-test-auth-token.1',value:'',options:{path:'/',maxAge:0}}]);}return transition;}}
 },{process:{env:{...baseEnv,IRON_LEAGUE_PHASE18_AGASSI_ENABLED:enabled}}});
 const request={headers:new Headers({host:'ironleague.com.ua','x-forwarded-proto':'https'}),nextUrl:new URL(origin+'/auth/public-callback?code=fixture-code'),cookies:{get:n=>jar.has(n)?{value:jar.get(n)}:undefined,getAll:()=>[...jar].map(([name,value])=>({name,value})),set:(n,v)=>jar.set(n,v)}};
 return {run:()=>route.GET(request),calls,writes};
}
test('18D.2/3 actual callback never imports the transition for flag-off or administrative routing; blocked access still fails closed',async()=>{
 for(const [options,path] of [[{enabled:'false'},'/account'],[{admin:true},'/admin'],[{access:false},'/auth/discord?oauth=error']]){const h=routeHarness(options),r=await h.run();assert.equal(r.headers.get('Location'),'https://ironleague.com.ua'+path);assert.deepEqual(h.calls,['exchange','verified-user','access']);if(options.access===false)assert.equal(r.writes.length,0);}
});
test('18D.2/3 actual callback rejects provisional cookies after renewal and on unknown failure; success forwards refreshed chunks',async()=>{
 for(const [options,path] of [[{transition:'renew'},'/auth/discord?oauth=renew'],[{fail:true},'/auth/discord?oauth=error'],[{transition:'ready'},'/account']]){const h=routeHarness(options),r=await h.run();assert.equal(r.headers.get('Location'),'https://ironleague.com.ua'+path);assert.deepEqual(h.calls,['exchange','verified-user','access','transition']);assert.equal(r.headers.get('Cache-Control'),'private, no-store');if(path!=='/account')assert.equal(r.writes.length,0);else {const final=new Map(r.writes.map(([n,v,o])=>[n,{v,o}]));assert.equal(final.get('sb-test-auth-token').v,'refreshed-clean-session');assert.equal(final.get('sb-test-auth-token.1').o.maxAge,0);}}
});
