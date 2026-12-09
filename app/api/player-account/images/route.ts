import { NextRequest, NextResponse } from 'next/server';
import { imageIntentBoundary,readImageIntentCommand,imageIntentHttpStatus } from '../../../../lib/player-image-intent-http';
import { checkPlayerOwnershipForRequest } from '../../../../lib/player-account-ownership-server';
import { playerCabinetEnabled } from '../../../../lib/player-cabinet-interseason.mjs';
import { ADMIN_CUTOVER_IMPLEMENTED, imageWriteSwitches, validImagePlayerId } from '../../../../lib/player-image-adapters.mjs';
import { acquirePlayerImageRequest } from '../../../../lib/player-image-admission.mjs';
import { markPrivateSessionResponse } from '../../../../lib/player-session-policy';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
// The shared source-controlled cutover fence remains false.

export async function POST(request:NextRequest) {
  const reply=(body:Record<string,unknown>,status:number,access?:Awaited<ReturnType<typeof checkPlayerOwnershipForRequest>>)=>{
    const response=NextResponse.json(body,{status});
    access?.applyAuthCookies(response);
    markPrivateSessionResponse(response.headers);
    response.headers.set('X-Content-Type-Options','nosniff');
    return response;
  };
  if(!imageWriteSwitches(process.env,ADMIN_CUTOVER_IMPLEMENTED) || !playerCabinetEnabled(process.env)) return reply({error:'Недоступно'},404);
  const gate=imageIntentBoundary(request,process.env);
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
    const parsed=await readImageIntentCommand(request);
    if(!parsed.ok)return reply({error:parsed.error},parsed.status,access);
    const {dispatchVerifiedImageIntent}=await import('../../../../lib/player-image-server');
    const result=await dispatchVerifiedImageIntent(playerId,{kind:'player',userId:access.authUserId,discordId:access.verifiedDiscordId},parsed.value);
    return reply(result,imageIntentHttpStatus(result),access);
  } catch {
    return reply({error:'Не вдалося завершити запит. Перевірте стан зображення.',status:'uncertain'},503,access);
  } finally { release(); }
}
