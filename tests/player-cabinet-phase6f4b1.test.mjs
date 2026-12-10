import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADMIN_IMAGE_API_IMPLEMENTED,adminImageWriteEnabled,imageWriterMode,decodeAdminImagePassword,classifyAdminImageTarget} from '../lib/player-image-admin-policy.mjs';
import {ADMIN_CUTOVER_IMPLEMENTED,imageWriteSwitches,parsePlayerImageForm} from '../lib/player-image-adapters.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const keys=['IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY','IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED','IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE'];
const values=[undefined,'false','true','','TRUE','1',' false '];
test('6F4B1 exhaustive writer interlock: no simultaneous legacy/shared, invalid flags fail closed',()=>{
  for(const schema of values)for(const writes of values)for(const maintenance of values)for(const fence of [false,true]){
    const env=Object.fromEntries(keys.map((k,i)=>[k,[schema,writes,maintenance][i]]));
    const off=v=>v===undefined||v==='false';
    const expected=!fence&&[schema,writes,maintenance].every(off)?'legacy':fence&&schema==='true'&&writes==='true'&&off(maintenance)?'shared':'blocked';
    assert.equal(imageWriterMode(env,fence),expected);
    assert.equal(imageWriteSwitches(env,fence),expected==='shared');
    assert.equal(adminImageWriteEnabled(env,fence,true),expected==='shared');
    assert.equal(adminImageWriteEnabled(env,fence,false),false);
  }
  assert.equal(ADMIN_CUTOVER_IMPLEMENTED,true);assert.equal(ADMIN_IMAGE_API_IMPLEMENTED,true);assert.equal(imageWriterMode({},ADMIN_CUTOVER_IMPLEMENTED),'blocked');assert.equal(adminImageWriteEnabled({IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true'},ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED),false);
});
test('6F4B1 new password header preserves Unicode and rejects ambiguous or oversized encodings',()=>{
  for(const value of ['abc','Пароль🔒','  secret  ','a,b','%20','a/b','x'.repeat(1024)])assert.equal(decodeAdminImagePassword(encodeURIComponent(value)),value);
  for(const raw of [null,undefined,4,'','a,b','%','%zz','%61','%ff','%ED%A0%80',' a','a ','x'.repeat(1025),'%00'.repeat(4097)])assert.equal(decodeAdminImagePassword(raw),null);
});
const catalog=[{id:'andrew-sm',nickname:'Andrew_SM'}];
const rows=(...rows)=>({rows,count:rows.length});
const legacy=rows({id:'andrew-sm'}),dynamic=rows({id:'new-player',nickname:'New Player'}),empty=rows();
test('6F4B1 targets require exact exclusive DB catalogue, not target Discord ownership',()=>{
  assert.equal(classifyAdminImageTarget('andrew-sm',catalog,false,legacy,empty),'legacy');
  assert.equal(classifyAdminImageTarget('new-player',catalog,true,empty,dynamic),'dynamic');
  assert.equal(classifyAdminImageTarget('new-player',catalog,false,empty,dynamic),'unknown');
  assert.equal(classifyAdminImageTarget('new-player',catalog,true,empty,empty),'unknown');
  assert.equal(classifyAdminImageTarget('andrew-sm',catalog,true,empty,empty),'unavailable');
  assert.equal(classifyAdminImageTarget('andrew-sm',catalog,true,legacy,rows({id:'andrew-sm',nickname:'Other'})),'unavailable');
  assert.equal(classifyAdminImageTarget('new-player',catalog,true,rows({id:'new-player'}),empty),'unavailable');
  assert.equal(classifyAdminImageTarget('new-player',catalog,true,empty,rows({id:'new-player',nickname:' ANDREW_SM '})),'unavailable');
});
test('6F4B1 target errors, truncated counts, mismatches and duplicate IDs fail closed',()=>{
  for(const bad of [null,{}, {rows:[],count:null},{rows:[],count:1},rows({id:'wrong'}),rows({id:'new-player'},{id:'new-player'}),rows(null)]){
    assert.equal(classifyAdminImageTarget('new-player',catalog,true,bad,dynamic),'unavailable');
    assert.equal(classifyAdminImageTarget('new-player',catalog,true,empty,bad),'unavailable');
  }
  for(const id of ['../foo','bad\n','a'.repeat(81),'UPPER'])assert.equal(classifyAdminImageTarget(id,catalog,true,empty,empty),'unavailable');
  assert.equal(classifyAdminImageTarget('andrew-sm',[...catalog,...catalog],true,legacy,empty),'unavailable');
});
test('6F4B1 exact multipart actions support all three slots without caller actor, target, password or path',async()=>{
  for(const slot of ['emblem','game_profile','main_squad']){
    const f=new FormData();f.set('slot',slot);f.set('action','delete');assert.deepEqual(await parsePlayerImageForm(f),{slot,action:'delete'});
    for(const key of ['playerId','password','actor','path','operationId','slot','action','file']){
      const bad=new FormData();for(const [k,v] of f)bad.append(k,v);bad.append(key,'forged');assert.equal(await parsePlayerImageForm(bad),null);
    }
  }
});
test('6F4B1 old GET is unchanged in shape; both legacy mutations stop before body or Storage',()=>{
  const s=read('app/api/admin/player-emblems/route.ts');
  const get=s.split('export async function GET')[1].split('export async function POST')[0];assert.doesNotMatch(get,/imageWriterMode/);assert.match(get,/x-admin-password/);
  for(const method of ['POST','DELETE']){
    const part=s.split('export async function '+method)[1].split('export async function ')[0];
    assert.match(part,/return withLegacyAdminAccess\(request, async \(\) => \{/);
    const gate=part.indexOf('imageWriterMode(process.env, ADMIN_CUTOVER_IMPLEMENTED)');const body=part.indexOf(method==='POST'?'request.formData()':'request.json()');
    assert.ok(gate>=0&&body>gate&&part.indexOf('supabaseAdmin',gate)>body);assert.match(part,/status: 503/);
  }
});
test('6F4B1 admin API source orders fences, HTTP, verified Discord, password, admission, target, bounded form and shared mutation',()=>{
  const s=read('app/api/admin/player-images/route.ts');
  const order=['if(!adminImageWriteEnabled','const gate=imageIntentBoundary','query.get(\'playerId\')','withPlayerAccountAdminDiscordGuard(request,','if(!adminPasswordMatches','const release=acquirePlayerImageRequest','await resolveAdminImageTarget','const parsed=await readImageIntentCommand','await dispatchVerifiedImageIntent'];
  assert.ok(order.every((key,i)=>s.includes(key)&&(!i||s.indexOf(key)>s.indexOf(order[i-1]))));
  assert.match(s,/\[\.\.\.query.keys\(\)\].length!==1/);assert.match(s,/dispatchVerifiedImageIntent\(playerId,\{kind:'admin',userId:actor.userId,discordId:actor.discordId\},parsed.value\)/);
  assert.match(s,/finally\{release\(\);\}/);assert.match(s,/return privateResponse\(response\)/);assert.match(s,/markPrivateSessionResponse\(response.headers\)/);
  assert.match(s,/imageIntentHttpStatus\(result\)/);assert.match(s,/status:'uncertain'/);assert.doesNotMatch(s,/request\.formData\(|request\.json\(|supabaseAdmin|\.rpc\(|\.upload\(|export async function (GET|DELETE|PUT)/);
});
test('6F4B1 target reads are server-only, bounded, exact-count and independent of target auth links',()=>{
  const s=read('lib/player-image-admin-target-server.ts');assert.match(s,/import 'server-only'/);assert.equal((s.match(/\.eq\('id',playerId\)\.limit\(2\)/g)||[]).length,2);assert.equal((s.match(/count:'exact'/g)||[]).length,2);assert.match(s,/legacy.error\|\|dynamic.error/);assert.match(s,/dynamicProfilesEnabled\(\)/);assert.doesNotMatch(s,/player_discord_links|\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
});

// Execute the actual transpiled route with local boundary fakes. No Next server,
// Supabase, network or real secret. Actual request policy, parser and admission.
import ts from 'typescript';
import {runInNewContext} from 'node:vm';
import * as requestPolicy from '../lib/player-account-request-policy.ts';
import * as commandPolicy from '../lib/player-image-intent-command.mjs';
import * as sessionPolicy from '../lib/player-session-policy.ts';
import {compareAdminPassword} from '../lib/admin-password-policy.ts';
import * as imageAdapters from '../lib/player-image-adapters.mjs';
import * as adminPolicy from '../lib/player-image-admin-policy.mjs';
import {createImageAdmission} from '../lib/player-image-admission.mjs';
const actor={userId:'12345678-1234-1234-1234-123456789abc',discordId:'123456789012345678'};
const testEnv={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'};
const compiled=ts.transpileModule(read('app/api/admin/player-images/route.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function routeHarness({fences=false,env=testEnv,allowed=true,target='legacy',busy=false,result={status:'committed'},throws=false}={}){
  const calls=[];const acquire=createImageAdmission();const inputs=[];
  const httpModule={exports:{}};const httpSource=ts.transpileModule(read('lib/player-image-intent-http.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(httpSource,{module:httpModule,exports:httpModule.exports,require:name=>({'./player-account-request-policy':requestPolicy,'./player-image-adapters.mjs':imageAdapters,'./player-image-intent-command.mjs':commandPolicy}[name])});
  const modules={
    'player-image-intent-http':{...httpModule.exports,readImageIntentCommand:(...args)=>{calls.push('body');return httpModule.exports.readImageIntentCommand(...args);}},
    'next/server' :{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},
    'player-account-request-policy':{...requestPolicy,readAccountForm:(...args)=>{calls.push('body');return requestPolicy.readAccountForm(...args);}},
    'player-account-admin-access-server':{withPlayerAccountAdminDiscordGuard:async(req,cb)=>{calls.push('discord');return allowed?cb(actor):Response.json({error:'Denied'},{status:403});}},
    'admin-password-server':{adminPasswordMatches:(value,max)=>{calls.push('password');return compareAdminPassword(value,'Пароль🔒',max);}},
    'player-image-adapters.mjs':{...imageAdapters,ADMIN_CUTOVER_IMPLEMENTED:fences},
    'player-image-admin-policy.mjs':{...adminPolicy,ADMIN_IMAGE_API_IMPLEMENTED:fences},
    'player-image-admission.mjs':{acquirePlayerImageRequest:id=>{calls.push('admission');return busy?null:acquire(id);}},
    'player-session-policy':sessionPolicy,
    'player-image-admin-target-server':{resolveAdminImageTarget:async()=>{calls.push('target');return target;}},
    'player-image-server':{dispatchVerifiedImageIntent:async(playerId,actor,command)=>{calls.push('mutate');inputs.push({playerId,actor,command});if(throws)throw Error('mock');return result;}},
  };
  const cjs={exports:{}};runInNewContext(compiled,{module:cjs,exports:cjs.exports,process:{env},require:name=>{const key=name==='next/server'?name:name.split('/').at(-1);if(!Object.hasOwn(modules,key))throw Error('Unexpected import: '+name);return modules[key];}});
  return {post:cjs.exports.POST,calls,inputs,acquire};
}
function adminRequest({query='playerId=andrew-sm',headers={},form,stream}={}){
  const f=form??new FormData();if(!form){f.set('slot','main_squad');f.set('action','delete');f.set('intentId','00000000-0000-4000-8000-000000000001');}
  const url='https://ironleague.com.ua/api/admin/player-images?'+query;
  const req=new Request(url,{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua','x-admin-password-encoded':encodeURIComponent('Пароль🔒'),...headers},...(stream?{body:stream,duplex:'half'}:{body:f})});
  Object.defineProperty(req,'nextUrl',{value:new URL(url)});return req;
}
test('6F4B1 actual route with fakes: disabled, invalid origin/query, denied Discord and wrong password stop before body/target',async()=>{
  for(const [options,request,status,calls] of [
    [{},{},404,[]],
    [{fences:true,env:{...testEnv,IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'}},{},404,[]],
    [{fences:true},{headers:{origin:'https://evil.example'}},403,[]],
    [{fences:true},{query:'playerId=andrew-sm&playerId=other'},400,[]],
    [{fences:true},{query:'playerId=andrew-sm&actor=admin'},400,[]],
    [{fences:true,allowed:false},{},403,['discord']],
    [{fences:true},{headers:{'x-admin-password-encoded':'wrong'}},401,['discord','password']],
    [{fences:true,busy:true},{},429,['discord','password','admission']],
    [{fences:true,target:'unknown'},{},404,['discord','password','admission','target']],
    [{fences:true,target:'unavailable'},{},503,['discord','password','admission','target']],
  ]){
    const h=routeHarness(options);const req=adminRequest(request);const reply=await h.post(req);
    assert.equal(reply.status,status);assert.deepEqual(h.calls,calls);assert.equal(req.bodyUsed,false);assert.equal(reply.headers.get('cache-control'),'private, no-store');assert.equal(reply.headers.get('x-content-type-options'),'nosniff');
  }
});
test('6F4B1 actual route with fakes: committed only, explicit abort/uncertain, admission releases after all outcomes',async()=>{
  for(const [result,throws,status,state] of [[{status:'committed'},false,200,'committed'],[{status:'aborted'},false,200,'aborted'],[{status:'uncertain',operationId:'op'},false,503,'uncertain'],[{status:'invalid'},false,400,'invalid'],[{},true,503,'uncertain']]){
    const h=routeHarness({fences:true,result,throws});const req=adminRequest();const reply=await h.post(req);const body=await reply.json();
    assert.equal(reply.status,status);assert.equal(body.status,state);assert.equal(body.success,undefined);
    assert.deepEqual(h.calls,['discord','password','admission','target','body','mutate']);assert.equal(h.inputs.length,1);
    assert.equal(h.inputs[0].playerId,'andrew-sm');assert.equal(h.inputs[0].actor.kind,'admin');assert.equal(h.inputs[0].actor.userId,actor.userId);assert.equal(h.inputs[0].actor.discordId,actor.discordId);assert.equal(h.inputs[0].command.mode,'consume');assert.equal(h.inputs[0].command.intentId,'00000000-0000-4000-8000-000000000001');
    const release=h.acquire(actor.userId);assert.equal(typeof release,'function');release();
  }
});
test('6F4B1 actual route with fakes: invalid form and actual oversized streamed body cannot reach shared mutation',async()=>{
  const f=new FormData();f.set('slot','emblem');f.set('action','delete');f.set('actor','admin');
  const h=routeHarness({fences:true});assert.equal((await h.post(adminRequest({form:f}))).status,400);assert.ok(!h.calls.includes('mutate'));
  // Use an incoming HTTP-style byte stream, not Node's synthetic FormData
  // producer: cancelling that producer can race with its internal enqueue.
  const encoder=new TextEncoder();let pulls=0;let cancelled=false;let cancellationFinished=false;
  const prefix=encoder.encode('--fixture\r\nContent-Disposition: form-data; name="slot"\r\n\r\nemblem\r\n--fixture\r\nContent-Disposition: form-data; name="action"\r\n\r\nreplace\r\n--fixture\r\nContent-Disposition: form-data; name="file"; filename="large.png"\r\nContent-Type: image/png\r\n\r\n');
  const stream=new ReadableStream({
    pull(controller){
      pulls++;
      if(pulls===1)controller.enqueue(prefix);
      else if(pulls===2)controller.enqueue(new Uint8Array(imageAdapters.IMAGE_MULTIPART_MAX_BYTES));
      else if(pulls===3)controller.enqueue(encoder.encode('\r\n--fixture--\r\n'));
      else controller.close();
    },
    async cancel(){cancelled=true;await Promise.resolve();cancellationFinished=true;}
  },{highWaterMark:0});
  const request=adminRequest({stream,headers:{'content-type':'multipart/form-data; boundary=fixture'}});
  assert.equal(request.headers.get('content-length'),null);
  const h2=routeHarness({fences:true});assert.equal((await h2.post(request)).status,413);
  assert.deepEqual(h2.calls,['discord','password','admission','target','body']);
  assert.equal(pulls,2);assert.equal(cancelled,true);assert.equal(cancellationFinished,true);assert.equal(stream.locked,false);
  const release=h2.acquire(actor.userId);assert.equal(typeof release,'function');release();
});
