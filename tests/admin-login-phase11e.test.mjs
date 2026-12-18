import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as policy from '../lib/admin-access-policy.ts';
import * as returns from '../lib/admin-login-return.ts';
import * as identity from '../lib/discord-identity-provider-id.ts';
import * as allowlist from '../lib/player-account-admin-access-policy.ts';
import * as publicPolicy from '../lib/player-public-oauth-policy.ts';

const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
const id = '123456789012345678';
const env = {NODE_ENV:'production', VERCEL_ENV:'production', PLAYER_ACCOUNTS_ENABLED:'true', IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true', IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true', IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:id, NEXT_PUBLIC_SUPABASE_URL:publicPolicy.PUBLIC_SUPABASE_ORIGIN, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'test-key'};
const user = {id:'mock-user',identities:[{provider:'discord',id}]};
const redirect = path => { throw new Error(`REDIRECT:${path}`); };
const notFound = () => { throw new Error('NOT_FOUND'); };
const jsx = (type,props) => ({type,props});
const core = {'next/navigation':{redirect,notFound},'server-only':{},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'admin-access-policy':policy,'admin-login-return':returns,'discord-identity-provider-id':identity,'player-account-admin-access-policy':allowlist,'player-public-oauth-policy':publicPolicy};
function load(path, modules={}, globals={}) {
  const out=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,path);
  const cjs={exports:{}}; const m={...core,...modules};
  runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{const key=n.split('/').at(-1);assert.ok(Object.hasOwn(m,n)||Object.hasOwn(m,key),n);return m[n]??m[key];},process:{env},URL,URLSearchParams,...globals});
  return cjs.exports;
}
const stateHarness = (options={}) => {
  let reads=0;const guard=load('lib/admin-access-page-server.ts',{'player-session-page-server':{createPageSessionClient:async()=>{reads++;if(options.throws)throw Error('auth down');if(options.noClient)return null;return {auth:{getUser:async()=>({data:{user:options.user===undefined?user:options.user},error:options.error??null})}};}}},{process:{env:options.env??env}});
  return {guard,reads:()=>reads};
};
const hiddenConstructor='/admin/universal-constructor';
test('11E return targets are exactly the existing 11 linked admin pages, excluding the separately gated constructor',()=>{
  const discovered=['/admin',...readdirSync(new URL('../app/admin',import.meta.url),{withFileTypes:true}).filter(d=>d.isDirectory()&&d.name!=='login').map(d=>'/admin/'+d.name)].sort();
  assert.ok(discovered.includes(hiddenConstructor),'expected dormant constructor page');
  const actual=discovered.filter(path=>path!==hiddenConstructor);
  assert.deepEqual([...returns.ADMIN_RETURN_PATHS].sort(),actual);
  for(const target of actual){assert.equal(returns.parseAdminReturnPath(target),target);const u=new URL(returns.adminLoginPath(target),publicPolicy.PUBLIC_ORIGIN);assert.equal(u.pathname,'/admin/login');assert.equal(u.searchParams.get('next'),target);assert.match(returns.adminReturnCookieHeader(target),/Path=\/auth\/public-callback; Max-Age=600; Secure; SameSite=Lax$/);}
  for(const input of [null,undefined,42,[],['/admin'],'/admin/login',hiddenConstructor,'/admin/','/api/admin/result','/admin/news?x=1','/admin/news#x','https://ironleague.com.ua/admin','//evil.example','/\\evil.example','/admin/../account','%2Fadmin','/admin%0d%0aSet-Cookie:x','/admin/news;Domain=evil.example',' /admin']){
    assert.equal(returns.parseAdminReturnPath(input),null);assert.equal(returns.adminLoginPath(input),'/admin/login?next=%2Fadmin');assert.equal(returns.adminReturnCookieHeader(input),`${returns.ADMIN_RETURN_COOKIE}=; Path=/auth/public-callback; Max-Age=0; Secure; SameSite=Lax`);
  }
});
test('U2 hidden constructor fails closed and uses an existing guarded return target, never a new login destination',async()=>{
  const make=(local,live,mode='required',deny=false)=>{
    const reads=[];
    const page=load('app/admin/universal-constructor/page.tsx',{
      'admin-access-page-server':{requireAdminPage:async(required,target)=>{
        reads.push(['guard',required,target]);
        if(deny)redirect(returns.adminLoginPath(target));
      }},
      'admin-access-policy':{adminAccessMode:()=>mode},
      'universal-constructor.mjs':{constructorPreviewEnabled:()=>local,constructorPublicationEnabled:()=>live},
      'players':{players:[{id:'p1',nickname:'Player'}]},
      'player-directory':{mergePlayerDirectory:(players,approved)=>{reads.push(['catalog',approved.length]);return players;}},
      'ConstructorEditor':{__esModule:true,default:'constructor-editor'}
    });
    return {run:()=>page.default(),reads};
  };
  for(const mode of ['required','legacy','blocked']){
    const h=make(false,false,mode);
    await assert.rejects(h.run(),/NOT_FOUND/);assert.deepEqual(h.reads,[]);
  }
  for(const mode of ['legacy','blocked']){
    const h=make(false,true,mode);
    await assert.rejects(h.run(),/NOT_FOUND/);assert.deepEqual(h.reads,[]);
  }
  const denied=make(false,true,'required',true);
  await assert.rejects(denied.run(),/REDIRECT:\/admin\/login\?next=%2Fadmin/);
  assert.deepEqual(denied.reads,[['guard',true,'/admin']]);
  const local=make(true,false,'legacy');const result=await local.run();
  assert.equal(result.type,'constructor-editor');assert.equal(result.props.live,false);
  assert.deepEqual(local.reads,[['catalog',0]]);
  assert.equal(returns.parseAdminReturnPath(hiddenConstructor),null);
  assert.equal(returns.adminLoginPath(hiddenConstructor),'/admin/login?next=%2Fadmin');
});
test('11E actual page guard allows verified Discord only, and sends denied/missing sessions to an exact login route',async()=>{
  for(const [options,state] of [[{},'allowed'],[{user:null},'login'],[{error:{message:'expired'}},'login'],[{user:{...user,identities:[{provider:'discord',id:'223456789012345678'}]}},'denied'],[{user:{...user,identities:[]}},'denied'],[{user:{...user,identities:[{provider:'discord',id,identity_data:{sub:'bad'}}]}},'denied'],[{env:{...env,IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:id+','+id}},'denied'],[{throws:true},'unavailable'],[{noClient:true},'blocked'],[{env:{...env,VERCEL_ENV:'preview'}},'blocked']]){
    const {guard}=stateHarness(options);assert.equal(await guard.adminPageState(true),state);
    if(state==='allowed') await guard.requireAdminPage(true,'/admin/interseason-results');
    else await assert.rejects(guard.requireAdminPage(true,'/admin/interseason-results'),state==='blocked'?/NOT_FOUND/:/REDIRECT:\/admin\/login\?next=%2Fadmin%2Finterseason-results/);
  }
  const h=stateHarness({env:{...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'false'},user:null});await h.guard.requireAdminPage();assert.equal(h.reads(),0);await assert.rejects(h.guard.requireAdminPage(true),/NOT_FOUND/);
});
test('11E actual login page renders no admin tools without permission, preserves gates and rejects open redirects',async()=>{
  for(const state of ['login','denied','unavailable','allowed','blocked']){
    const page=load('app/admin/login/page.tsx',{'admin-access-page-server':{adminPageState:async required=>{assert.equal(required,true);return state;}},'PublicDiscordLogin':{__esModule:true,default:'login-card'}});
    for(const input of ['/admin/interseason-results','https://evil.example',['/admin/news']]){
      const target=returns.parseAdminReturnPath(input)??'/admin';const params={searchParams:Promise.resolve({next:input})};
      if(state==='allowed') await assert.rejects(page.default(params),e=>e.message===`REDIRECT:${target}`);
      else if(state==='blocked') await assert.rejects(page.default(params),/NOT_FOUND/);
      else {const output=await page.default(params);assert.equal(output.type,'login-card');assert.equal(output.props.adminReturnTo,target);assert.equal(output.props.adminState,state);}
    }
  }
  for(const flags of [{IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'false'},{VERCEL_ENV:'preview'}]){
    const p=load('app/admin/login/page.tsx',{'admin-access-page-server':{adminPageState:async()=>assert.fail('no auth read')},'PublicDiscordLogin':{__esModule:true,default:'login-card'}},{process:{env:{...env,...flags}}});await assert.rejects(p.default({searchParams:Promise.resolve({})}),/NOT_FOUND/);
  }
});
function callbackHarness({hint,code='valid',oauthError=false,invalidUser=false,notAdmin=false,flags={},access=true,accessError=null}={}){
  const calls=[];const jar=new Map(hint===undefined?[]:[[returns.ADMIN_RETURN_COOKIE,hint]]);
  class FakeResponse {constructor(body,options={}){this.status=options.status??200;this.headers=new Headers(options.headers);this.cookies={set:(...a)=>this.writes.push(a)};this.writes=[];}static redirect(url){const r=new FakeResponse(null,{status:307});r.headers.set('location',url);return r;}}
  const client={rpc:async name=>{assert.equal(name,"il_account_erasure_self_access_v1");calls.push(["access"]);return {data:access,error:accessError};},auth:{exchangeCodeForSession:async value=>{calls.push(['exchange',value]);return {error:oauthError?{}:null};},getUser:async()=>{calls.push(['verified']);return {data:{user:invalidUser?{...user,identities:[]}:notAdmin?{...user,identities:[{provider:"discord",id:"223456789012345678"}]}:user},error:null};}}};
  const request={headers:new Headers({host:'ironleague.com.ua','x-forwarded-proto':'https'}),nextUrl:new URL(publicPolicy.PUBLIC_ORIGIN+'/auth/public-callback'+(code===null?'':'?code='+code)),cookies:{get:n=>jar.has(n)?{value:jar.get(n)}:undefined,getAll:()=>[...jar].map(([name,value])=>({name,value})),set:(n,v)=>jar.set(n,v)}};
  const route=load('app/auth/public-callback/route.ts',{'next/server':{NextResponse:FakeResponse},'@supabase/ssr':{createServerClient:(url,key,options)=>{assert.equal(url,publicPolicy.PUBLIC_SUPABASE_ORIGIN);assert.equal(key,'test-key');calls.push(['create']);options.cookies.setAll([{name:'sb-test-auth-token',value:'session',options:{path:'/'}}]);return client;}}},{process:{env:{...env,...flags}},Headers});
  return {run:()=>route.GET(request),calls};
}
test('11E actual callback retains existing OAuth endpoint, verifies identity, replays session cookies and clears only the return hint',async()=>{
  for(const [hint,target] of [[undefined,'/account'],['/admin/interseason-results','/admin/interseason-results'],['/admin/player-emblems','/admin/player-emblems'],['//evil.example','/account'],['/admin/login','/account']]){
    const h=callbackHarness({hint});const r=await h.run();assert.equal(r.headers.get('location'),publicPolicy.PUBLIC_ORIGIN+target);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(h.calls.map(x=>x[0]),['create','exchange','verified','access']);assert.ok(r.writes.some(x=>x[0]==='sb-test-auth-token'&&x[1]==='session'));
    assert.equal(r.writes.some(x=>x[0]===returns.ADMIN_RETURN_COOKIE&&x[2].path===returns.ADMIN_RETURN_COOKIE_PATH&&x[2].maxAge===0),hint!==undefined);
  }
  const denied=await callbackHarness({hint:'/admin/news',notAdmin:true}).run();assert.equal(denied.headers.get('location'),publicPolicy.PUBLIC_ORIGIN+returns.adminLoginPath('/admin/news'));assert.ok(denied.writes.some(x=>x[0]==='sb-test-auth-token'));
  const off=await callbackHarness({hint:'/admin',flags:{IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'false'}}).run();assert.equal(off.headers.get('location'),publicPolicy.PUBLIC_ORIGIN+'/account');
});
test('11E actual callback failure never grants a session, preserves admin retry target, and gated deployment stays closed',async()=>{
  for(const opts of [{code:null},{oauthError:true},{invalidUser:true},{access:false},{access:null},{access:true,accessError:{}}]){
    const h=callbackHarness({hint:'/admin/player-result-submissions',...opts});const r=await h.run();assert.equal(r.headers.get('location'),publicPolicy.PUBLIC_ORIGIN+returns.adminLoginPath('/admin/player-result-submissions',true));assert.equal(r.writes.length,1);assert.equal(r.writes[0][0],returns.ADMIN_RETURN_COOKIE);assert.equal(r.writes[0][2].maxAge,0);
  }
  const normal=await callbackHarness({oauthError:true}).run();assert.equal(normal.headers.get('location'),publicPolicy.PUBLIC_ORIGIN+'/auth/discord?oauth=error');
  const off=callbackHarness({hint:'/admin',flags:{IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'false'}});assert.equal((await off.run()).status,404);assert.deepEqual(off.calls,[]);
});
const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
const text=v=>Array.isArray(v)?Array.from(v).map(text).join(' '):v&&typeof v==='object'&&v.props?text(v.props.children):typeof v==='string'?v:'';
test('11E actual browser login uses fixed callback, clears a stale hint for normal players, and shows explicit denied state',async()=>{
  for(const [props,failed] of [[{},false],[{adminReturnTo:'/admin/interseason-results',adminState:'login'},false],[{adminReturnTo:'/admin/news',adminState:'denied'},true]]){
    const cookies=[],calls=[];const document={set cookie(v){cookies.push(v);}};const hooks={useState:v=>[v,()=>{}],useEffect:()=>{}};
    const view=load('app/auth/discord/PublicDiscordLogin.tsx',{'react':hooks,'@supabase/ssr':{createBrowserClient:()=>({auth:{signInWithOAuth:async options=>{calls.push(options);return {error:failed?{}:null};}}})}},{window:{location:{origin:publicPolicy.PUBLIC_ORIGIN,search:''}},document});
    const output=view.default(props);if(props.adminState==='denied')assert.match(text(output),/не має прав адміністратора/);if(props.adminReturnTo)assert.match(text(output),/Вхід до адмін-панелі/);
    const button=nodes(output).find(n=>n.type==='button');button.props.onClick();await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);assert.equal(calls[0].provider,'discord');assert.equal(calls[0].options.redirectTo,publicPolicy.PUBLIC_ORIGIN+'/auth/public-callback');assert.equal(calls[0].options.queryParams.scope,'identify');assert.equal(Object.hasOwn(calls[0].options,'scopes'),false);assert.equal(cookies[0],returns.adminReturnCookieHeader(props.adminReturnTo));if(failed)assert.equal(cookies.at(-1),returns.adminReturnCookieHeader(null));
  }
});
test('11E existing admin pages remain individually guarded before rendering; new mobile menu uses an explicit accessible modal',()=>{
  for(const path of returns.ADMIN_RETURN_PATHS){const s=read('app'+path+'/page.tsx');assert.match(s,/await requireAdminPage\(/);if(path!=='/admin')assert.ok(s.includes(`, "${path}")`));}
  const shell=read('components/admin/AdminWorkspaceClient.tsx');assert.match(shell,/showModal\(\)/);assert.match(shell,/aria-expanded=\{menuOpen\}/);assert.match(shell,/aria-labelledby="il-admin-menu-title"/);assert.match(shell,/opener.current\?\.focus\(\)/);
  assert.doesNotMatch(read('app/admin/login/page.tsx'),/AdminWorkspace/);
});
