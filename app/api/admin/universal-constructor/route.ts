import {NextRequest,NextResponse} from 'next/server';
import {adminAccessMode,adminRequestOriginAllowed} from '../../../../lib/admin-access-policy';
import {adminPasswordMatches} from '../../../../lib/admin-password-server';
import {withPlayerAccountAdminDiscordGuard} from '../../../../lib/player-account-admin-access-server';
import {constructorPublicationEnabled,prepareUniversalConstructor} from '../../../../lib/universal-constructor.mjs';
import {players} from '../../../../data/players';
import {mergePlayerDirectory} from '../../../../lib/player-directory';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const max=32768;
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const enabled=()=>constructorPublicationEnabled(process.env)&&adminAccessMode(process.env)==='required';
async function boundedJson(request:Request):Promise<unknown>{
  const size=request.headers.get('content-length');
  if(size!==null&&(!/^\d+$/.test(size)||Number(size)>max))throw new Error();
  const reader=request.body?.getReader();if(!reader)throw new Error();
  const decoder=new TextDecoder('utf-8',{fatal:true});let result='',bytes=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw new Error();}result+=decoder.decode(value,{stream:true});}
    return JSON.parse(result+decoder.decode());
  }finally{reader.releaseLock();}
}
export async function POST(request:NextRequest):Promise<NextResponse>{
  if(!enabled())return reply(404,{error:'Недоступно'});
  if(!adminRequestOriginAllowed(request))return reply(403,{error:'Недозволене джерело'});
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Очікується JSON'});
  return withPlayerAccountAdminDiscordGuard(request,async actor=>{
    let raw:unknown;try{raw=await boundedJson(request);}catch{return reply(400,{error:'Некоректний запит'});}
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2||!Object.hasOwn(raw,'configuration')||!Object.hasOwn(raw,'password'))return reply(400,{error:'Некоректний запит'});
    const {password,configuration}=raw as Record<string,unknown>;
    if(!adminPasswordMatches(password,512))return reply(401,{error:'Невірний пароль'});
    const org=process.env.IRON_LEAGUE_UNIVERSAL_PILOT_ORG_ID!;
    let directory;
    try{directory=mergePlayerDirectory(players,await (await import('../../../../lib/dynamic-player-profiles-server')).listDynamicPlayers());}
    catch{return reply(503,{error:'Каталог недоступний'});}
    let plan;
    try{plan=prepareUniversalConstructor(configuration,org,directory.map(p=>p.id));}
    catch{return reply(400,{error:'Некоректна конфігурація'});}
    if(plan.configuration.technical===true)return reply(400,{error:'Технічний режим доступний лише в організації'});
    if(!enabled())return reply(404,{error:'Недоступно'});
    try{
      const {supabaseAdmin}=await import('../../../../lib/supabase-admin');
      const {data,error}=await supabaseAdmin.rpc('il_universal_publish_v1',{p_org:org,p_user:actor.userId,p_discord:actor.discordId,p_config:plan.configuration,p_stage:plan.stage});
      if(error||data!==plan.configuration.requestId)return reply(503,{error:'Публікацію не підтверджено'});
      return reply(201,{tournamentId:data});
    }catch{return reply(503,{error:'Публікацію не підтверджено'});}
  });
}
