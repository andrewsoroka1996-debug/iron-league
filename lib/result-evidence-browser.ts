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
