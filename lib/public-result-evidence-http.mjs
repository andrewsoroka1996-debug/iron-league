// Public, anonymous read boundary. No auth cookies, credentials, or database imports.
import {parsePublicResultCard} from './public-result-evidence.mjs';
export const PUBLIC_PROOF_MAX_BODY=2048;
const origin='https://ironleague.com.ua';
export function checkPublicProofRequest(request){
 const h=request.headers;
 let url;try{url=new URL(request.url);}catch{return 403;}
 if(request.method!=='POST'||url.origin!==origin||url.pathname!=='/api/public/result-evidence'||url.search||url.hash||h.get('origin')!==origin||h.get('host')!=='ironleague.com.ua'||(h.has('x-forwarded-proto')&&h.get('x-forwarded-proto')!=='https')||h.get('sec-fetch-site')==='cross-site')return 403;
 if(h.get('content-type')?.split(';',1)[0].trim().toLowerCase()!=='application/json'||(h.has('content-encoding')&&h.get('content-encoding')?.toLowerCase()!=='identity'))return 415;
 const length=h.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)<=0||Number(length)>PUBLIC_PROOF_MAX_BODY))return 413;
 return 200;
}
export async function readPublicProofRequest(request){
 if(!request.body)return {status:400};
 const reader=request.body.getReader();
 try{
  const bytes=new Uint8Array(PUBLIC_PROOF_MAX_BODY);let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;
   if(size+value.byteLength>bytes.length){await reader.cancel().catch(()=>undefined);return {status:413};}
   bytes.set(value,size);size+=value.byteLength;
  }
  const length=request.headers.get('content-length');
  if(!size||(length!==null&&Number(length)!==size))return {status:400};
  const card=parsePublicResultCard(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size))));
  return card?{status:200,card}:{status:400};
 }catch{return {status:400};}finally{reader.releaseLock();}
}
// Local capacity only. Distributed abuse protection remains a rollout requirement.
export function createPublicProofAdmission(maxActive=4){
 if(!Number.isSafeInteger(maxActive)||maxActive<1||maxActive>16)throw new Error('Invalid capacity');
 let active=0;return ()=>{if(active>=maxActive)return null;active++;let released=false;return ()=>{if(!released){released=true;active--;}};};
}
export function markPublicProofResponse(headers){
 headers.set('Cache-Control','private, no-store, max-age=0');
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Referrer-Policy','no-referrer');
}
