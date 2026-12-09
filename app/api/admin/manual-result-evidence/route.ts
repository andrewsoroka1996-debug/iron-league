import {NextRequest,NextResponse} from 'next/server';
import {adminPasswordMatches} from '../../../../lib/admin-password-server';
import {ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountJson,readAccountForm} from '../../../../lib/player-account-request-policy';
import {withPlayerAccountAdminDiscordGuard} from '../../../../lib/player-account-admin-access-server';
import {manualResultEvidenceEnabled} from '../../../../lib/manual-result-evidence-gate';
import {parseResultTargetKey,resultUuid} from '../../../../lib/player-result-v2-contract.mjs';
import {parseManualEvidenceDraft} from '../../../../lib/manual-result-evidence.mjs';
import {RESULT_V2_MAX_BODY} from '../../../../lib/player-result-request-v2.mjs';
import {MAX_IMAGE_BYTES,imageSignature} from '../../../../lib/player-image-operation.mjs';
import {decodeAdminImagePassword} from '../../../../lib/player-image-admin-policy.mjs';
import {createImageAdmission} from '../../../../lib/player-image-admission.mjs';
import {markPrivateSessionResponse} from '../../../../lib/player-session-policy';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const revalidate=0;
const acquire=createImageAdmission();
function reply(body:Record<string,unknown>,status:number){const response=NextResponse.json(body,{status});markPrivateSessionResponse(response.headers);response.headers.set('X-Content-Type-Options','nosniff');return response;}
export async function POST(request:NextRequest){
 if(!manualResultEvidenceEnabled(process.env))return reply({error:'Недоступно'},404);
 const multipart=request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()==='multipart/form-data';
 const gate=checkAccountPost(request,process.env,multipart?'multipart/form-data':'application/json',multipart?RESULT_V2_MAX_BODY:ACCOUNT_JSON_MAX_BYTES,true);
 if(!gate.ok)return reply({error:gate.error},gate.status);
 if(request.nextUrl.pathname!=='/api/admin/manual-result-evidence'||request.nextUrl.search)return reply({error:'Некоректний запит'},400);
 return withPlayerAccountAdminDiscordGuard(request,async actor=>{
  if(!adminPasswordMatches(decodeAdminImagePassword(request.headers.get('x-admin-password-encoded')),512))return reply({error:'Невірний пароль адміністратора'},401);
  const release=acquire(actor.userId);if(!release)return reply({error:'Зачекайте завершення поточного запиту'},429);
  try{
   if(multipart){
    const parsed=await readAccountForm(request,RESULT_V2_MAX_BODY);if(!parsed.ok)return reply({error:parsed.error},parsed.status);
    const f=parsed.value;
    if([...f.keys()].length!==2||f.getAll('draft').length!==1||f.getAll('file').length!==1)return reply({status:'invalid'},400);
    const raw=f.get('draft'),file=f.get('file');
    if(typeof raw!=='string'||raw.length>2048||!file||typeof file==='string'||file.size<1||file.size>MAX_IMAGE_BYTES||!['image/png','image/jpeg','image/webp'].includes(file.type))return reply({status:'invalid'},400);
    let draft;try{draft=parseManualEvidenceDraft(JSON.parse(raw));}catch{return reply({status:'invalid'},400);}if(!draft)return reply({status:'invalid'},400);
    const bytes=new Uint8Array(await file.arrayBuffer());if(!imageSignature(bytes,file.type))return reply({status:'invalid'},400);
    const {manualResultEvidenceAttach}=await import('../../../../lib/manual-result-evidence-server');
    const result=await manualResultEvidenceAttach(actor,draft,bytes,file.type);
    return reply(result,result.status==='ready'?200:result.status==='invalid'?400:result.status==='disabled'?404:503);
   }
   const parsed=await readAccountJson(request);if(!parsed.ok)return reply({error:parsed.error},parsed.status);
   const command=parsed.value;
   if(!command||typeof command!=='object'||Array.isArray(command))return reply({status:'invalid'},400);
   const c=command as Record<string,unknown>;
   if(c.mode==='list'&&Object.keys(c).length===4&&(c.scope==='season'||c.scope==='interseason')&&typeof c.query==='string'&&c.query.length<=100&&(c.after===null||typeof c.after==='string'&&parseResultTargetKey(c.after)?.kind===c.scope)){
    const {manualResultEvidenceList}=await import('../../../../lib/manual-result-evidence-server');
    const result=await manualResultEvidenceList(actor,c.scope,c.query,c.after);return reply(result,result.status==='list'?200:503);
   }
   if(Object.keys(c).length!==2)return reply({status:'invalid'},400);
   if(c.mode==='snapshot'&&typeof c.key==='string'&&parseResultTargetKey(c.key)){
    const {manualResultEvidenceSnapshot}=await import('../../../../lib/manual-result-evidence-server');
    const result=await manualResultEvidenceSnapshot(actor,c.key);return reply(result,result.status==='snapshot'?200:503);
   }
   if(c.mode==='inspect'&&typeof c.id==='string'&&resultUuid(c.id)){
    const {manualResultEvidenceInspect}=await import('../../../../lib/manual-result-evidence-server');
    const result=await manualResultEvidenceInspect(actor,c.id);return reply(result,result.status==='receipt'?200:503);
   }
   return reply({status:'invalid'},400);
  }catch{return reply({status:'uncertain',error:'Не вдалося підтвердити запит. Не повторюйте завантаження без перевірки стану.'},503);}finally{release();}
 });
}
