import 'server-only';
import {imageRecoverySwitches} from './player-image-recovery.mjs';
import {createImageMaintenanceAdapters,runImageMaintenance,type MaintenanceCommand} from './player-image-maintenance.mjs';
import type {ImageActor} from './player-image-operation.mjs';
// External drain is still required in Phase 9; an attestation alone is not proof.
export const RECOVERY_CUTOVER_IMPLEMENTED=false;
export function recoveryEnabled(env:Readonly<Record<string,string|undefined>>){return imageRecoverySwitches(env,RECOVERY_CUTOVER_IMPLEMENTED);}
export async function handleVerifiedImageRecovery(command:MaintenanceCommand,actor:ImageActor){
 if(!recoveryEnabled(process.env)||command.mode==='audit')return {status:'unavailable'};
 const {supabaseAdmin}=await import('./supabase-admin');
 return runImageMaintenance(command,actor,createImageMaintenanceAdapters(supabaseAdmin));
}
