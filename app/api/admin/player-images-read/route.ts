import { NextRequest, NextResponse } from 'next/server';
import { checkAccountPost, readAccountJson, ACCOUNT_JSON_MAX_BYTES } from '../../../../lib/player-account-request-policy';
import { withPlayerAccountAdminDiscordGuard } from '../../../../lib/player-account-admin-access-server';
import { adminPasswordMatches } from '../../../../lib/admin-password-server';
import { ADMIN_CUTOVER_IMPLEMENTED } from '../../../../lib/player-image-adapters.mjs';
import { ADMIN_IMAGE_API_IMPLEMENTED, adminImageWriteEnabled, decodeAdminImagePassword } from '../../../../lib/player-image-admin-policy.mjs';
import { parseAdminImageReadQuery, emptyAdminImageReadBody } from '../../../../lib/player-image-admin-read.mjs';
import { acquirePlayerImageRequest } from '../../../../lib/player-image-admission.mjs';
import {recoveryEnabled} from '../../../../lib/player-image-recovery-server';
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

// POST transport for a read-only operation: reuse the canonical Origin/body boundary.
export async function POST(request:NextRequest){
  const shared=adminImageWriteEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED);
  if(!shared&&!recoveryEnabled(process.env))return reply({error:'Недоступно'},404);
  const gate=checkAccountPost(request,process.env,'application/json',ACCOUNT_JSON_MAX_BYTES);
  if(!gate.ok)return reply({error:gate.error},gate.status);
  const query=parseAdminImageReadQuery(request.nextUrl.searchParams);
  if(!query)return reply({error:'Некоректний запит'},400);
  const response=await withPlayerAccountAdminDiscordGuard(request,async actor=>{
    if(!adminPasswordMatches(decodeAdminImagePassword(request.headers.get('x-admin-password-encoded')),1024))return reply({error:'Невірний пароль адміністратора'},401);
    const release=acquirePlayerImageRequest(actor.userId);
    if(!release)return reply({error:'Зачекайте завершення поточного запиту'},429);
    try{
      const body=await readAccountJson(request);
      if(!body.ok)return reply({error:body.error},body.status);
      if(!emptyAdminImageReadBody(body.value))return reply({error:'Некоректний запит'},400);
      if(query.view==='catalog'){
        const {loadVerifiedAdminImageCatalog}=await import('../../../../lib/player-image-admin-catalog-server');
        const catalog=await loadVerifiedAdminImageCatalog();
        return catalog.kind==='ready'?reply(catalog,200):reply({error:'Не вдалося перевірити каталог'},503);
      }
      const {resolveAdminImageTarget}=await import('../../../../lib/player-image-admin-target-server');
      const target=await resolveAdminImageTarget(query.playerId);
      if(target==='unknown')return reply({error:'Невідомий профіль'},404);
      if(target==='unavailable')return reply({error:'Не вдалося однозначно перевірити профіль'},503);
      const {loadAuthorizedImageInventory}=await import('../../../../lib/player-image-inventory-server');
      const images=await loadAuthorizedImageInventory(query.playerId,shared);
      return images.kind==='ready'?reply({kind:'ready',playerId:query.playerId,images},200):reply({error:'Не вдалося перевірити зображення'},503);
    }catch{return reply({error:'Не вдалося отримати дані'},503);}
    finally{release();}
  });
  return privateResponse(response);
}
