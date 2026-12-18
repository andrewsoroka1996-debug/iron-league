import {NextRequest,NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {adminAccessMode,adminRequestOriginAllowed} from '../../../lib/admin-access-policy';
import {adminPasswordMatches} from '../../../lib/admin-password-server';
import {adminDiscordIdentityAllowed} from '../../../lib/player-account-admin-access-policy';
import {createRequestSession} from '../../../lib/player-session-server';
import {getDiscordProviderId} from '../../../lib/discord-identity-provider-id';
import {orgEnabled,orgPublishEnabled,orgTechnicalEnabled,parseOrganizationCommand,platformMutation} from '../../../lib/universal-organization.mjs';
import {prepareUniversalConstructor} from '../../../lib/universal-constructor.mjs';
import {players} from '../../../data/players';
import {mergePlayerDirectory} from '../../../lib/player-directory';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const max=32768;
async function boundedJson(request:Request):Promise<unknown>{
  const size=request.headers.get('content-length');
  if(size!==null&&(!/^\d+$/.test(size)||Number(size)>max))throw new Error();
  const reader=request.body?.getReader();if(!reader)throw new Error();
  const decoder=new TextDecoder('utf-8',{fatal:true});let result='',bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw new Error();}result+=decoder.decode(value,{stream:true});}
    return JSON.parse(result+decoder.decode());
  }finally{reader.releaseLock();}
}
async function catalog(){
  return mergePlayerDirectory(players,await (await import('../../../lib/dynamic-player-profiles-server')).listDynamicPlayers()).map(({id,nickname})=>({id,nickname}));
}
export async function POST(request:NextRequest):Promise<NextResponse>{
 if(!orgEnabled(process.env))return reply(404,{error:'Недоступно'});
 if(!adminRequestOriginAllowed(request))return reply(403,{error:'Недозволене джерело'});
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Очікується JSON'});
 const session=createRequestSession(request);if(!session)return reply(403,{error:'Потрібна авторизація'});
 let result:NextResponse;
 try{result=await handle();}
 catch{result=reply(503,{error:'Операцію не підтверджено. Оновіть дані перед повторною дією.'});}
 session.applyAuthCookies(result);return result;
 async function handle(){
  const {data,error}=await session!.client.auth.getUser();
  const identities=data.user?.identities?.filter(i=>i.provider==='discord')??[];
  const discord=identities.length===1?getDiscordProviderId(identities[0]):null;
  if(error||!data.user?.id||!discord)return reply(403,{error:'Потрібна авторизація через Discord'});
  const actor={p_user:data.user.id,p_discord:discord};
  let raw:unknown;try{raw=await boundedJson(request);}catch{return reply(400,{error:'Некоректний запит'});}
  const cmd=parseOrganizationCommand(raw);if(!cmd)return reply(400,{error:'Некоректний запит'});
  // Only platform commands use the old global factors; partners never need that password.
  if('password' in cmd){
   if(!platformMutation(cmd.op)||adminAccessMode(process.env)!=='required'||
    !adminDiscordIdentityAllowed(discord,process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)||!adminPasswordMatches(cmd.password,512))
    return reply(403,{error:'Недостатньо прав або невірний пароль'});
  }
  if((cmd.op==='publish'||cmd.op==='append')&&!orgPublishEnabled(process.env))return reply(404,{error:'Публікація вимкнена'});
  if(!orgEnabled(process.env))return reply(404,{error:'Недоступно'});
  const {supabaseAdmin}=await import('../../../lib/supabase-admin');
  const manage=(command:object)=>supabaseAdmin.rpc('il_universal_manage_v1',{...actor,p_cmd:command});
  const failed=(e:{code?:string}|null)=>reply(e?.code==='42501'?403:409,{error:'Операцію не підтверджено. Перевірте права та оновіть дані.'});
  if(cmd.op==='publish'||cmd.op==='append'){
   // Authorize catalog access before building a potentially large schedule.
   const scope=await manage(cmd.op==='append'?{op:'context',orgId:cmd.orgId,tournamentId:cmd.tournamentId}:{op:'detail',orgId:cmd.orgId});
   if(scope.error||!scope.data)return failed(scope.error);
   if(cmd.op==='publish'&&!['owner','admin'].includes(scope.data.role))return reply(403,{error:'Недостатньо прав'});
   const ids=(await catalog()).map(p=>p.id);
   let plan;
   try{
    if(cmd.op==='append'){
     const ctx=scope.data as {id:string;title:string;status:string;entries:Record<string,string>;stages:{id:string;status:string;playerIds:string[]}[]};
     const sources=ctx.stages.filter(s=>cmd.sourceIds.includes(s.id)&&s.status==='completed');
     if(ctx.id!==cmd.tournamentId||ctx.status!=='published'||sources.length!==cmd.sourceIds.length)throw new Error();
     const eligible=cmd.sourceIds.length?ids.filter(id=>sources.some(s=>s.playerIds.includes(id))):ids;
     plan=prepareUniversalConstructor(cmd.configuration,cmd.orgId,eligible,{tournamentId:cmd.tournamentId,entryIds:ctx.entries,newId:randomUUID});
     if(plan.configuration.title!==ctx.title)throw new Error();
    }else plan=prepareUniversalConstructor(cmd.configuration,cmd.orgId,ids);
   }catch{return reply(400,{error:'Некоректна конфігурація або склад етапу'});}
   if(!orgPublishEnabled(process.env))return reply(404,{error:'Публікація вимкнена'});
   if(plan.configuration.technical===true&&!orgTechnicalEnabled(process.env))return reply(404,{error:'Технічні турніри вимкнені'});
   const args={...actor,p_org:cmd.orgId,p_config:plan.configuration,p_stage:plan.stage};
   const res=cmd.op==='append'?await supabaseAdmin.rpc('il_universal_append_stage_v1',{...args,p_tournament:cmd.tournamentId,p_expected:cmd.revision,p_sources:cmd.sourceIds}):
    await supabaseAdmin.rpc(plan.configuration.technical===true?'il_universal_publish_technical_v1':'il_universal_publish_v1',args);
   if(res.error||res.data!==plan.configuration.requestId)return failed(res.error);
   return reply(201,{tournamentId:cmd.op==='append'?cmd.tournamentId:res.data,stageId:cmd.op==='append'?res.data:null,requestId:res.data});
  }
  // Do not send passwords, browser identities or arbitrary keys to SQL.
  const command:Record<string,unknown>={...cmd};delete command.password;
  if(cmd.op==='roster_set'){
   const scope=await manage({op:'detail',orgId:cmd.orgId});
   if(scope.error||!scope.data||!['owner','admin'].includes(scope.data.role))return failed(scope.error);
   if(!(await catalog()).some(p=>p.id===cmd.playerId))return reply(400,{error:'Гравця не знайдено'});
  }
  const res=await manage(command);
  if(res.error||!res.data)return failed(res.error);
  return reply(200,{result:res.data,...(cmd.op==='detail'?{catalog:await catalog()}: {})});
 }
}
