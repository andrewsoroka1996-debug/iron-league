import {NextResponse} from 'next/server';
import {publicResultEvidenceEnabled} from '../../../../lib/public-result-evidence.mjs';
import {checkPublicProofRequest,readPublicProofRequest,createPublicProofAdmission,markPublicProofResponse} from '../../../../lib/public-result-evidence-http.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const acquire=createPublicProofAdmission();
function reply(body:Record<string,unknown>,status:number){const response=NextResponse.json(body,{status});markPublicProofResponse(response.headers);return response;}
export async function POST(request:Request){
 if(!publicResultEvidenceEnabled(process.env))return reply({status:'disabled'},404);
 const gate=checkPublicProofRequest(request);if(gate!==200)return reply({status:'invalid'},gate);
 const release=acquire();if(!release)return reply({status:'unavailable'},429);
 try{
  const parsed=await readPublicProofRequest(request);if(parsed.status!==200)return reply({status:'invalid'},parsed.status);
  const {getPublicResultEvidence}=await import('../../../../lib/public-result-evidence-server');
  const result=await getPublicResultEvidence(parsed.card);
  return reply(result,result.status==='ready'?200:result.status==='disabled'?404:result.status==='invalid'?400:200);
 }catch{return reply({status:'unavailable'},503);}finally{release();}
}
