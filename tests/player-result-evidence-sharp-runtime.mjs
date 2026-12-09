// Generated images only. No live DB, network, credentials or real player screenshots.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {optimizeResultEvidence} from '../lib/player-result-request-v2.mjs';
const root=process.argv[2];if(!root)throw Error('Pass local repo path');
const req=createRequire(resolve(root,'package.json'));
const sharp=req('sharp');
if(process.argv[3]==='--exact')assert.equal(sharp.versions.sharp,req('./package-lock.json').packages['node_modules/sharp'].version);
const make=(w,h)=>sharp({create:{width:w,height:h,channels:4,background:{r:25,g:65,b:105,alpha:0.6}}});
const png=await make(3840,2160).png().toBuffer();
const verify=async(bytes,mime,w,h)=>{const out=await optimizeResultEvidence(sharp,bytes,mime);const meta=await sharp(out).metadata();assert.equal(meta.format,'webp');assert.equal(meta.width,w);assert.equal(meta.height,h);assert.equal(meta.exif,undefined);assert.equal(meta.xmp,undefined);assert.ok(out.length<=3*1024*1024);return meta;};
assert.equal((await verify(png,'image/png',2560,1440)).hasAlpha,true);
await verify(await make(640,480).jpeg().toBuffer(),'image/jpeg',640,480);
await verify(await make(320,180).webp().toBuffer(),'image/webp',320,180);
await verify(await make(320,180).jpeg().withMetadata({orientation:6}).toBuffer(),'image/jpeg',180,320);
await assert.rejects(optimizeResultEvidence(sharp,png.subarray(0,24),'image/png'));
await assert.rejects(optimizeResultEvidence(sharp,png,'image/jpeg'));
console.log(`PASS: result evidence real Sharp ${sharp.versions.sharp}; 2560px bound, no upscale, metadata stripped, JPEG/PNG/WebP, 3 MiB output, invalid file rejected`);
