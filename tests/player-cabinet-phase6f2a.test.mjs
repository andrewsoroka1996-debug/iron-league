import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { imageSettings,imageSignature,MAX_IMAGE_BYTES,MAX_IMAGE_PIXELS,runPlayerImageOperation,cleanRetiredPlayerImages } from '../lib/player-image-operation.mjs';
const png=Uint8Array.of(137,80,78,71,13,10,26,10);
const webp=Uint8Array.of(82,73,70,70,0,0,0,0,87,69,66,80);
const actor={kind:'player',userId:'11111111-1111-4111-8111-111111111111',discordId:'123456789012345678'};
const input={playerId:'andrew-sm',slot:'emblem',action:'replace',bytes:png,mime:'image/png',actor};
function fixture() {
  const calls=[]; let row;
  const deps={
    async begin(op){calls.push('begin');row={id:op.id,player_id:op.playerId,slot:op.slot,action:op.action,actor_kind:op.actor.kind,actor_user_id:op.actor.userId,actor_discord_id:op.actor.discordId,bucket:op.slot==='emblem'?'player-emblems':'player-profile-images',old_path:null,new_path:op.action==='replace'?`${op.playerId}/${op.slot==='emblem'?'':op.slot+'/'}${op.id}.webp`:null,state:'pending',resolved_at:null};return {created:true,operation:row};},
    async optimize(bytes,mime,settings){calls.push('optimize');assert.equal(mime,'image/png');assert.equal(settings.limitInputPixels,MAX_IMAGE_PIXELS);return webp;},
    async upload(bucket,path,bytes){calls.push('upload');assert.equal(bucket,row.bucket);assert.equal(path,row.new_path);assert.equal(bytes,webp);},
    async resolve(op,resolution){calls.push(resolution);assert.equal(op.id,row.id);row={...row,state:resolution==='commit'?'committed':'aborted',resolved_at:'2026-12-08T00:00:00Z'};return row;},
    async readOperation(id){calls.push('read');assert.equal(id,row.id);return row;},
  };
  return {calls,deps,get row(){return row;}};
}
test('6F2A image input caps, signatures and slot-specific immutable optimization parameters',()=>{
  assert.equal(imageSettings('emblem').width,512);assert.equal(imageSettings('emblem').quality,82);
  for(const slot of ['game_profile','main_squad']){assert.equal(imageSettings(slot).width,1920);assert.equal(imageSettings(slot).quality,90);assert.equal(imageSettings(slot).fit,'inside');assert.equal(imageSettings(slot).withoutEnlargement,true);}
  assert.equal(imageSettings('other'),null);assert.equal(imageSignature(png,'image/png'),true);assert.equal(imageSignature(png,'image/jpeg'),false);assert.equal(imageSignature(webp,'image/webp'),true);assert.equal(imageSignature(Uint8Array.of(255,216,255),'image/jpeg'),true);assert.equal(imageSignature(new Uint8Array(MAX_IMAGE_BYTES+1),'image/png'),false);assert.equal(imageSignature(png,'image/svg+xml'),false);assert.equal(imageSignature(png.slice(0,7),'image/png'),false);
});
test('6F2A malformed input stops before any adapter call',async()=>{
  for(const bad of [{playerId:'../x'},{playerId:'andrew-sm\n'},{slot:'other'},{actor:{...actor,discordId:'x'}},{actor:{...actor,userId:'x'}},{mime:'image/webp'},{action:'delete'},{bytes:new Uint8Array()}]){const f=fixture();assert.deepEqual(await runPlayerImageOperation({...input,...bad},f.deps),{status:'invalid'});assert.deepEqual(f.calls,[]);}
});
test('6F2A all three slots reserve before optimize, canonical upload and commit, never trust caller UUID',async()=>{
  for(const slot of ['emblem','game_profile','main_squad']){const f=fixture();const r=await runPlayerImageOperation({...input,slot,id:'forged',new_path:'other/path'},f.deps);assert.equal(r.status,'committed');assert.notEqual(r.operationId,'forged');assert.deepEqual(f.calls,['begin','optimize','upload','commit']);assert.equal(f.row.new_path,`andrew-sm/${slot==='emblem'?'':slot+'/'}${r.operationId}.webp`);}
});
test('6F2A delete requires no optimization or upload; already empty is committed noop',async()=>{
  const {bytes,mime,...rest}=input;const f=fixture();assert.equal((await runPlayerImageOperation({...rest,action:'delete'},f.deps)).status,'committed');assert.deepEqual(f.calls,['begin','commit']);const g=fixture();const begin=g.deps.begin;g.deps.begin=async op=>{const r=await begin(op);return {...r,noop:true,operation:{...r.operation,state:'committed',resolved_at:'2026-12-08T00:00:00Z'}};};assert.equal((await runPlayerImageOperation({...rest,action:'delete'},g.deps)).status,'committed');assert.deepEqual(g.calls,['begin']);
});
test('6F2A replay pending, forged RPC path or wrong actor never uploads',async()=>{
  for(const transform of [r=>({...r,created:false}),r=>({...r,operation:{...r.operation,new_path:'foreign/x.webp'}}),r=>({...r,operation:{...r.operation,actor_discord_id:'999999999999999999'}}),r=>({...r,operation:{...r.operation,bucket:'news-images'}})]){const f=fixture();const begin=f.deps.begin;f.deps.begin=async op=>transform(await begin(op));assert.equal((await runPlayerImageOperation(input,f.deps)).status,'uncertain');assert.deepEqual(f.calls,['begin']);}
});
test('6F2A decoding failure or malformed optimized output aborts only before any upload',async()=>{
  for(const opt of [async()=>{throw Error('decode');},async()=>png]){const f=fixture();f.deps.optimize=opt;assert.equal((await runPlayerImageOperation(input,f.deps)).status,'aborted');assert.deepEqual(f.calls,['begin','abort']);}
});
test('6F2A unknown begin or upload outcome never automatically aborts or retries upload',async()=>{
  const f=fixture();f.deps.begin=async()=>{throw Error('network');};assert.equal((await runPlayerImageOperation(input,f.deps)).status,'uncertain');assert.deepEqual(f.calls,[]);const g=fixture();g.deps.upload=async()=>{g.calls.push('upload');throw Error('timeout');};assert.equal((await runPlayerImageOperation(input,g.deps)).status,'uncertain');assert.deepEqual(g.calls,['begin','optimize','upload']);
});
test('6F2A lost commit response reconciles actual terminal state once; pending remains uncertain',async()=>{
  const f=fixture();const resolve=f.deps.resolve;f.deps.resolve=async(...a)=>{await resolve(...a);throw Error('lost response');};assert.equal((await runPlayerImageOperation(input,f.deps)).status,'committed');assert.deepEqual(f.calls,['begin','optimize','upload','commit','read']);const g=fixture();g.deps.resolve=async()=>{throw Error('timeout');};assert.equal((await runPlayerImageOperation(input,g.deps)).status,'uncertain');assert.deepEqual(g.calls,['begin','optimize','upload','read']);
});
test('6F2A terminal abort is not success even after attempted commit, inconsistent response fails closed',async()=>{
  const f=fixture();const resolve=f.deps.resolve;f.deps.resolve=(op)=>resolve(op,'abort');assert.equal((await runPlayerImageOperation(input,f.deps)).status,'aborted');const g=fixture();g.deps.resolve=async()=>({...g.row,state:'committed',resolved_at:'2026-12-08T00:00:00Z',old_path:'andrew-sm/other.webp'});assert.equal((await runPlayerImageOperation(input,g.deps)).status,'uncertain');assert.ok(g.calls.includes('read'));
});
test('6F2A cleanup only bounded distinct safe candidates; ack follows successful remove',async()=>{
  const rows=[{bucket:'player-emblems',image_path:'andrew-sm/old.webp'},{bucket:'player-profile-images',image_path:'andrew-sm/main_squad/11111111-1111-4111-8111-111111111111.webp'}];const calls=[];const deps={candidates:async()=>rows,remove:async(b,p)=>{calls.push(['remove',b,p]);if(b==='player-emblems')throw Error('offline');},ack:async(b,p)=>{calls.push(['ack',b,p]);return true;}};assert.deepEqual(await cleanRetiredPlayerImages(deps),{cleaned:1,failed:1,unavailable:false});assert.deepEqual(calls.map(x=>x[0]),['remove','remove','ack']);for(const bad of [[...rows,rows[0]],Array(11).fill(rows[0]),[{bucket:'news-images',image_path:'andrew-sm/x.webp'}],[{bucket:'player-emblems',image_path:'andrew-sm/../x.webp'}]]){calls.length=0;assert.deepEqual(await cleanRetiredPlayerImages({...deps,candidates:async()=>bad}),{cleaned:0,failed:0,unavailable:true});assert.deepEqual(calls,[]);}
});
test('6F2A cleanup acknowledgement failure retains work for later retry',async()=>{const row={bucket:'player-emblems',image_path:'andrew-sm/old.webp'};assert.deepEqual(await cleanRetiredPlayerImages({candidates:async()=>[row],remove:async()=>{},ack:async()=>false}),{cleaned:0,failed:1,unavailable:false});});
test('6F2A orchestration remains disconnected from live routes and does not add SQL or quota',()=>{const src=readFileSync(new URL('../lib/player-image-operation.mjs',import.meta.url),'utf8');assert.doesNotMatch(src,/supabaseAdmin|process\.env|fetch\(|daily|quota|\.remove\(\[|\.from\(/);assert.doesNotMatch(readFileSync(new URL('../app/api/admin/player-emblems/route.ts',import.meta.url),'utf8'),/player-image-operation/);});
