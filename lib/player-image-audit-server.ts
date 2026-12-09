import 'server-only';
import {parseImageAuditFilters,readImageOperationAudit,type ImageAuditResult} from './player-image-audit.mjs';

// Independent source fence. No caller in 6F4C1. Future route must additionally
// require canonical production, verified Discord allowlist, password and admission.
export const IMAGE_AUDIT_IMPLEMENTED=false;
export async function loadVerifiedImageOperationAudit(filters:unknown):Promise<ImageAuditResult>{
  if(!IMAGE_AUDIT_IMPLEMENTED)return {kind:'unavailable'};
  const query=parseImageAuditFilters(filters);
  if(!query)return {kind:'invalid'};
  try{
    const {supabaseAdmin}=await import('./supabase-admin');
    return await readImageOperationAudit(supabaseAdmin,query);
  }catch{return {kind:'unavailable'};}
}
