import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicPlayerImagesEnabled,projectPublicPlayerImages,loadPublicPlayerImages} from '../lib/player-public-images.mjs';
import {publicProfileImageUrl} from '../lib/player-cabinet-images.mjs';
import {ADMIN_CUTOVER_IMPLEMENTED} from '../lib/player-image-adapters.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const id='andrew-sm',u='00000000-0000-4000-8000-000000000001';
const row=(slot='game_profile',player=id)=>({player_id:player,slot,image_path:`${player}/${slot}/${u}.webp`});
const rows=(...rows)=>({rows,count:rows.length});
const env={NODE_ENV:'production',VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:'true',IRON_LEAGUE_PUBLIC_PLAYER_IMAGES_ENABLED:'true'};
test('6F4A public read gate requires canonical production, independent opt-in, schema and source fence',()=>{
  assert.equal(ADMIN_CUTOVER_IMPLEMENTED,true);assert.equal(publicPlayerImagesEnabled(env,false),false);assert.equal(publicPlayerImagesEnabled(env,ADMIN_CUTOVER_IMPLEMENTED),true);assert.equal(publicPlayerImagesEnabled({...env,IRON_LEAGUE_PUBLIC_PLAYER_IMAGES_ENABLED:undefined},ADMIN_CUTOVER_IMPLEMENTED),false);
  for(const patch of [{NODE_ENV:'development'},{VERCEL_ENV:'preview'},{VERCEL_ENV:undefined},{IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY:undefined},{IRON_LEAGUE_PUBLIC_PLAYER_IMAGES_ENABLED:'TRUE'},{IRON_LEAGUE_E2E_TEST_ONLY:'true'},{IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED:'true'},{NEXT_PUBLIC_SUPABASE_URL:'https://example.org'},{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+'/x'},{NEXT_PUBLIC_SUPABASE_URL:env.NEXT_PUBLIC_SUPABASE_URL+'?x=1'}])assert.equal(publicPlayerImagesEnabled({...env,...patch},true),false);
});
test('6F4A public reading does not require viewer account, writes or maintenance off',()=>{
  assert.equal(publicPlayerImagesEnabled({...env,PLAYER_ACCOUNTS_ENABLED:'false',IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED:'false',IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE:'true'},true),true);
});
test('6F4A empty, one or two current images only, stable order and both player identity types',()=>{
  assert.deepEqual(projectPublicPlayerImages(id,rows()),{kind:'ready',images:[]});
  assert.deepEqual(projectPublicPlayerImages(id,rows(row('main_squad'))).images.map(x=>x.slot),['main_squad']);
  for(const player of [id,'new-player-123']){const r=projectPublicPlayerImages(player,rows(row('main_squad',player),row('game_profile',player)));assert.equal(r.kind,'ready');assert.deepEqual(r.images.map(x=>x.slot),['game_profile','main_squad']);assert.ok(r.images.every(x=>x.url.startsWith(env.NEXT_PUBLIC_SUPABASE_URL+'/storage/v1/object/public/player-profile-images/'+player+'/')));}
});
test('6F4A foreign, duplicate, malformed and incomplete inventories fail closed',()=>{
  for(const inventory of [null,rows(null),rows(row(),row()),rows(row('emblem')),rows(row('game_profile','foreign')),rows(row(),row('main_squad'),row()),{rows:[row()],count:2},{rows:[],count:null}])assert.equal(projectPublicPlayerImages(id,inventory).kind,'unavailable');
  assert.equal(projectPublicPlayerImages('../bad',rows()).kind,'unavailable');
});
test('6F4A shared screenshot path validation denies traversal, forged URL, foreign slot and bad UUID',()=>{
  for(const path of ['https://foreign.example/img',`${id}/../${u}.webp`,`${id}/game_profile/%2e%2e.webp`,`${id}/main_squad/${u}.webp`,`${id}/game_profile/${u}.webp?x=1`,`${id}/game_profile/${u}.webp\n`,`${id}/game_profile/a.webp`,`${id}/game_profile/${u}.png`])assert.equal(publicProfileImageUrl(id,'game_profile',path),null);
  assert.equal(publicProfileImageUrl(id,'emblem',`${id}/${u}.webp`),null);
  assert.equal(projectPublicPlayerImages(id,rows({...row(),image_path:'https://bad.example/'})).kind,'unavailable');
});
test('6F4A output projects only slot and URL, never extra private fields',()=>{
  const r=projectPublicPlayerImages(id,rows({...row(),actor_user_id:'private-id',operation_id:'private-operation',new_path:'private-path',updated_at:'private-date'}));assert.equal(r.kind,'ready');assert.deepEqual(Object.keys(r.images[0]).sort(),['slot','url']);assert.doesNotMatch(JSON.stringify(r),/private/);
});
test('6F4A disabled or invalid identity causes zero reads; read failure stays isolated',async()=>{
  const calls=[];const reader=async p=>{calls.push(p);return rows(row());};assert.deepEqual(await loadPublicPlayerImages(id,false,reader),{kind:'not-ready'});assert.equal((await loadPublicPlayerImages('bad/id',true,reader)).kind,'unavailable');assert.deepEqual(calls,[]);assert.equal((await loadPublicPlayerImages(id,true,reader)).kind,'ready');assert.deepEqual(calls,[id]);assert.equal((await loadPublicPlayerImages(id,true,async()=>{throw Error('missing schema');})).kind,'unavailable');
});
test('6F4A integration is resolved player only, bounded committed read and no private data or mutation',()=>{
  const p=read('app/players/[id]/page.tsx'),s=read('lib/player-public-images-server.ts');assert.ok(p.indexOf('if (!player)')<p.indexOf('loadResolvedPublicPlayerImages(player)'));assert.ok(p.indexOf('<PlayerPublicImages key={player.id}')<p.indexOf('{player.source === "dynamic" ?'));assert.match(p,/src=\{emblemUrls\[playerId\]\}/);assert.match(s,/import 'server-only'/);assert.ok(s.indexOf('if(!enabled)')<s.indexOf("await import('./supabase-admin')"));assert.match(s,/\.from\('il_player_profile_images'\)\s*\.select\('player_id,slot,image_path',\{count:'exact'\}\)\.eq\('player_id',id\)\.limit\(3\)/);assert.doesNotMatch(s,/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(|il_player_image_operations|discord|storage\.from/);
});
test('6F4A public UI hides missing cards, uses native modal and full-size link without mutations',()=>{
  const c=read('components/PlayerPublicImages.tsx');assert.match(c,/if\(cards.length===0\)return null/);assert.match(c,/object-contain/);assert.match(c,/loading="lazy"/);assert.match(c,/showModal\(\)/);assert.match(c,/<dialog/);assert.match(c,/\.close\(\)/);assert.match(c,/rel="noopener noreferrer"/);assert.match(c,/sm:grid-cols-2/);assert.match(c,/onError=/);assert.doesNotMatch(c,/fetch\(|supabaseAdmin|localStorage|setInterval/);
});
