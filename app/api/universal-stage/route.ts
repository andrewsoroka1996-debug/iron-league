import {NextRequest,NextResponse} from 'next/server';
import {adminRequestOriginAllowed} from '../../../lib/admin-access-policy';
import {createRequestSession} from '../../../lib/player-session-server';
import {getDiscordProviderId} from '../../../lib/discord-identity-provider-id';
import {officialStageEnabled,parseOfficialRequest,officialStageView,planOfficialCommand} from '../../../lib/universal-official-stage.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
const max=32768;
async function boundedJson(request:Request):Promise<unknown>{
 const size=request.headers.get('content-length');if(size!==null&&(!/^\d+$/.test(size)||Number(size)>max))throw new Error();
 const reader=request.body?.getReader();if(!reader)throw new Error();
 const decoder=new TextDecoder('utf-8',{fatal:true});let text='',bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw new Error();}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest):Promise<NextResponse>{
 if(!officialStageEnabled(process.env))return reply(404,{error:'Недоступно'});
 if(!adminRequestOriginAllowed(request))return reply(403,{error:'Недозволене джерело'});
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'Очікується JSON'});
 const session=createRequestSession(request);if(!session)return reply(403,{error:'Потрібна авторизація'});
 let result:NextResponse;
 try{result=await handle();}catch{result=reply(503,{error:'Операцію не підтверджено. Оновіть стан перед повторною дією.'});}
 session.applyAuthCookies(result);return result;
 async function handle(){
  const {data,error}=await session!.client.auth.getUser();
  const identities=data.user?.identities?.filter(i=>i.provider==='discord')??[];
  const discord=identities.length===1?getDiscordProviderId(identities[0]):null;
  if(error||!data.user?.id||!discord)return reply(403,{error:'Потрібна авторизація через Discord'});
  let raw:unknown;try{raw=await boundedJson(request);}catch{return reply(400,{error:'Некоректний запит'});}
  const req=parseOfficialRequest(raw);if(!req)return reply(400,{error:'Некоректний запит'});
  if(!officialStageEnabled(process.env))return reply(404,{error:'Недоступно'});
  const {supabaseAdmin}=await import('../../../lib/supabase-admin');
  const args={p_org:req.orgId,p_t:req.tournamentId,p_s:req.stageId,p_user:data.user.id,p_discord:discord};
  const res=await supabaseAdmin.rpc('il_universal_stage_read_v1',{...args,p_command:req.op==='read'?null:req.command});
  const denied=(e:{code?:string}|null)=>reply(e?.code==='42501'?403:409,{error:'Операцію не підтверджено. Перевірте права, стан матчу та оновіть дані.'});
  if(res.error||!res.data)return denied(res.error);
  if(res.data.receipt===true&&req.op!=='read')return reply(200,{receipt:res.data});
  if(req.op==='read')return reply(200,{view:officialStageView(res.data,req,req.page)});
  let plan;try{plan=planOfficialCommand(res.data,req);}catch(e){
   const code=e instanceof Error?e.message:'INVALID';
   const messages:Record<string,string>={MANUAL_ORDER_REQUIRED:'Визначте порядок гравців з однаковими показниками.',DOWNSTREAM_OFFICIAL:'Наступний матч вже має офіційний результат.',STALE:'Стан змінився. Оновіть дані.',STAGE_INCOMPLETE:'Не всі матчі завершені.',TOURNAMENT_INCOMPLETE:'Не всі етапи завершені.',RESTORE_SERIES_CHANGED:'Стан серії змінився після скасування.'};
   return reply(409,{error:messages[code]??'Дія недоступна для поточного стану матчу або етапу.'});
  }
  if(req.op==='preview')return reply(200,{preview:{changes:plan.changes.map(x=>({key:x.before.key,before:x.before.status,after:x.after.status,entryA:x.after.entryA,entryB:x.after.entryB,winner:x.after.winner,games:x.after.games.map(g=>({number:g.number,result:g.result}))})),finalSummary:plan.finalSummary,completeTournament:plan.completeTournament}});
  if(!officialStageEnabled(process.env))return reply(404,{error:'Недоступно'});
  const saved=await supabaseAdmin.rpc('il_universal_stage_apply_v1',{...args,p_expected:req.tournamentRevision,p_command:req.command,p_changes:plan.changes,p_summary:plan.finalSummary});
  if(saved.error||saved.data?.receipt!==true)return denied(saved.error);
  return reply(200,{receipt:saved.data});
 }
}
