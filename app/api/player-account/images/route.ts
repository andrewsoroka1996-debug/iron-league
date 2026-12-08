import { NextRequest, NextResponse } from 'next/server';
import { checkAccountPost, readAccountForm } from '../../../../lib/player-account-request-policy';
import { checkPlayerOwnershipForRequest } from '../../../../lib/player-account-ownership-server';
import { playerCabinetEnabled } from '../../../../lib/player-cabinet-interseason.mjs';
import { IMAGE_MULTIPART_MAX_BYTES, imageWriteSwitches, parsePlayerImageForm, validImagePlayerId } from '../../../../lib/player-image-adapters.mjs';
import { acquirePlayerImageRequest } from '../../../../lib/player-image-admission.mjs';
import { markPrivateSessionResponse } from '../../../../lib/player-session-policy';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
// Must remain false until the legacy admin writer has been replaced and recovery is ready.
// No environment variable can override this source-controlled cutover fence in 6F2B.
const ADMIN_CUTOVER_IMPLEMENTED=false;

export async function POST(request:NextRequest) {
  const reply=(body:Record<string,unknown>,status:number,access?:Awaited<ReturnType<typeof checkPlayerOwnershipForRequest>>)=>{
    const response=NextResponse.json(body,{status});
    access?.applyAuthCookies(response);
    markPrivateSessionResponse(response.headers);
    response.headers.set('X-Content-Type-Options','nosniff');
    return response;
  };
  if(!imageWriteSwitches(process.env,ADMIN_CUTOVER_IMPLEMENTED) || !playerCabinetEnabled(process.env)) return reply({error:'Недоступно'},404);
  const gate=checkAccountPost(request,process.env,'multipart/form-data',IMAGE_MULTIPART_MAX_BYTES);
  if(!gate.ok) return reply({error:gate.error},gate.status);
  const query=request.nextUrl.searchParams;
  const playerId=query.get('playerId');
  if([...query.keys()].length!==1 || !validImagePlayerId(playerId)) return reply({error:'Некоректний профіль'},400);
  const access=await checkPlayerOwnershipForRequest(request,playerId);
  if(access.decision!=='owner') {
    const status=access.decision==='disabled'||access.decision==='invalid_profile'?404:access.decision==='unauthenticated'?401:access.decision==='unavailable'?503:403;
    return reply({error:'Немає доступу до зміни зображень'},status,access);
  }
  if(!access.authUserId || !access.verifiedDiscordId) return reply({error:'Не вдалося перевірити сесію'},503,access);
  const release=acquirePlayerImageRequest(access.authUserId);
  if(!release) return reply({error:'Зачекайте завершення поточного запиту'},429,access);
  try {
    const parsed=await readAccountForm(request,IMAGE_MULTIPART_MAX_BYTES);
    if(!parsed.ok) return reply({error:parsed.error},parsed.status,access);
    const input=await parsePlayerImageForm(parsed.value);
    if(!input) return reply({error:'Некоректне зображення або дія'},400,access);
    const {mutateVerifiedPlayerImage}=await import('../../../../lib/player-image-server');
    const result=await mutateVerifiedPlayerImage({...input,playerId,actor:{kind:'player',userId:access.authUserId,discordId:access.verifiedDiscordId}});
    if(result.status==='committed') return reply({success:true,status:result.status},200,access);
    if(result.status==='invalid') return reply({error:'Некоректне зображення або дія'},400,access);
    if(result.status==='aborted') return reply({error:'Зміну не збережено',status:'aborted'},409,access);
    return reply({error:'Стан операції потребує перевірки. Не повторюйте завантаження.',status:'uncertain',operationId:result.operationId},503,access);
  } catch {
    return reply({error:'Не вдалося завершити запит. Перевірте стан зображення.',status:'uncertain'},503,access);
  } finally { release(); }
}
