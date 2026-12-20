import {NextRequest,NextResponse} from 'next/server';
import {ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountForm,readAccountJson} from '../../../lib/player-account-request-policy';
import {createRequestSession} from '../../../lib/player-session-server';
import {getDiscordProviderId} from '../../../lib/discord-identity-provider-id';
import {createImageAdmission} from '../../../lib/player-image-admission.mjs';
import {imageSignature,MAX_IMAGE_BYTES,MAX_IMAGE_PIXELS} from '../../../lib/player-image-operation.mjs';
import {optimizePlayerImage} from '../../../lib/player-image-adapters.mjs';
import {planOfficialCommand} from '../../../lib/universal-official-stage.mjs';
import {parseUniversalRequest,proposalFromReceipt,REQUEST_MAX_BODY,submissionsEnabled,validEvidenceBytes} from '../../../lib/universal-requests.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers});
const admission=createImageAdmission();
export async function POST(request:NextRequest):Promise<NextResponse>{
 if(!submissionsEnabled(process.env))return reply(404,{error:'Недоступно'});
 const multipart=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='multipart/form-data';
 const gate=checkAccountPost(request,process.env,multipart?'multipart/form-data':'application/json',multipart?REQUEST_MAX_BODY:ACCOUNT_JSON_MAX_BYTES);
 if(!gate.ok)return reply(gate.status,{error:gate.error});
 const session=createRequestSession(request);
 if(!session)return reply(401,{error:'Потрібна авторизація'});
 let res:NextResponse;
 try{res=await handle();}catch{res=reply(503,{error:'Операцію не підтверджено. Оновіть дані та перевірте фактичний стан.'});}
 session.applyAuthCookies(res);return res;
 async function handle(){
  const {data,error}=await session!.client.auth.getUser();
  const identities=data.user?.identities?.filter(i=>i.provider==='discord')??[];
  const discord=identities.length===1?getDiscordProviderId(identities[0]):null;
  if(error||!data.user?.id||!discord)return reply(403,{error:'Потрібна авторизація через Discord'});
  const actor={p_user:data.user.id,p_discord:discord};
  const {supabaseAdmin}=await import('../../../lib/supabase-admin');
  const failed=(e:{code?:string}|null)=>reply(e?.code==='42501'||e?.code==='PIL02'?403:409,{error:'Дія недоступна. Перевірте права, рахунок, вимогу скріншота та актуальний стан.'});
  if(multipart){
   const release=admission(actor.p_user);
   if(!release)return reply(429,{error:'Зачекайте завершення поточного подання.'});
   try{
    const parsed=await readAccountForm(request,REQUEST_MAX_BODY);
    if(!parsed.ok)return reply(parsed.status,{error:parsed.error});
    const form=parsed.value;
    if([...form.keys()].some(k=>!['command','file'].includes(k))||form.getAll('command').length!==1||form.getAll('file').length>1)return reply(400,{error:'Некоректна форма'});
    const raw=form.get('command');if(typeof raw!=='string'||raw.length>16000)return reply(400,{error:'Некоректна форма'});
    let cmd;try{cmd=parseUniversalRequest(JSON.parse(raw));}catch{return reply(400,{error:'Некоректна заявка'});}
    if(cmd?.op!=='submit')return reply(400,{error:'Некоректна заявка'});
    const permission=await supabaseAdmin.rpc('il_universal_requests_v1',{...actor,p_cmd:{...cmd,op:'submit_check'},p_evidence:null});
    if(permission.error||permission.data?.allowed!==true||typeof permission.data.required!=='boolean')return failed(permission.error);
    let evidence:string|null=null;
    const file=form.get('file');
    if(file===null&&permission.data.required)return reply(400,{error:'Скріншот обов’язковий'});
    if(file!==null){
     if(!(file instanceof File)||file.size<1||file.size>MAX_IMAGE_BYTES)return reply(400,{error:'Неприпустимий розмір скріншота'});
     const bytes=new Uint8Array(await file.arrayBuffer());
     if(!imageSignature(bytes,file.type))return reply(400,{error:'Некоректне зображення'});
     try{
      const sharp=(await import('sharp')).default;
      let optimized=await optimizePlayerImage(sharp,bytes,file.type,{width:1920,height:1920,quality:85,alphaQuality:90,effort:4,limitInputPixels:MAX_IMAGE_PIXELS,fit:'inside',withoutEnlargement:true});
      if(!validEvidenceBytes(optimized))optimized=await optimizePlayerImage(sharp,optimized,'image/webp',{width:1600,height:1600,quality:78,alphaQuality:90,effort:4,limitInputPixels:MAX_IMAGE_PIXELS,fit:'inside',withoutEnlargement:true});
      if(!validEvidenceBytes(optimized))return reply(400,{error:'Скріншот після оптимізації завеликий. Обріжте зайві ділянки та спробуйте ще раз.'});
      evidence=Buffer.from(optimized).toString('base64');
     }catch{return reply(400,{error:'Не вдалося обробити скріншот'});}
    }
    if(!submissionsEnabled(process.env))return reply(404,{error:'Недоступно'});
    const saved=await supabaseAdmin.rpc('il_universal_requests_v1',{...actor,p_cmd:cmd,p_evidence:evidence});
    if(saved.error||saved.data?.id!==cmd.id)return failed(saved.error);
    return reply(200,{result:saved.data});
   }finally{release();}
  }
  const json=await readAccountJson(request);
  if(!json.ok)return reply(json.status,{error:json.error});
  const cmd=parseUniversalRequest(json.value);
  if(!cmd||cmd.op==='submit')return reply(400,{error:'Некоректний запит'});
  if(cmd.op==='preview'||cmd.op==='approve'){
   const inspected=await supabaseAdmin.rpc('il_universal_requests_v1',{...actor,p_cmd:{op:'inspect',orgId:cmd.orgId,id:cmd.id},p_evidence:null});
   const row=inspected.data;
   if(inspected.error||!row||row.id!==cmd.id||row.orgId!==cmd.orgId||row.state!=='pending')return failed(inspected.error);
   const scope={p_org:cmd.orgId,p_t:row.tournamentId,p_s:row.stageId,...actor};
   const snap=await supabaseAdmin.rpc('il_universal_stage_read_v1',{...scope,p_command:null});
   if(snap.error||!snap.data)return failed(snap.error);
   const revision=snap.data.tournamentRevision,stageRevision=snap.data.revision;
   if(cmd.op==='approve'&&(cmd.revision!==revision||cmd.stageRevision!==stageRevision))return failed(null);
   const req=proposalFromReceipt(row,cmd,revision,stageRevision);
   if(!req)return failed(null);
   let plan;try{plan=planOfficialCommand(snap.data,req);}catch{return failed(null);}
   if(cmd.op==='preview')return reply(200,{result:{revision,stageRevision,changes:plan.changes.map(c=>({key:c.before.key,before:c.before.status,after:c.after.status}))}});
   if(!submissionsEnabled(process.env))return reply(404,{error:'Недоступно'});
   const saved=await supabaseAdmin.rpc('il_universal_request_approve_v1',{...actor,p_org:cmd.orgId,p_id:cmd.id,p_expected:revision,p_command:req.command,p_changes:plan.changes});
   if(saved.error||saved.data?.id!==cmd.id||saved.data?.state!=='approved')return failed(saved.error);
   return reply(200,{result:saved.data});
  }
  if(!submissionsEnabled(process.env))return reply(404,{error:'Недоступно'});
  const value=await supabaseAdmin.rpc('il_universal_requests_v1',{...actor,p_cmd:cmd,p_evidence:null});
  if(value.error||!value.data)return failed(value.error);
  if(cmd.op==='player_evidence'||cmd.op==='admin_evidence'){
   if(value.data.id!==cmd.id||typeof value.data.evidence!=='string'||value.data.evidence.length>710000)return failed(null);
   const bytes=Buffer.from(value.data.evidence,'base64');
   if(!validEvidenceBytes(bytes))return failed(null);
   return new NextResponse(new Uint8Array(bytes).buffer,{status:200,headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'inline; filename="evidence.webp"'}});
  }
  if(cmd.op==='cabinet_organizations'){
   const items=value.data.items;
   if(!Array.isArray(items)||items.some((o)=>!o||typeof o.orgId!=='string'||typeof o.organization!=='string'||typeof o.hasMatches!=='boolean'||typeof o.hasHistory!=='boolean'||!Array.isArray(o.tournaments)||o.tournaments.some((t:unknown)=>!t||typeof t!=='object'||!('tournamentId' in t)||typeof t.tournamentId!=='string'||!('tournament' in t)||typeof t.tournament!=='string'||!('hasMatches' in t)||typeof t.hasMatches!=='boolean'||!('hasHistory' in t)||typeof t.hasHistory!=='boolean')))return failed(null);
   return reply(200,{result:{items}});
  }
  if(cmd.op==='cabinet_matches'||cmd.op==='cabinet_history'){
   const {items,more}=value.data;
   if(!Array.isArray(items)||items.length>25||typeof more!=='boolean')return failed(null);
   if(cmd.op==='cabinet_history'){
    if(items.some(r=>!r||r.orgId!==cmd.orgId||r.authorPlayer!==cmd.playerId))return failed(null);
    return reply(200,{result:{items,more}});
   }
   const ids=new Set<string>();
   const gameIds=new Set<string>();
   for(const group of items){
    if(!group||group.orgId!==cmd.orgId||(cmd.tournamentId!==null&&group.tournamentId!==cmd.tournamentId)||typeof group.tieId!=='string'||!Array.isArray(group.games)||group.games.length<1||group.games.length>5)return failed(null);
    for(const g of group.games){
     if(!g||g.orgId!==group.orgId||g.tournamentId!==group.tournamentId||g.stageId!==group.stageId||(g.playerA!==cmd.playerId&&g.playerB!==cmd.playerId)||typeof g.playerA!=='string'||typeof g.playerB!=='string'||typeof g.gameId!=='string'||gameIds.has(g.gameId))return failed(null);
     ids.add(g.playerA);ids.add(g.playerB);gameIds.add(g.gameId);
    }
   }
   const emblems:Record<string,string>=Object.create(null);
   if(ids.size){
    // Only public emblem paths for participants of the authorized page.
    const {data:rows,error:emblemError}=await supabaseAdmin.from('player_emblems').select('player_id, image_path').in('player_id',[...ids]);
    if(!emblemError)for(const row of rows??[])if(ids.has(row.player_id)&&row.image_path){
     const {data:publicUrlData}=supabaseAdmin.storage.from('player-emblems').getPublicUrl(row.image_path);
     if(publicUrlData.publicUrl)emblems[row.player_id]=publicUrlData.publicUrl;
    }
   }
   return reply(200,{result:{items,more,emblems}});
  }
  if(cmd.op==='matches'||cmd.op==='history'||cmd.op==='queue'){
   if(!Array.isArray(value.data.items)||value.data.items.length>26||value.data.items.some((x:unknown)=>!x))return failed(null);
   return reply(200,{result:{items:value.data.items.slice(0,25),more:value.data.items.length>25}});
  }
  return reply(200,{result:value.data});
 }
}
