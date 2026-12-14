import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { adminAccessMode, adminRequestOriginAllowed, dispatchAdminAccess } from '../lib/admin-access-policy.ts';
import { shouldRefreshPlayerPage } from '../lib/player-session-policy.ts';
const source = p=>readFileSync(p,'utf8');
const env = {NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true'};
const origin='https://ironleague.com.ua';
const req=(method='POST',headers={},url=origin+'/api/admin/result')=>new Request(url,{method,headers:{host:'ironleague.com.ua',origin,'x-forwarded-proto':'https',...headers}});
test('global admin rollout preserves legacy only when flag is unset or literal false',()=>{
  assert.equal(adminAccessMode({}),'legacy');assert.equal(adminAccessMode({...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'false'}),'legacy');
  assert.equal(adminAccessMode(env),'required');
  for(const value of ['','TRUE','1',' true ','yes'])assert.equal(adminAccessMode({...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:value}),'blocked');
  for(const change of [{NODE_ENV:'development'},{VERCEL_ENV:'preview'},{VERCEL_ENV:undefined},{PLAYER_ACCOUNTS_ENABLED:undefined},{IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'false'},{IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED:'true'},{IRON_LEAGUE_E2E_TEST_ONLY:'true'}])assert.equal(adminAccessMode({...env,...change}),'blocked');
});
test('legacy admin mutations require same canonical HTTPS origin in enforced mode',()=>{
  for(const method of ['GET','HEAD','POST','PUT','PATCH','DELETE'])assert.ok(adminRequestOriginAllowed(req(method)));
  for(const patch of [{origin:'https://evil.example'},{origin:'null'},{host:'evil.example'},{'sec-fetch-site':'cross-site'},{'x-forwarded-proto':'http'}])assert.equal(adminRequestOriginAllowed(req('POST',patch)),false);
  assert.equal(adminRequestOriginAllowed(req('POST',{},'https://evil.example/api/admin/result')),false);
  assert.equal(adminRequestOriginAllowed(new Request(origin,{method:'POST',headers:{host:'ironleague.com.ua'}})),false);
  assert.equal(adminRequestOriginAllowed(req('OPTIONS')),false);
});
test('dispatch never reads or writes before verified authorization in required mode',async()=>{
  let calls=0,verifications=0;
  const handle=async()=>{calls++;return 200;};const deny=status=>status;
  const denied=async()=>{verifications++;return 403;};const allowed=async next=>{verifications++;return next();};
  assert.equal(await dispatchAdminAccess('blocked',req(),handle,allowed,deny),404);
  assert.equal(await dispatchAdminAccess('required',req('POST',{origin:'https://evil.example'}),handle,allowed,deny),403);
  assert.equal(calls,0);assert.equal(verifications,0);
  assert.equal(await dispatchAdminAccess('required',req(),handle,denied,deny),403);assert.equal(calls,0);
  assert.equal(await dispatchAdminAccess('required',req(),handle,allowed,deny),200);assert.equal(calls,1);
  assert.equal(await dispatchAdminAccess('legacy',req(),handle,denied,deny),200);assert.equal(calls,2);assert.equal(verifications,2);
});
test('every admin method has a server-side guard, including all formerly open GETs',()=>{
  let legacy=0,strict=0,routeCount=0;
  for(const name of readdirSync('app/api/admin')){
    const p=`app/api/admin/${name}/route.ts`;if(!existsSync(p))continue;routeCount++;const s=source(p);
    const handlers=s.split(/export async function (?:GET|POST|PUT|PATCH|DELETE)\b/).slice(1);
    for(const handler of handlers){if(/withLegacyAdminAccess\(request, async \(\) => \{/.test(handler)){assert.match(handler,/^\([^)]*\)\s*\{\s*return withLegacyAdminAccess\(request, async \(\) => \{/s,name);legacy++;}else{assert.match(handler,/withPlayerAccountAdminDiscordGuard\(request,/,name);strict++;}}
  }
  assert.equal(routeCount,47);assert.equal(legacy,57);assert.equal(strict,13);
  const boundary=source('lib/admin-access-server.ts');assert.match(boundary,/withPlayerAccountAdminDiscordGuard\(request, authorizedHandler\)/);assert.match(boundary,/markPrivateSessionResponse/);
  const guard=source('lib/player-account-admin-access-server.ts');assert.match(guard,/auth.getUser\(\)/);assert.match(guard,/adminDiscordIdentityAllowed\(discordId, allowedIds\)/);assert.match(guard,/applyAuthCookies\(result\)/);
});
test('all 11 admin pages check before rendering and legacy client UI stays separate',()=>{
  const pages=['','coefficient-adjustments','featured-matches','interseason-draw-preview','interseason-results','news','player-accounts','player-emblems','player-replacements','player-result-submissions','tournaments'];
  for(const page of pages){const path='app/admin/'+(page?page+'/':'');const s=source(path+'page.tsx');if (!page) assert.match(s,/await requireAdminPage\(\)/); else assert.ok(s.includes(`, "/admin/${page}")`),page); assert.match(s,/await requireAdminPage\((?:true|false|!isLocal)?(?:, "\/admin\/[a-z-]+")?\)/,page);assert.ok(s.indexOf('await requireAdminPage(')<s.indexOf('return <')||s.includes('return ('),page);assert.match(s,/force-dynamic/);assert.doesNotMatch(s,/^"use client"/);if(s.includes('AdminClient'))assert.match(source(path+'AdminClient.tsx'),/^"use client"/);}
  const guard=source('lib/admin-access-page-server.ts');assert.match(guard,/createPageSessionClient\(\)/);assert.match(guard,/auth.getUser\(\)/);assert.match(guard,/adminDiscordIdentityAllowed\(getDiscordProviderId\(identity\), process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS\)/);assert.match(guard,/notFound\(\)/);assert.match(guard,/mode === 'legacy' && !alwaysRequired/);assert.match(source('app/admin/interseason-results/page.tsx'),/requireAdminPage\(true, "\/admin\/interseason-results"\)/);assert.match(source('app/admin/interseason-draw-preview/page.tsx'),/requireAdminPage\(!isLocal, "\/admin\/interseason-draw-preview"\)/);
});
test('public association GETs are isolated, fixed read-only handlers; no private admin route dependency',()=>{
  for(const name of ['playoff','series']){
    const p=source(`app/api/public/association-${name}/route.ts`);assert.equal((p.match(/export async function /g)||[]).length,1);assert.match(p,/export async function GET/);assert.doesNotMatch(p,/admin-access|withLegacyAdminAccess/);
    const s=source(`lib/public-association-${name}-server.ts`);assert.match(s,/import "server-only"/);assert.match(s,/\.from\("matches"\)/);assert.match(s,/\.eq\(\s*"competition",\s*"associations-cup"/);assert.doesNotMatch(s,/\.insert\(|\.update\(|\.delete\(|\.rpc\(|error\.message|\.select\([\s`]*\*/);
  }
  for(const p of ['components/AssociationCupCalendar.tsx','components/AssociationCupPlayoffBracket.tsx']){const s=source(p);assert.match(s,/\/api\/public\/association-playoff/);assert.doesNotMatch(s,/\/api\/admin\//);}
  assert.match(source('components/AssociationCupCalendar.tsx'),/\/api\/public\/association-series/);
});
test('session refresh expands to admin pages only with explicit enforcement and session cookie',()=>{
  const cookie='sb-mrihbcbmpzenhepaglcm-auth-token';
  for(const p of ['/admin','/admin/news','/admin/player-accounts']){assert.equal(shouldRefreshPlayerPage(p,origin,'GET',env,[cookie]),true);assert.equal(shouldRefreshPlayerPage(p,origin,'GET',{},[cookie]),false);assert.equal(shouldRefreshPlayerPage(p,origin,'GET',env,[]),false);}
  for(const p of ['/','/api/admin/result','/api/public/association-series','/administrator','/players/a'])assert.equal(shouldRefreshPlayerPage(p,origin,'GET',env,[cookie]),false);
});
