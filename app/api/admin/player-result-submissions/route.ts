import {NextRequest,NextResponse} from 'next/server';
import {adminPasswordMatches} from '../../../../lib/admin-password-server';
import {ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountJson} from '../../../../lib/player-account-request-policy';
import {withPlayerAccountAdminDiscordGuard} from '../../../../lib/player-account-admin-access-server';
import {resultV2Enabled} from '../../../../lib/player-result-v2-gate';
import {parseAdminResultCommand} from '../../../../lib/player-result-v2-contract.mjs';
import {decodeAdminImagePassword} from '../../../../lib/player-image-admin-policy.mjs';
import {createImageAdmission} from '../../../../lib/player-image-admission.mjs';
import {markPrivateSessionResponse} from '../../../../lib/player-session-policy';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const acquire=createImageAdmission();
function reply(body:Record<string,unknown>,status:number){const response=NextResponse.json(body,{status});markPrivateSessionResponse(response.headers);response.headers.set('X-Content-Type-Options','nosniff');return response;}
export async function POST(request:NextRequest){
 if(!resultV2Enabled(process.env))return reply({error:'Недоступно'},404);
 const gate=checkAccountPost(request,process.env,'application/json',ACCOUNT_JSON_MAX_BYTES,true);if(!gate.ok)return reply({error:gate.error},gate.status);
 if([...request.nextUrl.searchParams.keys()].length!==0)return reply({error:'Некоректний запит'},400);
 return withPlayerAccountAdminDiscordGuard(request,async actor=>{
  if(!adminPasswordMatches(decodeAdminImagePassword(request.headers.get('x-admin-password-encoded')),512))return reply({error:'Невірний пароль адміністратора'},401);
  const release=acquire(actor.userId);if(!release)return reply({error:'Зачекайте завершення поточного запиту'},429);
  try{
   const parsed=await readAccountJson(request);if(!parsed.ok)return reply({error:parsed.error},parsed.status);
   const command=parseAdminResultCommand(parsed.value);if(!command)return reply({status:'invalid'},400);
   const {dispatchAdminResultV2}=await import('../../../../lib/player-result-v2-server');
   const result=await dispatchAdminResultV2(actor,command);
   return reply(result,result.status==='invalid'?400:result.status==='conflict'?409:result.status==='uncertain'||result.status==='unavailable'?503:200);
  }catch{return reply({status:'uncertain',error:'Не вдалося підтвердити запит. Перевірте фактичний стан.'},503);}finally{release();}
 });
}
