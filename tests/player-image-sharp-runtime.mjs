// Explicit installer check; uses only already-installed Sharp, generated images in RAM, no network/DB.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {optimizePlayerImage} from '../lib/player-image-adapters.mjs';
import {imageSettings} from '../lib/player-image-operation.mjs';
const root=process.argv[2];if(!root)throw Error('Pass local repo path');
const req=createRequire(resolve(root,'package.json'));
const sharp=req('sharp');
if(process.argv[3]==='--exact') assert.equal(sharp.versions.sharp,req('./package-lock.json').packages['node_modules/sharp'].version,'Installed Sharp differs from lockfile');
const make=(w,h)=>sharp({create:{width:w,height:h,channels:4,background:{r:40,g:80,b:120,alpha:0.5}}});
const verify=async(bytes,mime,slot,w,h)=>{
  const out=await optimizePlayerImage(sharp,bytes,mime,imageSettings(slot));
  const meta=await sharp(out).metadata();assert.equal(meta.format,'webp');assert.equal(meta.width,w);assert.equal(meta.height,h);assert.equal(meta.exif,undefined);assert.equal(meta.xmp,undefined);return meta;
};
const p=await make(2560,1440).png().toBuffer();
const emblem=await verify(p,'image/png','emblem',512,288);assert.equal(emblem.hasAlpha,true);
await verify(p,'image/png','game_profile',1920,1080);
await verify(await make(160,90).webp().toBuffer(),'image/webp','main_squad',160,90);
await verify(await make(1440,2560).jpeg().toBuffer(),'image/jpeg','main_squad',1080,1920);
const rotated=await verify(await make(160,90).jpeg().withMetadata({orientation:6}).toBuffer(),'image/jpeg','main_squad',90,160);assert.equal(rotated.orientation,undefined);
await assert.rejects(optimizePlayerImage(sharp,p.subarray(0,24),'image/png',imageSettings('emblem')));
await assert.rejects(optimizePlayerImage(sharp,p,'image/jpeg',imageSettings('emblem')));
console.log(`PASS: real Sharp ${sharp.versions.sharp} PNG/JPEG/WebP, sizes, alpha, metadata and invalid input; no DB/network`);
