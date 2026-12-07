import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {productionSessionConfig, shouldRefreshPlayerPage, createSessionCookieBridge, markPrivateSessionResponse} from '../lib/player-session-policy.ts';
const env = {NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'public-key'};
const host='ironleague.com.ua', origin='https://'+host, cookie='sb-mrihbcbmpzenhepaglcm-auth-token';
const src=p=>readFileSync(p,'utf8');
test('session client requires canonical production environment, host and database',()=>{
  assert.ok(productionSessionConfig(env,host,'https'));
  for(const changed of [{VERCEL_ENV:'preview'},{VERCEL_ENV:undefined},{NODE_ENV:'development'},{IRON_LEAGUE_E2E_TEST_ONLY:'true'},{NEXT_PUBLIC_SUPABASE_URL:'https://other.supabase.co'},{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+'/bad'},{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:' '}]) assert.equal(productionSessionConfig({...env,...changed},host,'https'),null);
  assert.equal(productionSessionConfig(env,'attacker.example','https'),null);
  assert.equal(productionSessionConfig(env,host,'http'),null);
});
test('refresh is limited to enabled server-private GET pages with a session cookie',()=>{
  assert.equal(shouldRefreshPlayerPage('/account',origin,'GET',env,[cookie]),true);
  assert.equal(shouldRefreshPlayerPage('/account',origin,'GET',env,[cookie+'.0']),true);
  for(const path of ['/','/players/a','/history','/interseason','/account/link-player','/api/player-account/matches','/auth/public-callback','/auth/discord-pilot']) assert.equal(shouldRefreshPlayerPage(path,origin,'GET',env,[cookie]),false,path);
  for(const names of [[],[cookie+'-code-verifier'],['sb-other-auth-token']]) assert.equal(shouldRefreshPlayerPage('/account',origin,'GET',env,names),false);
  assert.equal(shouldRefreshPlayerPage('/account',origin,'POST',env,[cookie]),false);
  assert.equal(shouldRefreshPlayerPage('/account','https://other.example','GET',env,[cookie]),false);
  assert.equal(shouldRefreshPlayerPage('/account',origin,'GET',{},[cookie]),false);
});
test('interseason proxy refresh honors independent write and result switches',()=>{
  const e={...env,IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true',IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS:'123456789012345678'};
  const check=(path,flags)=>shouldRefreshPlayerPage(path,origin,'GET',flags,[cookie]);
  assert.ok(check('/admin/interseason-draw-preview',e));
  assert.equal(check('/admin/interseason-results',e),false);
  assert.ok(check('/admin/interseason-results',{...e,IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED:'true'}));
  for(const key of ['IRON_LEAGUE_INTERSEASON_WRITE_ENABLED','IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED','IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS']) assert.equal(check('/admin/interseason-draw-preview',{...e,[key]:undefined}),false);
});
test('cookie bridge forwards refreshed request and replays all batches, including clearing chunks',()=>{
  const jar=new Map([[cookie,'old'],[cookie+'.1','stale']]);
  const bridge=createSessionCookieBridge(()=>[...jar].map(([name,value])=>({name,value})),(n,v)=>jar.set(n,v));
  bridge.setAll([{name:cookie,value:'new',options:{path:'/',secure:true}}],{'Cache-Control':'public','Expires':'0'});
  bridge.setAll([{name:cookie+'.1',value:'',options:{path:'/',maxAge:0}}],{'Pragma':'no-cache'});
  assert.deepEqual(bridge.getAll(),[{name:cookie,value:'new'},{name:cookie+'.1',value:''}]);
  const h=new Headers({'Vary':'RSC, Accept-Encoding'}), writes=[];
  bridge.apply(h,(...args)=>writes.push(args));
  assert.deepEqual(writes,[[cookie,'new',{path:'/',secure:true}],[cookie+'.1','',{path:'/',maxAge:0}]]);
  assert.equal(h.get('Cache-Control'),'private, no-store'); assert.equal(h.get('Expires'),'0'); assert.equal(h.get('Pragma'),'no-cache'); assert.equal(h.get('Vary'),'RSC, Accept-Encoding, Cookie');
});
test('cookie bridge is isolated per request; private headers preserved even with no updates',()=>{
  const a=createSessionCookieBridge(()=>[],()=>{}), b=createSessionCookieBridge(()=>[],()=>{});
  a.setAll([{name:'secret',value:'a',options:{}}]);
  const h=new Headers({Vary:'Cookie, RSC'}); const writes=[];
  b.apply(h,(...x)=>writes.push(x)); assert.deepEqual(writes,[]); assert.equal(h.get('Vary'),'Cookie, RSC'); assert.equal(h.get('Cache-Control'),'private, no-store');
  h.set('Vary','*'); markPrivateSessionResponse(h); assert.equal(h.get('Vary'),'*');
});
test('proxy builds final response after refresh, preserves cookies and never authorizes or handles APIs',()=>{
  const s=src('proxy.ts'); assert.match(s,/matcher: \['\/account', '\/admin\/interseason-draw-preview', '\/admin\/interseason-results'\]/);
  assert.ok(s.indexOf('await session.client.auth.getClaims()')<s.indexOf('const response = next();'));
  assert.match(s,/session.applyAuthCookies\(response\)/); assert.match(s,/NextResponse.next\(\{ request: \{ headers: request.headers \}/);
  assert.doesNotMatch(s,/getSession\(|SUPABASE_SECRET_KEY|\.from\(|redirect\(/);
});
test('all production session readers retain getUser authorization and independent gates',()=>{
  for(const path of ['app/account/page.tsx','app/admin/interseason-results/page.tsx','app/admin/interseason-draw-preview/page.tsx']) {
    const s=src(path); assert.match(s,/await createPageSessionClient\(\)/); assert.match(s,/auth.getUser\(\)/); assert.match(s,/getDiscordProviderId/); assert.doesNotMatch(s,/auth.getSession\(/);
  }
  for(const path of ['lib/player-account-ownership-server.ts','lib/player-account-admin-access-server.ts','lib/player-account-link-server.ts','lib/player-profile-request-server.ts']) {
    const s=src(path); assert.match(s,/createRequestSession\(request\)/); assert.match(s,/auth.getUser\(\)/); assert.match(s,/getDiscordProviderId/); assert.match(s,/applyAuthCookies/);
  }
  const s=src('lib/player-session-server.ts'); assert.match(s,/productionSessionConfig/); assert.match(s,/bridge.apply/); assert.doesNotMatch(s,/SUPABASE_SECRET_KEY|service_role|auth.getSession\(/);
});
