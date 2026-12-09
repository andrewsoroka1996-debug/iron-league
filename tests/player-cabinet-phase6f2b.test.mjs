import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlayerImageAdapters,imageWriteSwitches,validImagePlayerId,parsePlayerImageForm,optimizePlayerImage,IMAGE_MULTIPART_MAX_BYTES} from '../lib/player-image-adapters.mjs';
import {imageSettings,MAX_IMAGE_BYTES} from '../lib/player-image-operation.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const png=Uint8Array.of(137,80,78,71,13,10,26,10,1);
const webp=Buffer.from('RIFF0000WEBP');
const form=(action='replace')=>{const f=new FormData();f.set('slot','emblem');f.set('action',action);if(action==='replace')f.set('file',new File([png],'a.png',{type:'image/png'}));return f;};
test('6F2B cutover fence and both independent switches required, malformed IDs denied',()=>{
  const env={IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'true'};
  assert.equal(imageWriteSwitches(env,true),true);assert.equal(imageWriteSwitches(env,false),false);
  for(const key of Object.keys(env))for(const val of [undefined,'TRUE','false','1'])assert.equal(imageWriteSwitches({...env,[key]:val},true),false);
  for(const id of ['',null,'abc\n','../a','A','a'.repeat(81)])assert.equal(validImagePlayerId(id),false);
  assert.equal(validImagePlayerId('andrew-sm'),true);assert.equal(IMAGE_MULTIPART_MAX_BYTES,MAX_IMAGE_BYTES+32768);
});
test('6F2B strict multipart contract, single file and no caller-supplied actor/path',async()=>{
  assert.deepEqual(await parsePlayerImageForm(form()),{slot:'emblem',action:'replace',bytes:png,mime:'image/png'});
  assert.deepEqual(await parsePlayerImageForm(form('delete')),{slot:'emblem',action:'delete'});
  for(const key of ['actor','playerId','path','slot','action','file']){const f=form();f.append(key,'forged');assert.equal(await parsePlayerImageForm(f),null);}
  const f=form('delete');f.set('file',new File([png],'a.png',{type:'image/png'}));assert.equal(await parsePlayerImageForm(f),null);
  const bad=form();bad.set('file',new File([png],'a.jpg',{type:'image/jpeg'}));assert.equal(await parsePlayerImageForm(bad),null);
  const large=form();large.set('file',new File([new Uint8Array(MAX_IMAGE_BYTES+1)],'a.png',{type:'image/png'}));assert.equal(await parsePlayerImageForm(large),null);
});
function decoder(meta={format:'png',width:2560,height:1440},info={format:'webp',width:1920,height:1080},data=webp){const calls=[];const chain={metadata:async()=>meta,rotate:()=>{calls.push('rotate');return chain;},resize:o=>{calls.push(o);return chain;},webp:o=>{calls.push(o);return chain;},toBuffer:async o=>{calls.push(o);return {data,info};}};return {calls,sharp:(b,o)=>{calls.push(o);return chain;}};}
test('6F2B decoder verifies actual format, still image, dimensions and strict decoding options',async()=>{
  const d=decoder();assert.equal(await optimizePlayerImage(d.sharp,png,'image/png',imageSettings('game_profile')),webp);
  assert.deepEqual(d.calls,[{limitInputPixels:16777216,failOn:'warning',pages:1},'rotate',{width:1920,height:1920,fit:'inside',withoutEnlargement:true},{quality:90,alphaQuality:90,effort:4},{resolveWithObject:true}]);
  for(const meta of [{format:'jpeg',width:100,height:100},{format:'png',width:1,height:1,pages:2},{format:'png',width:4097,height:4097},{format:'png',width:0,height:10}]){const f=decoder(meta);await assert.rejects(optimizePlayerImage(f.sharp,png,'image/png',imageSettings('emblem')));assert.equal(f.calls.length,1);}
});
test('6F2B invalid output is rejected, no silent reduction in configured quality',async()=>{
  for(const [info,data] of [[{format:'webp',width:513,height:1},webp],[{format:'jpeg',width:1,height:1},webp],[{format:'webp',width:1,height:1},png],[{format:'webp',width:1,height:1},new Uint8Array(MAX_IMAGE_BYTES+1)]]){const d=decoder(undefined,info,data);await assert.rejects(optimizePlayerImage(d.sharp,png,'image/png',imageSettings('emblem')));}
});
function fakeClient(){const calls=[];const state={error:null,data:{path:'a.webp'}};const q={select:s=>{calls.push(['select',s]);return q;},eq:(...a)=>{calls.push(['eq',...a]);return q;},maybeSingle:async()=>state};const client={rpc:async(...a)=>{calls.push(['rpc',...a]);return state;},from:t=>{calls.push(['from',t]);return q;},storage:{from:b=>({upload:async(...a)=>{calls.push(['upload',b,...a]);return state;},remove:async(...a)=>{calls.push(['remove',b,...a]);return state;}})}};return {client,calls,state};}
const op={id:'id',playerId:'andrew-sm',slot:'emblem',action:'replace',actor:{kind:'player',userId:'user',discordId:'discord'}};
test('6F2B actual RPC signatures and restricted status query match 6F1',async()=>{
  const f=fakeClient(),a=createPlayerImageAdapters(f.client,async()=>webp);
  await a.begin(op);await a.resolve(op,'commit');await a.readOperation('id');await a.candidates();await a.ack('player-emblems','a.webp');
  assert.deepEqual(f.calls[0],['rpc','il_player_image_begin_v1',{p_id:'id',p_player:'andrew-sm',p_slot:'emblem',p_action:'replace',p_kind:'player',p_user:'user',p_discord:'discord'}]);
  assert.deepEqual(f.calls[1],['rpc','il_player_image_resolve_v1',{p_id:'id',p_resolution:'commit',p_kind:'player',p_user:'user',p_discord:'discord'}]);
  assert.deepEqual(f.calls[2],['from','il_player_image_operations']);assert.deepEqual(f.calls[4],['eq','id','id']);
  assert.deepEqual(f.calls[5],['rpc','il_player_image_cleanup_candidates_v1',{}]);assert.deepEqual(f.calls[6],['rpc','il_player_image_cleanup_ack_v1',{p_bucket:'player-emblems',p_path:'a.webp'}]);
  const sql=read('sql/REVIEW-ONLY-player-images-phase6f1.sql');for(const c of f.calls.filter(c=>c[0]==='rpc'))assert.ok(sql.includes('FUNCTION public.'+c[1]+'('));
});
test('6F2B Storage upload is immutable and all errors propagate without retries',async()=>{
  const f=fakeClient(),a=createPlayerImageAdapters(f.client,async()=>webp);await a.upload('player-emblems','a.webp',webp);await a.remove('player-emblems','a.webp');
  assert.deepEqual(f.calls,[['upload','player-emblems','a.webp',webp,{contentType:'image/webp',upsert:false,cacheControl:'3600'}],['remove','player-emblems',['a.webp']]]);
  f.state.data={path:'wrong'};await assert.rejects(a.upload('player-emblems','a.webp',webp));f.state.error={message:'secret'};
  for(const cb of [()=>a.begin(op),()=>a.resolve(op,'abort'),()=>a.readOperation('id'),()=>a.upload('player-emblems','a.webp',webp),()=>a.remove('player-emblems','a.webp'),()=>a.candidates(),()=>a.ack('player-emblems','a.webp')])await assert.rejects(cb(),e=>!e.message.includes('secret'));
});
test('6F2B API gate and ownership precede bounded body and privileged import, identity stays server-derived',()=>{
  const r=read('app/api/player-account/images/route.ts');assert.match(r,/import \{ ADMIN_CUTOVER_IMPLEMENTED,/);assert.match(read('lib/player-image-adapters.mjs'),/export const ADMIN_CUTOVER_IMPLEMENTED=false/);
  const keys=['if(!imageWriteSwitches','const gate=imageIntentBoundary','const access=await checkPlayerOwnershipForRequest','if(access.decision!==','if(!access.authUserId','const parsed=await readImageIntentCommand','await import(','await dispatchVerifiedImageIntent'];
  assert.ok(keys.every((k,i)=>r.includes(k)&&(!i||r.indexOf(k)>r.indexOf(keys[i-1]))));assert.match(r,/dispatchVerifiedImageIntent\(playerId,\{kind:'player',userId:access.authUserId,discordId:access.verifiedDiscordId\},parsed.value\)/);assert.match(r,/markPrivateSessionResponse\(response.headers\)/);assert.doesNotMatch(r,/export async function (GET|PUT|DELETE)|request\.formData\(/);
  const o=read('lib/player-account-ownership-server.ts');assert.match(o,/authUserId: authData.user.id,\s*verifiedDiscordId,/);assert.match(o,/getDiscordProviderId\(discordIdentity\)/);
});
test('6F2B shared live adapter uses only v4; no automatic cleanup, legacy writer unchanged',()=>{
  const s=read('lib/player-image-server.ts');assert.match(s,/import 'server-only'/);assert.match(s,/createPlayerImageIntentAdapters\(supabaseAdmin/);assert.match(s,/service.consume/);assert.doesNotMatch(s,/createPlayerImageAdapters|runPlayerImageOperation|cleanRetiredPlayerImages/);
  assert.doesNotMatch(read('app/api/admin/player-emblems/route.ts'),/player-image-server/);
});
