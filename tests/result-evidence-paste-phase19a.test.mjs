import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareResultEvidenceFile,readResultEvidencePaste} from '../lib/result-evidence-browser.ts';

const png=new File(['test'],'screenshot.png',{type:'image/png'});
const webp=new File(['test'],'screenshot.webp',{type:'image/webp'});
const item=file=>({kind:'file',type:file.type,getAsFile:()=>file});
const stringItem={kind:'string',type:'text/plain',getAsFile(){throw Error('text must not be read as a file');}};

test('19A clipboard accepts one image via items, files or both without double-counting',()=>{
 for(const data of [{items:[item(png)],files:[]},{items:[],files:[png]},{items:[item(png)],files:[png]},{items:[stringItem,item(png)],files:[png]}]){
  const result=readResultEvidencePaste(data);
  assert.equal(result.kind,'image');assert.equal(result.file,png);
 }
});
test('19A text and non-image files are ignored, unreadable image is explicit',()=>{
 assert.deepEqual(readResultEvidencePaste({items:[stringItem],files:[]}),{kind:'none'});
 const txt=new File(['text'],'x.txt',{type:'text/plain'});
 assert.deepEqual(readResultEvidencePaste({items:[item(txt)],files:[txt]}),{kind:'none'});
 assert.deepEqual(readResultEvidencePaste({items:[{kind:'file',type:'image/png',getAsFile:()=>null}],files:[]}),{kind:'unavailable'});
 assert.equal(readResultEvidencePaste({items:[{kind:'file',type:'image/png',getAsFile:()=>null}],files:[png]}).file,png);
});
test('19A multiple images are rejected without reading their bytes',()=>{
 for(const data of [{items:[item(png),item(webp)],files:[]},{items:[],files:[png,webp]},{items:[item(png)],files:[png,webp]}])assert.deepEqual(readResultEvidencePaste(data),{kind:'multiple'});
});
test('19A pasted image goes through unchanged existing format and size limits',async()=>{
 assert.equal(await prepareResultEvidenceFile(readResultEvidencePaste({items:[item(png)],files:[]}).file),png);
 const gif=new File(['test'],'x.gif',{type:'image/gif'});
 const empty=new File([],'empty.png',{type:'image/png'});
 const large=new File([new Uint8Array(20*1024*1024+1)],'large.png',{type:'image/png'});
 for(const file of [gif,empty,large]){
  const selected=readResultEvidencePaste({items:[item(file)],files:[]});
  assert.equal(selected.kind,'image');
  await assert.rejects(prepareResultEvidenceFile(selected.file),/Оберіть PNG, JPEG або WebP/);
 }
});
