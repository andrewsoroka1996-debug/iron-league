import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const page = read("app/account/link-player/page.tsx");
const form = read("components/player-account/ExistingPlayerLinkForm.tsx");
const linkApi = read("app/api/player-account/link-requests/route.ts");
const server = read("lib/player-account-link-server.ts");
const profilePage = read("app/account/new-player/page.tsx");

test("link page is server gated, no-indexed and presents public legacy and dynamic player data", () => {
  assert.match(page, /existingPlayerApplicationsEnabled\(\s*process\.env\.PLAYER_ACCOUNTS_ENABLED,\s*process\.env\.IRON_LEAGUE_EXISTING_PLAYER_APPLICATIONS_ENABLED,\s*\)/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /index: false/);
  assert.match(page, /\[\.\.\.players, \.\.\.await listDynamicPlayers\(\)\]/);
  assert.match(page, /\.filter\(\(\{ id \}\) => isLinkablePlayerId\(id\)\)/);
  assert.match(page, /\.map\(\(\{ id, nickname \}\) => \(\{ id, nickname \}\)\)/);
  assert.doesNotMatch(page, /SUPABASE_SECRET_KEY|admin\.rpc\(/);
});

test("application form never grants ownership, submits only selected known player ID to protected API", () => {
  assert.match(form, /\/api\/player-account\/link-requests/);
  assert.match(form, /method: "POST"/);
  assert.match(form, /JSON\.stringify\(\{ playerId \}\)/);
  assert.match(form, /known\.has\(playerId\)/);
  assert.match(form, /pending \|\| approved/);
  assert.match(form, /credentials: "same-origin"/);
  assert.doesNotMatch(form, /SUPABASE_SECRET_KEY|auth_user_id|admin_decide_player_discord_link|localStorage/);
});

test("statuses and existing API preserve admin-only approval", () => {
  for (const status of ['"pending": return "На розгляді"', '"approved": return "Схвалено"', '"rejected": return "Відхилено"']) {
    assert.ok(form.includes(status));
  }
  assert.match(form, /request\.status === "approved" && known\.has\(request\.player_id\)/);
  assert.match(linkApi, /handlePlayerLinkRequest/);
  assert.match(server, /client\.auth\.getUser\(\)/);
  assert.match(server, /await resolvePublicPlayer\(playerId, \{ strict: true \}\)/);
  assert.match(server, /await resolvePublicPlayer\(pendingRequest.player_id, \{ strict: true \}\)/);
  assert.match(server, /admin\.rpc\("admin_decide_player_discord_link_v53"/);
  assert.match(profilePage, /href="\/account\/link-player"/);
});

// Exercise the actual server modules with isolated in-memory adapters. No Auth,
// SQL, HTTP or Storage requests are made against the production project.
import ts from "typescript";
import { players as legacyPlayers } from "../data/players.ts";
import * as linkPolicy from "../lib/player-account-link-policy.ts";
import * as accessPolicy from "../lib/player-account-access-policy.ts";
import * as decisionPolicy from "../lib/player-application-decision-policy.ts";
import * as identityPolicy from "../lib/discord-identity-provider-id.ts";
function compile(path, modules, env = {}) {
  const result = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, reportDiagnostics: true });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const m = { exports: {} };
  new Function('require','module','exports','process',result.outputText)(name => { assert.ok(Object.hasOwn(modules,name),name); return modules[name]; }, m, m.exports, {env});
  return m.exports;
}
const claimTarget = 'new-existing-player';
const testDiscord = '123456789012345678';
const testUser = { id: 'test-user', identities: [{provider:'discord',id:testDiscord}] };
const testRequestId = 'b0136af4-f070-4bd5-b015-70d8c30ee4e3';
function catalogueHarness({enabled=true, fail=false, rows=[{id:claimTarget,nickname:'NewExistingPlayer'}]}={}) {
  const calls=[];
  const client={from(table){assert.equal(table,'player_profiles');calls.push(table);return {
    select(fields){assert.equal(fields,'id,nickname');return {
      eq(k,v){assert.equal(k,'id');return {maybeSingle:async()=>fail?{error:{code:'unavailable'}}:{data:rows.find(r=>r.id===v)??null}};},
      order(){return {range:async()=>fail?{error:{code:'unavailable'}}:{data:rows}};}
    };}
  };}};
  const api=compile('lib/dynamic-player-profiles-server.ts',{'server-only':{},'@supabase/supabase-js':{createClient:()=>client},'next/server':{connection:async()=>{}},'../data/players':{players:legacyPlayers}}, {IRON_LEAGUE_DYNAMIC_PLAYER_PROFILES_ENABLED:String(enabled),NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'public-test'});
  return {api,calls};
}
test('10C actual dynamic catalogue resolves only exact canonical public targets; strict errors are not missing profiles',async()=>{
  const {api,calls}=catalogueHarness();
  assert.equal((await api.resolvePublicPlayer(legacyPlayers[0].id,{strict:true})).source,'legacy');assert.equal(calls.length,0);
  assert.equal((await api.resolvePublicPlayer(claimTarget,{strict:true})).source,'dynamic');
  assert.equal(await api.resolvePublicPlayer('NEW-EXISTING-PLAYER',{strict:true}),null);
  assert.equal(await api.resolvePublicPlayer('unknown-player',{strict:true}),null);
  const disabled=catalogueHarness({enabled:false});assert.equal(await disabled.api.resolvePublicPlayer(claimTarget,{strict:true}),null);assert.equal(disabled.calls.length,0);
  const failed=catalogueHarness({fail:true});await assert.rejects(failed.api.resolvePublicPlayer(claimTarget,{strict:true}),/lookup failed/);
  const collision=catalogueHarness({rows:[{id:claimTarget,nickname:legacyPlayers[0].nickname}]});assert.equal(await collision.api.resolvePublicPlayer(claimTarget,{strict:true}),null);
});
test('10C actual form page lists both sources, excludes archive-only IDs and withholds form on catalogue failure',async()=>{
  const jsx=(type,props)=>({type,props});
  const render=async(api,enabled=true)=>compile('app/account/link-player/page.tsx',{'next/navigation':{notFound(){throw Error('notFound');}},'react/jsx-runtime':{jsx,jsxs:jsx},'../../../data/players':{players:legacyPlayers},'../../../lib/dynamic-player-profiles-server':api,'../../../lib/player-account-link-policy':linkPolicy,'../../../lib/player-account-access-policy':accessPolicy,'../../../components/player-account/ExistingPlayerLinkForm':{default:'Form',__esModule:true}},{PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_EXISTING_PLAYER_APPLICATIONS_ENABLED:String(enabled)}).default();
  const nodes=v=>Array.isArray(v)?v.flatMap(nodes):v&&v.props?[v,...nodes(v.props.children)]:[];
  const {api}=catalogueHarness({rows:[{id:claimTarget,nickname:'NewExistingPlayer'},{id:'jackson-ua89',nickname:'ArchiveOnly'}]});
  const form=nodes(await render(api)).find(n=>n.type==='Form');assert.equal(form.props.players.length,legacyPlayers.length+1);assert.ok(form.props.players.some(p=>p.id===claimTarget));assert.ok(form.props.players.every(p=>p.id!=='jackson-ua89'&&Object.keys(p).sort().join(',')==='id,nickname'));
  const failed=catalogueHarness({fail:true});assert.ok(!nodes(await render(failed.api)).some(n=>n.type==='Form'));
  await assert.rejects(render(api,false),/notFound/);
});
function linkHarness({target=claimTarget,enabled=true,fail=false,user=testUser,pending=false,existing=false,approval=true,intake=true,discord=testDiscord,access=true,accessError=null}={}) {
  const catalog=catalogueHarness({enabled,fail});const calls=[];
  const pendingRow={auth_user_id:testUser.id,player_id:target,discord_user_id:testDiscord,status:'pending'};
  const session={auth:{getUser:async()=>({data:{user}})},rpc:async name=>{assert.equal(name,"il_account_erasure_self_access_v1");return {data:access,error:accessError};},from(table){return {select(){return {eq(){const chain={eq(){return chain},limit:async()=>({data:pending?[{id:'pending'}]:[]}),maybeSingle:async()=>({data:existing?{player_id:'another'}:null})};return chain;}};}};}};
  const writer={from(table){assert.equal(table,'player_discord_link_requests');return {
    insert(row){calls.push(['insert',row]);return {select(){return {single:async()=>({data:{id:testRequestId,player_id:row.player_id,status:'pending'}})};}};},
    select(){return {eq(){return {maybeSingle:async()=>({data:pendingRow})};}};}
  };},auth:{admin:{getUserById:async()=>({data:{user:{identities:[{provider:'discord',id:discord}]}}})}},rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:args.p_action==='approve'?'approved':'rejected'};}};
  const api=compile('lib/player-account-link-server.ts',{'server-only':{},'./admin-password-server':{adminPasswordMatches:()=>true},'./player-session-server':{createRequestSession:()=>({client:session,applyAuthCookies(){}})},'@supabase/supabase-js':{createClient:()=>writer},'next/server':{NextResponse:{json:(body,{status})=>({body,status,headers:new Headers()})}},'./dynamic-player-profiles-server':catalog.api,'./player-account-request-policy':{ACCOUNT_JSON_MAX_BYTES:8192,checkAccountPost:()=>({ok:true}),readAccountJson:async request=>({ok:true,value:request})},'./player-application-decision-policy':decisionPolicy,'./discord-identity-provider-id':identityPolicy,'./player-account-access-policy':accessPolicy,'./player-account-link-policy':linkPolicy},{PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_EXISTING_PLAYER_APPLICATIONS_ENABLED:String(intake),IRON_LEAGUE_EXISTING_PLAYER_APPROVAL_ENABLED:String(approval),NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid',SUPABASE_SECRET_KEY:'test-not-real'});
  return {calls,catalog,submit:(id=target)=>api.handlePlayerLinkRequest({playerId:id,auth_user_id:'forged'},'POST'),approve:(expectedPlayerId=target,expectedDiscordId=testDiscord)=>api.handleAdminLinkRequest({action:'approve',requestId:testRequestId,expectedPlayerId,expectedDiscordId}),reject:()=>api.handleAdminLinkRequest({action:'reject',requestId:testRequestId,reason:'Not the owner'})};
}
test('10C actual intake supports both catalogue sources, pending only, server-derived actor; invalid, unavailable and disabled targets never write',async()=>{
  for(const id of [legacyPlayers[0].id,claimTarget]){
    const h=linkHarness({target:id});assert.equal((await h.submit()).status,201);assert.deepEqual(h.calls,[['insert',{auth_user_id:testUser.id,player_id:id,discord_user_id:testDiscord}]]);
  }
  for(const [opts,status] of [[{target:'unknown-player'},404],[{target:'jackson-ua89'},404],[{enabled:false},404],[{fail:true},503],[{user:null},401],[{pending:true},409],[{existing:true},409],[{intake:false},404],[{access:false},403],[{access:null},503],[{access:true,accessError:{}},503]]){
    const h=linkHarness(opts);assert.equal((await h.submit()).status,status);assert.equal(h.calls.length,0);
  }
});
test('10C actual approval re-resolves exact target and verified Discord; reject remains possible during catalogue outage',async()=>{
  for(const id of [legacyPlayers[0].id,claimTarget]){const h=linkHarness({target:id});assert.equal((await h.approve()).status,200);assert.equal(h.calls[0][1],'admin_decide_player_discord_link_v53');assert.equal(h.calls[0][2].p_expected_player_id,id);}
  for(const [opts,status] of [[{target:'unknown-player'},409],[{target:'jackson-ua89'},409],[{enabled:false},409],[{fail:true},503],[{approval:false},404],[{discord:'999999999999999999'},409]]){const h=linkHarness(opts);assert.equal((await h.approve()).status,status);assert.equal(h.calls.length,0);}
  const wrong=linkHarness();assert.equal((await wrong.approve('other-player')).status,409);assert.equal(wrong.calls.length,0);
  const h=linkHarness({fail:true,approval:false});assert.equal((await h.reject()).status,200);assert.equal(h.catalog.calls.length,0);assert.equal(h.calls[0][2].p_action,'reject');
});
