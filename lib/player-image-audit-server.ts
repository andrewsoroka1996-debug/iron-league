import 'server-only';
import {parseImageAuditFilters,readImageOperationAudit} from './player-image-audit.mjs';
import {createImageMaintenanceAdapters,enrichImageAudit,type ResolvedImageAudit} from './player-image-maintenance.mjs';
// Independent source fence: only Phase 9 may open it.
export const IMAGE_AUDIT_IMPLEMENTED=false;
export async function loadVerifiedImageOperationAudit(filters:unknown):Promise<ResolvedImageAudit>{
  if(!IMAGE_AUDIT_IMPLEMENTED)return {kind:'unavailable'};
  const query=parseImageAuditFilters(filters);
  if(!query)return {kind:'invalid'};
  try{
    const {supabaseAdmin}=await import('./supabase-admin');
    const audit=await readImageOperationAudit(supabaseAdmin,query);
    return await enrichImageAudit(audit,createImageMaintenanceAdapters(supabaseAdmin).readResolutions);
  }catch{return {kind:'unavailable'};}
}
