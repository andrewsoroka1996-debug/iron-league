import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountForm,readAccountJson} from '../../../../lib/player-account-request-policy';
import {checkPlayerOwnershipForRequest} from '../../../../lib/player-account-ownership-server';
import {RESULT_V2_MAX_BODY,parseResultV2Form} from '../../../../lib/player-result-request-v2.mjs';
import {parseOwnerResultCommand,resultPlayerId} from '../../../../lib/player-result-v2-contract.mjs';
import {resultV2Enabled} from '../../../../lib/player-result-v2-gate';
import {createImageAdmission} from '../../../../lib/player-image-admission.mjs';
import {markPrivateSessionResponse} from '../../../../lib/player-session-policy';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const acquire=createImageAdmission();
function reply(body:Record<string,unknown>,status:number,access?:Awaited<ReturnType<typeof checkPlayerOwnershipForRequest>>){
 const response=NextResponse.json(body,{status});access?.applyAuthCookies(response);markPrivateSessionResponse(response.headers);response.headers.set('X-Content-Type-Options','nosniff');return response;
}
// Retire the test-only GET/history and legacy multipart writer. No fallback to old RPCs.
export async function GET(){return reply({error:'Недоступно'},404);}
export async function POST(request:NextRequest){
 if(!resultV2Enabled(process.env))return reply({error:'Недоступно'},404);
 const multipart=request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()==='multipart/form-data';
 const gate=checkAccountPost(request,process.env,multipart?'multipart/form-data':'application/json',multipart?RESULT_V2_MAX_BODY:ACCOUNT_JSON_MAX_BYTES,true);
 if(!gate.ok)return reply({error:gate.error},gate.status);
 const query=request.nextUrl.searchParams,playerId=query.get('playerId');
 if([...query.keys()].length!==1||!resultPlayerId(playerId))return reply({error:'Некоректний профіль'},400);
 const access=await checkPlayerOwnershipForRequest(request,playerId);
 if(access.decision!=='owner')return reply({error:'Немає доступу'},access.decision==='disabled'||access.decision==='invalid_profile'?404:access.decision==='unauthenticated'?401:access.decision==='unavailable'?503:403,access);
 if(!access.authUserId||!access.verifiedDiscordId)return reply({error:'Не вдалося перевірити сесію'},503,access);
 const release=acquire(access.authUserId);if(!release)return reply({error:'Зачекайте завершення поточного запиту'},429,access);
 try{
  const actor={playerId,userId:access.authUserId,discordId:access.verifiedDiscordId};
  if(multipart){
   const parsed=await readAccountForm(request,RESULT_V2_MAX_BODY);if(!parsed.ok)return reply({error:parsed.error},parsed.status,access);
   const input=await parseResultV2Form(parsed.value);if(!input)return reply({status:'invalid',error:'Некоректний результат або доказ'},400,access);
   const {dispatchOwnerResultV2}=await import('../../../../lib/player-result-v2-server');
   const result=await dispatchOwnerResultV2(actor,{mode:'submit',...input});
   return reply(result,result.status==='invalid'?400:result.status==='uncertain'||result.status==='unavailable'?503:200,access);
  }
  const parsed=await readAccountJson(request);if(!parsed.ok)return reply({error:parsed.error},parsed.status,access);
  const command=parseOwnerResultCommand(parsed.value);if(!command)return reply({status:'invalid'},400,access);
  const {dispatchOwnerResultV2}=await import('../../../../lib/player-result-v2-server');
  const result=await dispatchOwnerResultV2(actor,command);
  return reply(result,result.status==='invalid'?400:result.status==='uncertain'||result.status==='unavailable'?503:200,access);
 }catch{return reply({status:'uncertain',error:'Не вдалося підтвердити запит. Перевірте фактичний стан.'},503,access);}finally{release();}
}
