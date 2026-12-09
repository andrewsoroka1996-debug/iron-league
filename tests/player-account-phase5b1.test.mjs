import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accountWriteEnabled, checkAccountPost, readAccountJson, readAccountForm, ACCOUNT_JSON_MAX_BYTES, ACCOUNT_PRODUCTION_ORIGIN } from '../lib/player-account-request-policy.ts';
const env = {NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co'};
const results = {...env,IRON_LEAGUE_PLAYER_RESULT_WRITES_ENABLED:'true'};
const baseHeaders = {host:'ironleague.com.ua',origin:ACCOUNT_PRODUCTION_ORIGIN,'content-type':'application/json','x-forwarded-proto':'https'};
const req = (body='{}', overrides={}, url=ACCOUNT_PRODUCTION_ORIGIN+'/api/player-account/profile-requests') => new Request(url,{method:'POST',headers:{...baseHeaders,...overrides},body});
const check = (request, e=env) => checkAccountPost(request,e,'application/json',ACCOUNT_JSON_MAX_BYTES);
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('account writes fail closed in local, preview, pilot and wrong DB even if feature enabled',()=>{
 assert.equal(accountWriteEnabled(env),true);
 for(const change of [{NODE_ENV:'development'},{VERCEL_ENV:'preview'},{VERCEL_ENV:undefined},{PLAYER_ACCOUNTS_ENABLED:'TRUE'},{IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:undefined},{IRON_LEAGUE_E2E_TEST_ONLY:'true'},{IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED:'true'},{NEXT_PUBLIC_SUPABASE_URL:'https://other.supabase.co'},{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+'/x'},{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+'?x=1'}]) assert.equal(accountWriteEnabled({...env,...change}),false,JSON.stringify(change));
 assert.equal(accountWriteEnabled(env,true),false);assert.equal(accountWriteEnabled(results,true),true);
});
test('same canonical HTTPS origin required; cross-site and host spoof rejected',()=>{
 assert.equal(check(req()).ok,true);
 for(const h of [{origin:'null'},{origin:'https://attacker.invalid'},{host:'attacker.invalid'},{'x-forwarded-proto':'http'},{'sec-fetch-site':'cross-site'}]) assert.equal(check(req('{}',h)).status,403);
 assert.equal(check(req('{}',{},'https://preview.vercel.app/api')).status,403);
 assert.equal(check(new Request(ACCOUNT_PRODUCTION_ORIGIN,{method:'POST',body:'{}',headers:{host:'ironleague.com.ua','content-type':'application/json'}})).status,403);
 assert.equal(check(req(),{...env,VERCEL_ENV:'preview'}).status,404);
});
test('strict content-type, encoding and declared byte size',()=>{
 for(const h of [{'content-type':'application/jsonx'},{'content-type':'text/plain'},{'content-encoding':'gzip'}]) assert.equal(check(req('{}',h)).status,415);
 for(const v of ['0','-1','NaN','2.5','20001','9999999999999999999999']) assert.equal(check(req('{}',{'content-length':v})).status,413);
 assert.equal(check(req('{}',{'content-type':'application/json; charset=utf-8','content-length':'2'})).ok,true);
});
test('bounded JSON counts UTF-8 actual bytes, not just advertised size',async()=>{
 assert.deepEqual(await readAccountJson(req('{"a":"І"}')),{ok:true,value:{a:'І'}});
 assert.equal((await readAccountJson(req('x'.repeat(20001)))).status,413);
 assert.equal((await readAccountJson(req('x'.repeat(20001),{'content-length':'2'}))).status,413);
 assert.equal((await readAccountJson(req('{}',{'content-length':'3'}))).status,400);
 assert.equal((await readAccountJson(req('{'))).status,400);
 assert.equal((await readAccountJson(req(''))).status,400);
 assert.equal((await readAccountJson(req(new Uint8Array([0xff])))).status,400);
});
test('bounded multipart preserves fields and rejects actual overflow or invalid boundary',async()=>{
 const form=new FormData();form.set('items','[]');form.set('evidence_1',new Blob(['abc'],{type:'image/png'}),'a.png');
 const make=()=>new Request(ACCOUNT_PRODUCTION_ORIGIN,{method:'POST',body:form});
 const parsed=await readAccountForm(make(),4096);assert.equal(parsed.ok,true);assert.equal(parsed.value.get('items'),'[]');assert.equal(await parsed.value.get('evidence_1').text(),'abc');
 // Materialize the fixture once: cancelling Node's synthetic FormData producer
 // can race with its internal enqueue on some Node/Undici versions. Incoming
 // HTTP bodies are byte streams, not a client-side FormData producer.
 const encoded=make();const body=await encoded.arrayBuffer();
 const raw=new Request(ACCOUNT_PRODUCTION_ORIGIN,{method:'POST',headers:{'content-type':encoded.headers.get('content-type')},body});
 assert.equal(raw.headers.get('content-length'),null);
 assert.equal((await readAccountForm(raw,10)).status,413);
 assert.equal((await readAccountForm(req('broken',{'content-type':'multipart/form-data'}),4096)).status,400);
});
test('multipart overflow cancels incoming byte stream and awaits cancellation without reading the remainder',async()=>{
 const encoder=new TextEncoder();let pulls=0;let cancelled=false;let cancellationFinished=false;
 const stream=new ReadableStream({
  pull(controller){pulls++;if(pulls<=2)controller.enqueue(encoder.encode('123456'));else controller.close();},
  async cancel(){cancelled=true;await Promise.resolve();cancellationFinished=true;}
 },{highWaterMark:0});
 const request=new Request(ACCOUNT_PRODUCTION_ORIGIN,{method:'POST',headers:{'content-type':'multipart/form-data; boundary=fixture'},body:stream,duplex:'half'});
 assert.equal(request.headers.get('content-length'),null);
 assert.equal((await readAccountForm(request,10)).status,413);
 assert.equal(pulls,2);assert.equal(cancelled,true);assert.equal(cancellationFinished,true);
 assert.equal(stream.locked,false);
});
test('application POSTs check production boundary before auth, then read bounded JSON before write',()=>{
 for(const [file,handler,session] of [['lib/player-account-link-server.ts','handlePlayerLinkRequest','userClient(request)'],['lib/player-profile-request-server.ts','handleApplicantRequest','sessionFor(request)']]){
  const s=read(file).split('export async function '+handler)[1];
  const gate=s.indexOf('checkAccountPost(request');const auth=s.indexOf(session);const parsed=s.indexOf('await readAccountJson(request)');const writer=s.indexOf('const writer =');
  assert.ok(gate>=0 && gate<auth && auth<parsed && parsed<writer);
  assert.match(s,/client\.auth\.getUser\(\)/);
  assert.doesNotMatch(s,/request\.json\(/);
 }
});
test('three admin account routes gate before verified Discord, never password alone',()=>{
 for(const name of ['player-account-links','player-profile-requests','player-result-submissions']){
  const s=read('app/api/admin/'+name+'/route.ts').split('export async function POST')[1];
  assert.ok(s.indexOf('checkAccountPost(request')>=0 && s.indexOf('checkAccountPost(request')<s.indexOf('return withPlayerAccountAdminDiscordGuard(request'));
 }
 const result=read('app/api/admin/player-result-submissions/route.ts');assert.match(result,/withPlayerAccountAdminDiscordGuard\(request,async actor/);assert.match(result,/adminPasswordMatches\(decodeAdminImagePassword/);assert.match(result,/ACCOUNT_JSON_MAX_BYTES,true/);
});
test('result POST is independently disabled before owner lookup and bounded multipart parsing',()=>{
 const s=read('app/api/player-account/result-submissions/route.ts').split('export async function POST')[1];
 assert.match(s,/RESULT_V2_MAX_BODY:ACCOUNT_JSON_MAX_BYTES,true/);
 assert.ok(s.indexOf('checkAccountPost')<s.indexOf('await checkPlayerOwnershipForRequest') && s.indexOf('await checkPlayerOwnershipForRequest')<s.indexOf('await readAccountForm'));
 assert.match(s,/if\(access.decision!=='owner'\)return reply/);assert.ok(s.indexOf('if(!resultV2Enabled')<s.indexOf('checkAccountPost'));assert.ok(s.indexOf('const release=acquire')<s.indexOf('await readAccountForm'));
 assert.doesNotMatch(s,/request\.formData\(/);
});
