import {NextRequest,NextResponse} from 'next/server';
import {checkAccountPost,readAccountJson,ACCOUNT_JSON_MAX_BYTES} from '../../../../lib/player-account-request-policy';
import {withPlayerAccountAdminDiscordGuard} from '../../../../lib/player-account-admin-access-server';
import {adminPasswordMatches} from '../../../../lib/admin-password-server';
import {decodeAdminImagePassword,adminImageWriteEnabled,ADMIN_IMAGE_API_IMPLEMENTED} from '../../../../lib/player-image-admin-policy.mjs';
import {ADMIN_CUTOVER_IMPLEMENTED} from '../../../../lib/player-image-adapters.mjs';
import {acquirePlayerImageRequest} from '../../../../lib/player-image-admission.mjs';
import {markPrivateSessionResponse} from '../../../../lib/player-session-policy';
import {recoveryEnabled} from '../../../../lib/player-image-recovery-server';
import {IMAGE_AUDIT_IMPLEMENTED} from '../../../../lib/player-image-audit-server';
import {parseMaintenanceCommand} from '../../../../lib/player-image-maintenance.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const revalidate=0;
function privateResponse(response:NextResponse){markPrivateSessionResponse(response.headers);response.headers.set('X-Content-Type-Options','nosniff');return response;}
const reply=(body:Record<string,unknown>,status:number)=>privateResponse(NextResponse.json(body,{status}));
export async function POST(request:NextRequest){
 const maintenance=recoveryEnabled(process.env);
 const audit=IMAGE_AUDIT_IMPLEMENTED&&(maintenance||adminImageWriteEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED));
 if(!maintenance&&!audit)return reply({error:'Недоступно'},404);
 const gate=checkAccountPost(request,process.env,'application/json',ACCOUNT_JSON_MAX_BYTES);if(!gate.ok)return reply({error:gate.error},gate.status);
 if([...request.nextUrl.searchParams.keys()].length!==0)return reply({error:'Некоректний запит'},400);
 const response=await withPlayerAccountAdminDiscordGuard(request,async actor=>{
  if(!adminPasswordMatches(decodeAdminImagePassword(request.headers.get('x-admin-password-encoded')),1024))return reply({error:'Невірний пароль'},401);
  const release=acquirePlayerImageRequest(actor.userId);if(!release)return reply({error:'Зачекайте завершення запиту'},429);
  try{
   const parsed=await readAccountJson(request);if(!parsed.ok)return reply({error:parsed.error},parsed.status);
   const command=parseMaintenanceCommand(parsed.value);if(!command)return reply({error:'Некоректна команда'},400);
   if(command.mode==='audit'?!audit:!maintenance)return reply({error:'Недоступно'},404);
   const {resolveAdminImageTarget}=await import('../../../../lib/player-image-admin-target-server');
   const target=await resolveAdminImageTarget(command.playerId);if(target==='unknown')return reply({error:'Невідомий профіль'},404);if(target==='unavailable')return reply({error:'Профіль не підтверджено'},503);
   if(command.mode==='audit'){
    const {loadVerifiedImageOperationAudit}=await import('../../../../lib/player-image-audit-server');
    const result=await loadVerifiedImageOperationAudit({playerId:command.playerId});return reply(result,result.kind==='ready'?200:503);
   }
   const {handleVerifiedImageRecovery}=await import('../../../../lib/player-image-recovery-server');
   const result=await handleVerifiedImageRecovery(command,{kind:'admin',...actor});return reply(result,result.status==='invalid'?400:result.status==='stale'?409:['unavailable','uncertain'].includes(result.status)?503:200);
  }catch{return reply({status:'uncertain'},503);}finally{release();}
 });return privateResponse(response);
}
