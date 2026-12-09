import 'server-only';
import {supabaseAdmin} from './supabase-admin';
import {publicResultEvidenceEnabled,readPublicResultProof} from './public-result-evidence.mjs';
// The restricted RPC is still REVIEW-ONLY. Do not enable until Phase 9 verifies its ACL and actual transaction semantics.
export async function getPublicResultEvidence(raw:unknown){
 return readPublicResultProof(publicResultEvidenceEnabled(process.env),raw,{
  read:async key=>{
   const {data,error}=await supabaseAdmin.rpc('il_public_result_read_v1',{p_key:key});
   if(error)throw new Error('Unavailable');return data as unknown;
  },
  sign:async(bucket,path,ttl)=>{
   const {data,error}=await supabaseAdmin.storage.from(bucket).createSignedUrl(path,ttl);
   if(error)throw new Error('Unavailable');return data?.signedUrl;
  },
 });
}
