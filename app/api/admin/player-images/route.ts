import { NextRequest, NextResponse } from 'next/server';
import { imageIntentBoundary,readImageIntentCommand,imageIntentHttpStatus } from '../../../../lib/player-image-intent-http';
import { withPlayerAccountAdminDiscordGuard } from '../../../../lib/player-account-admin-access-server';
import { adminPasswordMatches } from '../../../../lib/admin-password-server';
import { ADMIN_CUTOVER_IMPLEMENTED, validImagePlayerId } from '../../../../lib/player-image-adapters.mjs';
import { ADMIN_IMAGE_API_IMPLEMENTED, adminImageWriteEnabled, decodeAdminImagePassword } from '../../../../lib/player-image-admin-policy.mjs';
import { acquirePlayerImageRequest } from '../../../../lib/player-image-admission.mjs';
import { markPrivateSessionResponse } from '../../../../lib/player-session-policy';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;

function privateResponse(response:NextResponse){
  markPrivateSessionResponse(response.headers);
  response.headers.set('X-Content-Type-Options','nosniff');
  return response;
}
const reply=(body:Record<string,unknown>,status:number)=>privateResponse(NextResponse.json(body,{status}));

export async function POST(request:NextRequest){
  if(!adminImageWriteEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED))return reply({error:'Недоступно'},404);
  const gate=imageIntentBoundary(request,process.env);
  if(!gate.ok)return reply({error:gate.error},gate.status);
  const query=request.nextUrl.searchParams;
  const playerId=query.get('playerId');
  if([...query.keys()].length!==1||!validImagePlayerId(playerId))return reply({error:'Некоректний профіль'},400);
  const response=await withPlayerAccountAdminDiscordGuard(request,async actor=>{
    if(!adminPasswordMatches(decodeAdminImagePassword(request.headers.get('x-admin-password-encoded')),1024))return reply({error:'Невірний пароль адміністратора'},401);
    const release=acquirePlayerImageRequest(actor.userId);
    if(!release)return reply({error:'Зачекайте завершення поточного запиту'},429);
    try{
      const {resolveAdminImageTarget}=await import('../../../../lib/player-image-admin-target-server');
      const target=await resolveAdminImageTarget(playerId);
      if(target==='unknown')return reply({error:'Невідомий профіль'},404);
      if(target==='unavailable')return reply({error:'Не вдалося однозначно перевірити профіль'},503);
      const parsed=await readImageIntentCommand(request);
      if(!parsed.ok)return reply({error:parsed.error},parsed.status);
      const {dispatchVerifiedImageIntent}=await import('../../../../lib/player-image-server');
      const result=await dispatchVerifiedImageIntent(playerId,{kind:'admin',userId:actor.userId,discordId:actor.discordId},parsed.value);
      return reply(result,imageIntentHttpStatus(result));
    }catch{return reply({error:'Не вдалося завершити запит. Перевірте стан зображення.',status:'uncertain'},503);}
    finally{release();}
  });
  return privateResponse(response);
}
