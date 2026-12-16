const MAX_BYTES=3*1024*1024;
/** Local-only preparation. Server independently verifies/optimizes the transmitted bytes. */
export async function prepareResultEvidenceFile(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size<=0||file.size>20*1024*1024)throw new Error('Оберіть PNG, JPEG або WebP розміром до 20 МіБ.');
 if(file.size<=MAX_BYTES)return file;
 const image=await createImageBitmap(file);
 try{
  if(image.width*image.height>16777216)throw new Error('Зображення має завеликі розміри.');
  const scale=Math.min(1,2560/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.floor(image.width*scale));canvas.height=Math.max(1,Math.floor(image.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Не вдалося підготувати зображення.');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.94));
  if(!blob||blob.type!=='image/webp'||blob.size>MAX_BYTES||!blob.size)throw new Error('Не вдалося вкластися у 3 МіБ без додаткового погіршення якості. Оберіть інший скриншот.');
  return new File([blob],'result.webp',{type:'image/webp'});
 }finally{image.close();}
}

// Use only the browser's user-initiated paste event, never read the clipboard in the background.
export type ResultEvidencePaste = {kind:'image';file:File}|{kind:'none'}|{kind:'multiple'}|{kind:'unavailable'};
export function readResultEvidencePaste(data:Pick<DataTransfer,'items'|'files'>):ResultEvidencePaste {
 const items=Array.from(data.items).filter(item=>item.kind==='file'&&item.type.startsWith('image/'));
 const files=Array.from(data.files).filter(file=>file.type.startsWith('image/'));
 // The same image can be present in both lists; do not count it twice.
 if(items.length>1||files.length>1)return {kind:'multiple'};
 const file=items[0]?.getAsFile()??files[0];
 if(file)return {kind:'image',file};
 return {kind:items.length?'unavailable':'none'};
}
