import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CABINET_IMAGE_MAX_BYTES,CABINET_IMAGE_SLOTS,projectCabinetImages,loadCabinetImages,validCabinetImageFile,cabinetImageForm,cabinetImageReply} from '../lib/player-cabinet-images.mjs';
import {ADMIN_CUTOVER_IMPLEMENTED,imageWriteSwitches,parsePlayerImageForm} from '../lib/player-image-adapters.mjs';
import {MAX_IMAGE_BYTES} from '../lib/player-image-operation.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='andrew-sm',uuid='00000000-0000-4000-8000-000000000001',old=`${id}/old.webp`,shot=`${id}/game_profile/${uuid}.webp`;
const rows=(...rows)=>({rows,count:rows.length});
const empty=rows();
const emblem={player_id:id,image_path:old},image={player_id:id,slot:'game_profile',image_path:shot},pending={id:uuid,player_id:id,slot:'game_profile',state:'pending',old_path:shot};
const png=new File([Uint8Array.of(137,80,78,71,13,10,26,10,1)],'user-picked.png',{type:'image/png'});
const project=(a=empty,b=empty,c=empty,w=true)=>projectCabinetImages(id,a,b,c,w);
test('6F3 ready empty inventory has exactly three optional slots, distinct from disabled or unavailable',()=>{
  assert.deepEqual(project(),{kind:'ready',canWrite:true,slots:CABINET_IMAGE_SLOTS.map(slot=>({slot,pending:false,url:null}))});
  assert.deepEqual(project({...empty,count:null}),{kind:'unavailable'});assert.equal(project(empty,empty,empty,false).canWrite,false);
});
test('6F3 existing emblem path and both screenshot slots use canonical public URLs only',()=>{
  const r=project(rows(emblem),rows(image,{player_id:id,slot:'main_squad',image_path:`${id}/main_squad/${uuid}.webp`}));
  assert.equal(r.kind,'ready');assert.deepEqual(r.slots.map(s=>s.url),[`https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-emblems/${old}`,`https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-profile-images/${shot}`,`https://mrihbcbmpzenhepaglcm.supabase.co/storage/v1/object/public/player-profile-images/${id}/main_squad/${uuid}.webp`]);
});
test('6F3 foreign, duplicate, incomplete and oversized inventories fail closed',()=>{
  for(const [a,b,c] of [[rows({...emblem,player_id:'foreign'}),empty,empty],[rows(emblem,emblem),empty,empty],[empty,rows(image,image),empty],[empty,rows({...image,slot:'emblem'}),empty],[empty,{rows:[image],count:2},empty],[empty,rows(image),{rows:[pending],count:4}],[empty,rows(null),empty]])assert.deepEqual(project(a,b,c),{kind:'unavailable'});
});
test('6F3 invalid storage paths, wrong slot and traversal cannot become browser URLs',()=>{
  for(const path of ['https://attacker.example/a',`${id}/../a.webp`,`${id}/a%2f.webp`,`${id}/a.webp?x=1`,`${id}/a.webp\n`,'foreign/a.webp',`${id}//a.webp`])assert.equal(project(rows({...emblem,image_path:path})).kind,'unavailable');
  for(const path of [`${id}/main_squad/${uuid}.webp`,`${id}/game_profile/a.webp`,`${id}/game_profile/${uuid}.jpg`])assert.equal(project(empty,rows({...image,image_path:path})).kind,'unavailable');
});
test('6F3 pending slot retains current pointer and cannot leak stored actor or pending path',()=>{
  const r=project(rows(emblem),rows(image),rows({...pending,actor_user_id:'secret',new_path:'private'}));assert.equal(r.kind,'ready');assert.equal(r.slots[1].pending,true);assert.ok(r.slots[1].url.endsWith(shot));assert.equal(r.slots[0].pending,false);assert.doesNotMatch(JSON.stringify(r),/secret|private|operationId/);
  assert.deepEqual(project(empty,empty,rows({...pending,old_path:null})).slots[1],{slot:'game_profile',pending:true,url:null});
});
test('6F3 pending snapshot mismatch, repeated slot or invalid operation fails closed',()=>{
  for(const p of [rows({...pending,old_path:null}),rows({...pending,id:'bad'}),rows({...pending,state:'committed'}),rows({...pending,player_id:'foreign'}),rows(pending,{...pending,id:'00000000-0000-4000-8000-000000000002'}),rows(pending,{...pending,slot:'emblem',old_path:old})])assert.equal(project(rows(emblem),rows(image),p).kind,'unavailable');
});
test('6F3 disabled gate performs no reads, ready readers only get verified player id, errors stay unavailable',async()=>{
  const calls=[];const readers=Object.fromEntries(['emblems','images','pending'].map(k=>[k,async p=>{calls.push([k,p]);return empty;}]));
  assert.deepEqual(await loadCabinetImages(id,false,false,readers),{kind:'not-ready'});assert.deepEqual(calls,[]);assert.equal((await loadCabinetImages('../a',true,true,readers)).kind,'unavailable');assert.deepEqual(calls,[]);
  assert.equal((await loadCabinetImages(id,true,true,readers)).kind,'ready');assert.deepEqual(calls,[['emblems',id],['images',id],['pending',id]]);
  assert.equal((await loadCabinetImages(id,true,true,{...readers,images:async()=>{throw Error('no schema');}})).kind,'unavailable');
});
test('6F3 browser file size and MIME limits match server, not a substitute for signature verification',()=>{
  assert.equal(CABINET_IMAGE_MAX_BYTES,MAX_IMAGE_BYTES);assert.ok(validCabinetImageFile(png));
  for(const f of [null,{},new File([],'a.png',{type:'image/png'}),new File(['x'],'a.svg',{type:'image/svg+xml'}),new File([new Uint8Array(MAX_IMAGE_BYTES+1)],'a.png',{type:'image/png'})])assert.equal(validCabinetImageFile(f),false);
});
test('6F3 browser multipart matches real server parser, no caller identity, path or oversized name',async()=>{
  const f=cabinetImageForm('main_squad','replace',png);assert.deepEqual([...f.keys()],['slot','action','file']);assert.equal(f.get('file').name,'image.png');assert.deepEqual(await parsePlayerImageForm(f),{slot:'main_squad',action:'replace',bytes:new Uint8Array(await png.arrayBuffer()),mime:'image/png'});
  const d=cabinetImageForm('emblem','delete');assert.deepEqual(await parsePlayerImageForm(d),{slot:'emblem',action:'delete'});assert.equal(cabinetImageForm('emblem','delete',png),null);assert.equal(cabinetImageForm('foreign','replace',png),null);assert.equal(cabinetImageForm('emblem','replace'),null);
});
test('6F3 only explicit committed response succeeds, aborted and known rejection distinct, all unexpected outcomes uncertain',()=>{
  assert.deepEqual(cabinetImageReply(200,{success:true,status:'committed'}),{kind:'committed'});assert.deepEqual(cabinetImageReply(409,{status:'aborted'}),{kind:'aborted'});assert.deepEqual(cabinetImageReply(429,{error:'busy'}),{kind:'rejected',status:429});
  for(const [s,b] of [[200,{}],[200,{success:true}],[503,{error:'unknown'}],[502,null],[409,{status:'committed'}],[400,{status:'uncertain'}],[429,{success:true,error:'busy'}],[201,{success:true,status:'committed'}]])assert.equal(cabinetImageReply(s,b).kind,'uncertain');assert.deepEqual(cabinetImageReply(503,{status:'uncertain',operationId:uuid}),{kind:'uncertain',operationId:uuid});assert.equal(cabinetImageReply(503,{operationId:'bad'}).operationId,null);
});
test('6F3 shared source fence enabled for Phase 9D and owner-only server reader uses bounded read-only inventory',()=>{
  assert.equal(ADMIN_CUTOVER_IMPLEMENTED,true);assert.equal(imageWriteSwitches({IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'},ADMIN_CUTOVER_IMPLEMENTED),true);assert.equal(imageWriteSwitches({IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true'},ADMIN_CUTOVER_IMPLEMENTED),false);
  const p=read('app/account/page.tsx'),s=read('lib/player-cabinet-images-server.ts'),inventory=read('lib/player-image-inventory-server.ts'),h=read('components/player-account/PlayerCabinetHome.tsx'),r=read('app/api/player-account/images/route.ts');
  assert.ok(p.indexOf('state.kind === "linked" && playerCabinetEnabled')<p.indexOf('loadVerifiedCabinetImages'));assert.match(p,/loadVerifiedCabinetImages\(state.playerId\)/);assert.match(h,/PlayerCabinetImages key=\{playerId\}/);assert.match(s,/import 'server-only'/);assert.ok(s.indexOf('!ADMIN_CUTOVER_IMPLEMENTED')<s.indexOf("await import('./player-image-inventory-server')"));assert.match(s,/!accountWriteEnabled\(process.env\)/);assert.match(s,/IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY/);assert.match(s,/loadAuthorizedImageInventory\(playerId,imageWriteSwitches/);assert.match(inventory,/import 'server-only'/);assert.equal((inventory.match(/\.eq\('player_id',id\)/g)||[]).length,3);for(const n of [2,3,4])assert.ok(inventory.includes(`.limit(${n})`));assert.doesNotMatch(s+inventory,/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(/);assert.match(r,/imageWriteSwitches\(process.env,ADMIN_CUTOVER_IMPLEMENTED\)/);
});
test('6F3 client uses v4 confirmation, no optimistic pointer, no automatic retry or privileged import',()=>{
 const c=read('components/player-account/PlayerCabinetImages.tsx'),editor=read('components/player-account/PlayerImageIntentEditor.tsx');assert.match(c,/^'use client'/);assert.match(c,/images.kind==='not-ready'\)return null/);assert.match(c,/images.canWrite\?<PlayerImageIntentEditor key=\{playerId\}/);assert.match(editor,/URL.createObjectURL/);assert.match(editor,/URL.revokeObjectURL/);assert.match(editor,/Підтвердити видалення/);assert.match(editor,/Зображення доступні всім/);assert.match(editor,/lock.current=true/);assert.match(editor,/disabled\|\|card.pending/);assert.equal((editor.match(/await fetch\(/g)||[]).length,1);assert.match(editor,/mode:'issue'/);assert.ok(editor.indexOf('const saved=remember(binding)')<editor.indexOf('await request(form)'));assert.match(editor,/Не повторюйте завантаження/);assert.doesNotMatch(editor,/supabaseAdmin|node:crypto|localStorage|setInterval|setTimeout/);assert.match(editor,/sessionStorage.setItem\(storageKey,JSON.stringify\(r\)\)/);
});
