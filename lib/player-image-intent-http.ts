import {ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountForm,readAccountJson} from './player-account-request-policy';
import {IMAGE_MULTIPART_MAX_BYTES,parsePlayerImageForm} from './player-image-adapters.mjs';
import {intentUuid,parseIntentCommand} from './player-image-intent-command.mjs';
export function imageIntentBoundary(request:Request,env:Readonly<Record<string,string|undefined>>){
 const multipart=request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()==='multipart/form-data';
 return checkAccountPost(request,env,multipart?'multipart/form-data':'application/json',multipart?IMAGE_MULTIPART_MAX_BYTES:ACCOUNT_JSON_MAX_BYTES);
}
const invalid={ok:false as const,status:400,error:'Некоректна команда зображення'};
export async function readImageIntentCommand(request:Request){
 if(request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()==='multipart/form-data'){
  const parsed=await readAccountForm(request,IMAGE_MULTIPART_MAX_BYTES);if(!parsed.ok)return parsed;
  const id=parsed.value.get('intentId');if(parsed.value.getAll('intentId').length!==1||!intentUuid(id))return invalid;
  parsed.value.delete('intentId');const input=await parsePlayerImageForm(parsed.value);if(!input)return invalid;
  return {ok:true as const,value:{...input,mode:'consume' as const,intentId:id}};
 }
 const parsed=await readAccountJson(request);if(!parsed.ok)return parsed;
 const command=parseIntentCommand(parsed.value);return command?{ok:true as const,value:command}:invalid;
}
export function imageIntentHttpStatus(result:{status:string}){
 return result.status==='invalid'?400:result.status==='uncertain'||result.status==='unavailable'?503:200;
}
