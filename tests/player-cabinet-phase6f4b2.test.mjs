import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {runInNewContext} from 'node:vm';
import * as readPolicy from '../lib/player-image-admin-read.mjs';
import * as adminPolicy from '../lib/player-image-admin-policy.mjs';
import * as adapters from '../lib/player-image-adapters.mjs';
import * as requestPolicy from '../lib/player-account-request-policy.ts';
import * as sessionPolicy from '../lib/player-session-policy.ts';
import {compareAdminPassword} from '../lib/admin-password-policy.ts';
import {createImageAdmission} from '../lib/player-image-admission.mjs';
import * as cabinetPolicy from '../lib/player-cabinet-images.mjs';
const {projectCabinetImages}=cabinetPolicy;
const {parseAdminImageReadQuery,emptyAdminImageReadBody,encodeAdminImagePassword,loadAdminImageCatalog,parseAdminImageCatalog,parseAdminImageInventory}=readPolicy;
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='andrew-sm',uuid='00000000-0000-4000-8000-000000000001';
const legacy=[{id,nickname:'Andrew_SM',account:'not projected'},{id:'other',nickname:'Other'}];
const legacyRows=legacy.map(p=>({id:p.id}));
const dynamicRows=[{id:'new-player',nickname:'New Player',private:'not projected'}];
const rows=(...rows)=>({rows,count:rows.length});
const readers=(a=legacyRows,b=dynamicRows)=>({legacy:async(s,e)=>({rows:a.slice(s,e+1),count:a.length}),dynamic:async(s,e)=>({rows:b.slice(s,e+1),count:b.length})});
const empty=rows();
const ready=projectCabinetImages(id,rows({player_id:id,image_path:id+'/old.webp'}),rows({player_id:id,slot:'game_profile',image_path:`${id}/game_profile/${uuid}.webp`}),empty,true);
const envelope={kind:'ready',playerId:id,images:ready};
const expectedPlayers=[{id,nickname:'Andrew_SM',source:'legacy'},{id:'new-player',nickname:'New Player',source:'dynamic'},{id:'other',nickname:'Other',source:'legacy'}];
test('6F4B2 read query is exact and password header round-trips with existing decoder',()=>{
  assert.deepEqual(parseAdminImageReadQuery(new URLSearchParams('view=catalog')),{view:'catalog'});
  assert.deepEqual(parseAdminImageReadQuery(new URLSearchParams('playerId=andrew-sm')),{view:'inventory',playerId:id});
  for(const q of ['','view=other','view=catalog&playerId=andrew-sm','view=catalog&view=catalog','playerId=andrew-sm&playerId=other','playerId=..%2Ffoo','playerId=bad%0A','actor=admin','password=x'])assert.equal(parseAdminImageReadQuery(new URLSearchParams(q)),null,q);
  for(const b of [null,[],1,'{}',{actor:'admin'},{playerId:id},{password:'x'}])assert.equal(emptyAdminImageReadBody(b),false);
  assert.equal(emptyAdminImageReadBody({}),true);
  for(const p of ['a','Пароль🔒','  x  ','a,b','x'.repeat(1024)])assert.equal(adminPolicy.decodeAdminImagePassword(encodeAdminImagePassword(p)),p);
  for(const p of ['',null,'x'.repeat(1025),'\ud800'])assert.equal(encodeAdminImagePassword(p),null);
});
test('6F4B2 exact exclusive catalogue projects only public ID, nickname and source; dynamic flag independent',async()=>{
  const active=await loadAdminImageCatalog(legacy,true,readers());assert.deepEqual(active,{kind:'ready',players:expectedPlayers});
  const inactive=await loadAdminImageCatalog(legacy,false,readers());assert.deepEqual(inactive,{kind:'ready',players:expectedPlayers.filter(p=>p.source==='legacy')});
  assert.deepEqual(parseAdminImageCatalog(active),expectedPlayers);
  assert.doesNotMatch(JSON.stringify(active),/not projected|account|private/);
});
test('6F4B2 catalogue errors, collisions, unknown legacy IDs and malformed counts never become an empty or partial list',async()=>{
  const cases=[readers([],dynamicRows),readers([legacyRows[0]],dynamicRows),readers([...legacyRows,{id:'unknown'}],dynamicRows),readers(legacyRows,[{id,nickname:'Collision'}]),readers(legacyRows,[{id:'new-player',nickname:' Andrew_SM '}]),readers(legacyRows,[{id:'new-player',nickname:' '}]),readers(legacyRows,[...dynamicRows,...dynamicRows]),readers(legacyRows,[...dynamicRows,{id:'new-player-2',nickname:'New Player'}]),{...readers(),dynamic:async()=>{throw Error('offline');}},{...readers(),dynamic:async()=>({rows:[],count:null})},{...readers(),dynamic:async()=>({rows:[],count:1})},{...readers(),dynamic:async()=>({rows:[],count:2501})}];
  for(const r of cases)for(const enabled of [true,false])assert.deepEqual(await loadAdminImageCatalog(legacy,enabled,r),{kind:'unavailable'});
});
test('6F4B2 bounded catalogue paging accepts exact cap, rejects drift and repeated rows across pages',async()=>{
  const data=Array.from({length:2500},(_,i)=>({id:`player-${String(i).padStart(4,'0')}`,nickname:`Player ${i}`}));
  const calls=[];const r={...readers(),dynamic:async(s,e)=>{calls.push([s,e]);return {rows:data.slice(s,e+1),count:data.length};}};
  const all=await loadAdminImageCatalog(legacy,true,r);assert.equal(all.kind,'ready');assert.equal(all.players.length,2502);assert.equal(calls.length,10);assert.deepEqual(calls.at(-1),[2250,2499]);
  for(const dynamic of [async(s,e)=>({rows:data.slice(s,e+1),count:s?2499:2500}),async(s,e)=>({rows:data.slice(0,e-s+1),count:2500}),async(s,e)=>({rows:data.slice(s,e),count:2500})])assert.equal((await loadAdminImageCatalog(legacy,true,{...r,dynamic})).kind,'unavailable');
});
test('6F4B2 browser rejects malformed catalogues, foreign inventory, private fields and invalid URLs',()=>{
  for(const bad of [null,{kind:'ready',players:[]},{kind:'ready',players:[expectedPlayers[1]]},{kind:'ready',players:[...expectedPlayers,expectedPlayers[0]]},{kind:'ready',players:[{...expectedPlayers[0],account:'secret'}]}, {kind:'ready',players:[{...expectedPlayers[0],source:'unknown'}]}])assert.equal(parseAdminImageCatalog(bad),null);
  assert.deepEqual(parseAdminImageInventory(id,envelope),ready);
  for(const bad of [null,{...envelope,playerId:'other'},{...envelope,images:{kind:'unavailable'}},{...envelope,images:{...ready,slots:ready.slots.slice(1)}},{...envelope,images:{...ready,slots:[ready.slots[1],ready.slots[0],ready.slots[2]]}},{...envelope,images:{...ready,slots:ready.slots.map(s=>({...s,actor:'secret'}))}}, ...['https://evil.example/a','https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/other/a.webp','https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/andrew-sm/../a.webp'].map(url=>({...envelope,images:{...ready,slots:[{...ready.slots[0],url},...ready.slots.slice(1)]}}))])assert.equal(parseAdminImageInventory(id,bad),null);
  const pending=projectCabinetImages(id,empty,empty,rows({id:uuid,player_id:id,slot:'main_squad',state:'pending',old_path:null}),true);
  assert.equal(parseAdminImageInventory(id,{...envelope,images:pending}).slots[2].pending,true);
});
const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'};
const actor={userId:'12345678-1234-1234-1234-123456789abc',discordId:'123456789012345678'};
function moduleHarness(path,modules,globals={}){
  const compiled=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(compiled.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const cjs={exports:{}};runInNewContext(compiled.outputText,{module:cjs,exports:cjs.exports,require:name=>{const key=Object.hasOwn(modules,name)?name:name.split('/').at(-1);if(!Object.hasOwn(modules,key))throw Error('Unexpected import: '+name);return modules[key];},...globals});return cjs.exports;
}
function readHarness({fences=false,environment=env,allowed=true,busy=false,target='legacy',catalog={kind:'ready',players:expectedPlayers},inventory=ready,throws=false}={}){
  const calls=[];const acquire=createImageAdmission();
  const modules={
    'next/server':{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},
    'player-account-request-policy':{...requestPolicy,readAccountJson:(...a)=>{calls.push('body');return requestPolicy.readAccountJson(...a);}},
    'player-account-admin-access-server':{withPlayerAccountAdminDiscordGuard:async(req,cb)=>{calls.push('discord');return allowed?cb(actor):Response.json({error:'Denied'},{status:403});}},
    'admin-password-server':{adminPasswordMatches:(value,max)=>{calls.push('password');return compareAdminPassword(value,'Пароль🔒',max);}},
    'player-image-adapters.mjs':{...adapters,ADMIN_CUTOVER_IMPLEMENTED:fences},
    'player-image-admin-policy.mjs':{...adminPolicy,ADMIN_IMAGE_API_IMPLEMENTED:fences},
    'player-image-admin-read.mjs':readPolicy,
    'player-image-admission.mjs':{acquirePlayerImageRequest:id=>{calls.push('admission');return busy?null:acquire(id);}},
    'player-session-policy':sessionPolicy,
    'player-image-admin-catalog-server':{loadVerifiedAdminImageCatalog:async()=>{calls.push('catalog');if(throws)throw Error('mock');return catalog;}},
    'player-image-admin-target-server':{resolveAdminImageTarget:async p=>{calls.push('target:'+p);return target;}},
    'player-image-inventory-server':{loadAuthorizedImageInventory:async(p,canWrite)=>{calls.push('inventory:'+p);assert.equal(canWrite,true);if(throws)throw Error('mock');return inventory;}},
  };
  const route=moduleHarness('app/api/admin/player-images-read/route.ts',modules,{process:{env:environment}});
  return {post:route.POST,calls,acquire};
}
function readRequest({query='view=catalog',headers={},body='{}',stream}={}){
  const url='https://ironleague.com.ua/api/admin/player-images-read?'+query;
  const req=new Request(url,{method:'POST',headers:{host:'ironleague.com.ua',origin:'https://ironleague.com.ua','content-type':'application/json','x-admin-password-encoded':encodeURIComponent('Пароль🔒'),...headers},...(stream?{body:stream,duplex:'half'}:{body})});
  Object.defineProperty(req,'nextUrl',{value:new URL(url)});return req;
}
test('6F4B2 actual read route with fakes: source fences, canonical boundary, Discord and password precede any body or data reads',async()=>{
  for(const [options,request,status,calls] of [
    [{},{},404,[]],
    [{fences:true,environment:{...env,IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'}},{},404,[]],
    [{fences:true,environment:{...env,VERCEL_ENV:'preview'}},{},404,[]],
    [{fences:true},{headers:{origin:'https://evil.example'}},403,[]],
    [{fences:true},{headers:{'content-type':'text/plain'}},415,[]],
    [{fences:true},{query:'view=catalog&actor=admin'},400,[]],
    [{fences:true,allowed:false},{},403,['discord']],
    [{fences:true},{headers:{'x-admin-password-encoded':'wrong'}},401,['discord','password']],
    [{fences:true,busy:true},{},429,['discord','password','admission']],
  ]){
    const h=readHarness(options),req=readRequest(request),response=await h.post(req);
    assert.equal(response.status,status);assert.deepEqual(h.calls,calls);assert.equal(req.bodyUsed,false);
    assert.equal(response.headers.get('cache-control'),'private, no-store');assert.match(response.headers.get('vary'),/Cookie/i);assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  }
});
test('6F4B2 actual read route with fakes: bounded JSON, exact catalog and inventory dispatch, release on errors',async()=>{
  for(const [options,request,status,calls] of [
    [{},{body:'{"actor":"admin"}'},400,['body']],
    [{},{body:'{"bad":'},400,['body']],
    [{},{},200,['body','catalog']],
    [{catalog:{kind:'unavailable'}},{},503,['body','catalog']],
    [{throws:true},{},503,['body','catalog']],
    [{},{query:'playerId=andrew-sm'},200,['body','target:'+id,'inventory:'+id]],
    [{target:'dynamic'},{query:'playerId=new-player'},200,['body','target:new-player','inventory:new-player']],
    [{target:'unknown'},{query:'playerId=andrew-sm'},404,['body','target:'+id]],
    [{target:'unavailable'},{query:'playerId=andrew-sm'},503,['body','target:'+id]],
    [{inventory:{kind:'unavailable'}},{query:'playerId=andrew-sm'},503,['body','target:'+id,'inventory:'+id]],
    [{throws:true},{query:'playerId=andrew-sm'},503,['body','target:'+id,'inventory:'+id]],
  ]){
    const h=readHarness({fences:true,...options}),response=await h.post(readRequest(request));assert.equal(response.status,status);
    assert.deepEqual(h.calls,['discord','password','admission',...calls]);
    const result=await response.json();if(status===200)assert.equal(result.kind,'ready');
    const release=h.acquire(actor.userId);assert.equal(typeof release,'function');release();
  }
  let pulls=0,cancelled=false;
  const stream=new ReadableStream({pull(controller){pulls++;controller.enqueue(new Uint8Array(requestPolicy.ACCOUNT_JSON_MAX_BYTES+1));},async cancel(){await Promise.resolve();cancelled=true;}},{highWaterMark:0});
  const h=readHarness({fences:true});assert.equal((await h.post(readRequest({stream}))).status,413);assert.deepEqual(h.calls,['discord','password','admission','body']);assert.equal(pulls,1);assert.equal(cancelled,true);assert.equal(stream.locked,false);
  const release=h.acquire(actor.userId);assert.equal(typeof release,'function');release();
  assert.deepEqual(await (await readHarness({fences:true}).post(readRequest())).json(),{kind:'ready',players:expectedPlayers});
  assert.deepEqual(await (await readHarness({fences:true}).post(readRequest({query:'playerId=andrew-sm'}))).json(),envelope);
});
test('6F4B2 page mounts the untouched legacy UI only in legacy mode; future UI requires independent admin guard',async()=>{
  for(const [environment,fences,expected,guards] of [[{},false,'legacy',[undefined]],[{...env},false,'blocked',[undefined]],[env,true,'shared',[undefined,true]],[{...env,IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'},true,'blocked',[undefined]],[{...env,VERCEL_ENV:'preview'},true,'blocked',[undefined]]]){
    const calls=[];const page=moduleHarness('app/admin/player-emblems/page.tsx',{
      'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},
      'admin-access-page-server':{requireAdminPage:async v=>{calls.push(v);}},
      'player-account-request-policy':requestPolicy,'player-image-adapters.mjs':{...adapters,ADMIN_CUTOVER_IMPLEMENTED:fences},'player-image-admin-policy.mjs':{...adminPolicy,ADMIN_IMAGE_API_IMPLEMENTED:fences},
      AdminClient:{__esModule:true,default:'legacy'},AdminImagesClient:{__esModule:true,default:'shared'},
    },{process:{env:environment}});
    const result=await page.default();assert.equal(result.type,expected==='blocked'?'section':expected);assert.deepEqual(calls,guards);
  }
  assert.equal(adapters.ADMIN_CUTOVER_IMPLEMENTED,false);assert.equal(adminPolicy.ADMIN_IMAGE_API_IMPLEMENTED,false);
});
test('6F4B2 server-only catalogue and shared inventory use bounded projections and no writes; owner gates retained',()=>{
  const cat=read('lib/player-image-admin-catalog-server.ts'),inv=read('lib/player-image-inventory-server.ts'),owner=read('lib/player-cabinet-images-server.ts'),route=read('app/api/admin/player-images-read/route.ts');
  for(const s of [cat,inv,owner])assert.match(s,/import 'server-only'/);
  assert.equal((cat.match(/count:'exact'/g)||[]).length,2);assert.equal((cat.match(/\.order\('id',\{ascending:true\}\)\.range\(start,end\)/g)||[]).length,2);
  assert.equal((inv.match(/count:'exact'/g)||[]).length,3);assert.match(inv,/loadCabinetImages\(playerId,true,canWrite/);
  assert.ok(owner.indexOf('!ADMIN_CUTOVER_IMPLEMENTED')<owner.indexOf("await import('./player-image-inventory-server')"));
  for(const s of [cat,inv,owner,route])assert.doesNotMatch(s,/\.insert\(|\.upsert\(|\.update\(|\.delete\(|\.rpc\(|\.upload\(|player_discord_links/);
  assert.ok(route.indexOf('await resolveAdminImageTarget')<route.indexOf('await loadAuthorizedImageInventory'));assert.match(route,/finally\{release\(\);\}/);
});
test('6F4B2 client confirmation, target-bound inventory, no optimistic pointer, unknown outcome lock and no persistence',()=>{
  const c=read('app/admin/player-emblems/AdminImagesClient.tsx');
  assert.match(c,/^'use client'/);assert.match(c,/encodeAdminImagePassword\(password\)/);assert.match(c,/parseAdminImageInventory\(id,await readData/);
  assert.match(c,/choice.playerId!==playerId/);assert.match(c,/mutationBlocked.current=true/);assert.match(c,/mutationBlocked.current\|\|disabled/);assert.doesNotMatch(c,/mutationBlocked.current=false|setUncertain\(false\)/);
  assert.match(c,/setInventory\(null\);setChoice\(null\)/);assert.match(c,/if\(result.kind==='uncertain'\)\{markUncertain\(result.operationId\);return;\}/);assert.match(c,/await refreshInventory\(id,encoded\)/);
  assert.equal((c.match(/await fetch\(/g)||[]).length,2);assert.match(c,/Підтвердити збереження/);assert.match(c,/Підтвердити видалення/);assert.match(c,/URL.createObjectURL/);assert.match(c,/URL.revokeObjectURL/);
  assert.doesNotMatch(c,/supabaseAdmin|node:crypto|localStorage|sessionStorage|setInterval|setTimeout|window.location.reload|document.cookie/);
});

// Execute the component's actual event handlers using local hooks/JSX fakes.
// This is not a browser or React rendering/integration test.
function clientHarness(){
  const states=[],refs=[],calls=[],replies=[];let si=0,ri=0;
  const hooks={useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},useEffect(){}};
  const jsx=(type,props)=>({type,props});
  const client=moduleHarness('app/admin/player-emblems/AdminImagesClient.tsx',{'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'player-cabinet-images.mjs':cabinetPolicy,'player-image-admin-read.mjs':readPolicy},{URL,fetch:async(url,options)=>{calls.push({url,options});assert.ok(replies.length,'Unexpected fetch');const item=replies.shift();if(item instanceof Error)throw item;return Response.json(item.body,{status:item.status});}}).default;
  function render(){si=0;ri=0;return client();}
  function nodes(v){if(Array.isArray(v))return v.flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
  function find(type,pred){return nodes(render()).find(n=>n.type===type&&pred(n.props));}
  function button(text){const b=find('button',p=>p.children===text);assert.ok(b,text);return b.props;}
  function queue(body,status=200){replies.push({body,status});}
  async function setup(){find('input',p=>p.type==='password').props.onChange({target:{value:'Пароль🔒'}});queue({kind:'ready',players:expectedPlayers});await button('Завантажити каталог').onClick();find('select',()=>true).props.onChange({target:{value:id}});queue(envelope);await button('Отримати стан зображень').onClick();}
  return {render,find,button,queue,setup,calls,replies};
}
test('6F4B2 actual client handlers with fakes: explicit confirmation, one mutation, authoritative read failure removes write controls',async()=>{
  const h=clientHarness();await h.setup();assert.equal(h.calls.length,2);
  h.button('Видалити').onClick();assert.equal(h.calls.length,2);assert.ok(h.button('Підтвердити видалення'));
  h.queue({success:true,status:'committed'});h.queue({error:'unavailable'},503);await h.button('Підтвердити видалення').onClick();
  assert.equal(h.calls.length,4);assert.equal(h.calls[2].url,'/api/admin/player-images?playerId=andrew-sm');assert.equal(h.calls[2].options.headers['x-admin-password-encoded'],encodeURIComponent('Пароль🔒'));assert.deepEqual([...h.calls[2].options.body.entries()],[['slot','emblem'],['action','delete']]);
  assert.match(h.calls[3].url,/player-images-read/);assert.equal(h.find('input',p=>p.type==='file'),undefined);
  const updated=projectCabinetImages(id,empty,empty,empty,true);h.queue({...envelope,images:updated});await h.button('Отримати стан зображень').onClick();assert.equal(h.find('input',p=>p.type==='file').props.disabled,false);assert.equal(h.find('button',p=>p.children==='Видалити'),undefined);
});
test('6F4B2 actual client handlers with fakes: unknown result locks writes across manual read and changed target',async()=>{
  const h=clientHarness();await h.setup();h.button('Видалити').onClick();h.queue({status:'uncertain',operationId:uuid},503);await h.button('Підтвердити видалення').onClick();
  assert.equal(h.calls.length,3);assert.ok(h.find('p',p=>p.role==='alert'));h.queue(envelope);await h.button('Отримати стан зображень').onClick();assert.equal(h.find('input',p=>p.type==='file').props.disabled,true);
  h.find('select',()=>true).props.onChange({target:{value:'other'}});h.queue({kind:'ready',playerId:'other',images:projectCabinetImages('other',empty,empty,empty,true)});await h.button('Отримати стан зображень').onClick();
  assert.equal(h.find('input',p=>p.type==='file').props.disabled,true);assert.ok(h.find('p',p=>p.role==='alert'));assert.equal(h.calls.filter(c=>c.url.startsWith('/api/admin/player-images?')).length,1);assert.equal(h.replies.length,0);
});
