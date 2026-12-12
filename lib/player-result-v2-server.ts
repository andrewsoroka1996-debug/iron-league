import 'server-only';
import sharp from 'sharp';
import {supabaseAdmin} from './supabase-admin';
import {createResultV2Adapters,optimizeResultEvidence,readResultV2Snapshot,readResultV2Receipt,submitResultV2,projectOwnResultReceipt,RESULT_EVIDENCE_BUCKET,type ResultActor,type ResultInput} from './player-result-request-v2.mjs';
import {parseResultTargetKey,resultUuid,resultPlayerId,type OwnerResultCommand,type AdminResultCommand} from './player-result-v2-contract.mjs';
import {resultTargetEnabled} from './player-result-v2-gate';
import {planOfficialInterseasonResult,OFFICIAL_DRAW_ERROR,type InterseasonResultSnapshot} from './interseason-result-plan.mjs';
import type {VerifiedAdminActor} from './player-account-admin-access-server';

const unavailable={status:'unavailable'} as const;
const invalid={status:'invalid'} as const;
const rpc=async(name:string,args:Record<string,unknown>)=>{
 const {data,error}=await supabaseAdmin.rpc(name,args);if(error)throw new Error('Result RPC unavailable');return data as unknown;
};
const deps=()=>createResultV2Adapters(supabaseAdmin,(bytes,mime)=>optimizeResultEvidence(sharp,bytes,mime));
const ownerScope=(actor:ResultActor)=>({p_scope:'player',p_player:actor.playerId,p_user:actor.userId,p_discord:actor.discordId});
const adminScope=(actor:VerifiedAdminActor)=>({p_scope:'admin',p_player:null,p_user:actor.userId,p_discord:actor.discordId});
type Scope=ReturnType<typeof ownerScope>|ReturnType<typeof adminScope>;
function projected(row:unknown,scope:Scope){
 if(!row||typeof row!=='object'||Array.isArray(row))return null;
 const r=row as Record<string,unknown>;
 if(!resultUuid(r.auth_user_id)||!resultPlayerId(r.player_id)||typeof r.discord_id!=='string'||!/^\d{17,20}$/.test(r.discord_id)||typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at)))return null;
 const actor=scope.p_scope==='player'?{playerId:scope.p_player as string,userId:scope.p_user,discordId:scope.p_discord}:{playerId:r.player_id,userId:r.auth_user_id,discordId:r.discord_id};
 const receipt=projectOwnResultReceipt(r,actor);
 const display=(name:unknown,fallback:string)=>typeof name==='string'&&name.trim()&&name.length<=128?name:fallback;
 return receipt?{...receipt,authorPlayerId:r.player_id,createdAt:r.created_at,nameA:display(r.name_a,receipt.playerA),nameB:display(r.name_b,receipt.playerB),matchLabel:typeof r.match_label==='string'&&r.match_label.length<=400?r.match_label:null}:null;
}
async function readRows(scope:Scope,filter:string,id:string|null){
 const rows=await rpc('il_result_request_read_v2',{...scope,p_id:id,p_filter:filter});
 if(!Array.isArray(rows)||rows.length>(id?1:61))throw new Error('Invalid history');
 const items=rows.map(row=>projected(row,scope));
 if(items.some(x=>!x)||(scope.p_scope==='admin'&&filter==='pending'&&items.some(x=>x?.state!=='pending'))||(scope.p_scope==='admin'&&filter==='reserved'&&items.some(x=>x?.state!=='reserved'))||(scope.p_scope==='admin'&&filter==='history'&&items.some(x=>x?.state==='pending'||x?.state==='reserved'))||new Set(items.map(x=>x?.id)).size!==rows.length||(id&&items.some(x=>x?.id!==id)))throw new Error('Invalid history');
 return {rows:rows as Record<string,unknown>[],items:items as NonNullable<ReturnType<typeof projected>>[]};
}
async function history(scope:Scope,filter:string){
 const {items}=await readRows(scope,filter,null);
 return {status:'history',items:items.slice(0,60),truncated:items.length>60};
}
async function evidence(scope:Scope,id:string){
 const {items,rows}=await readRows(scope,'evidence',id);
 const item=items[0],row=rows[0];
 const path=`v2/${id}.webp`;
 if(!item?.evidenceConfirmed||row?.evidence_ready!==true||row.evidence_path!==path)return unavailable;
 // Only the exact immutable confirmed private path is signed, never a browser-supplied path.
 const {data,error}=await supabaseAdmin.storage.from(RESULT_EVIDENCE_BUCKET).createSignedUrl(path,120);
 if(error||typeof data?.signedUrl!=='string')return unavailable;
 const url=new URL(data.signedUrl);
 if(url.origin!==new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??'').origin||url.pathname!==`/storage/v1/object/sign/${RESULT_EVIDENCE_BUCKET}/${path}`||!url.searchParams.get('token')||url.username||url.password||url.hash)return unavailable;
 return {status:'evidence',id,url:url.href,expiresIn:120};
}
export async function dispatchOwnerResultV2(actor:ResultActor,command:OwnerResultCommand|({mode:'submit'}&ResultInput)){
 if(command.mode==='submit')return resultTargetEnabled(process.env,command.draft.key)?submitResultV2(actor,command,deps()):invalid;
 if(command.mode==='snapshot')return resultTargetEnabled(process.env,command.key)?readResultV2Snapshot(actor,command.key,deps()):unavailable;
 if(command.mode==='inspect'||command.mode==='cancel')return readResultV2Receipt(actor,command.id,command.mode==='cancel',deps());
 if(command.mode==='history')return history(ownerScope(actor),'history');
 if(command.mode==='evidence')return evidence(ownerScope(actor),command.id);
 return invalid;
}
export async function dispatchAdminResultV2(actor:VerifiedAdminActor,command:AdminResultCommand){
 const scope=adminScope(actor);
 if(command.mode==='list')return history(scope,command.filter);
 if(command.mode==='evidence')return evidence(scope,command.id);
 const {items}=await readRows(scope,'inspect',command.id);
 const item=items[0];if(!item)return unavailable;
 if(command.mode==='inspect')return {status:'ready',receipt:item};
 if(item.state!==(command.mode==='cancel'?'reserved':'pending'))return {status:'conflict',error:'Версія заявки змінилася. Оновіть список.'};
 const target=parseResultTargetKey(item.key);if(!target)return unavailable;
 let official:{p_slug:string|null;p_expected_revision:number|null;p_expected_snapshot:unknown;p_plan:unknown}={p_slug:null,p_expected_revision:null,p_expected_snapshot:null,p_plan:null};
 if(command.mode==='approve'){
  if(!resultTargetEnabled(process.env,item.key))return unavailable;
  if(target.kind==='interseason'){
   const {data:t,error}=await supabaseAdmin.from('il_interseason_tournaments').select('id,slug,revision,status,kind').eq('id',target.tournamentId).maybeSingle();
   if(error||!t||t.id!==target.tournamentId||t.status!=='active'||t.kind!=='double_elimination'||typeof t.slug!=='string'||!Number.isInteger(t.revision))return unavailable;
   const snapshot=await rpc('il_interseason_snapshot_v1',{p_slug:t.slug}) as InterseasonResultSnapshot & {tournament:{id:string;revision:number}};
   if(snapshot?.tournament?.id!==target.tournamentId||snapshot.tournament.revision!==t.revision)return {status:'conflict',error:'Стан турніру змінився. Оновіть список.'};
   let plan;try{plan=planOfficialInterseasonResult(snapshot,{kind:'approve-game',tieKey:target.tieKey,legNumber:target.legNumber,playerA:item.playerA,playerB:item.playerB,goalsA:item.goalsA,goalsB:item.goalsB});}
   catch(e){return {status:'conflict',error:e instanceof Error&&e.message===OFFICIAL_DRAW_ERROR?'Підсумок нічийний. Потрібен офіційний рахунок із золотим голом.':'Результат не відповідає поточному стану турніру.'};}
   official={p_slug:t.slug,p_expected_revision:t.revision,p_expected_snapshot:snapshot,p_plan:plan};
  }
 }
 const expected=command.mode==='approve'?'approved':command.mode==='reject'?'rejected':'cancelled';
 const args={p_id:item.id,p_action:command.mode,p_reason:'reason' in command?command.reason:null,p_user:actor.userId,p_discord:actor.discordId,...official};
 let row:unknown;
 try{row=await rpc('il_public_result_decide_v1',args);}catch{/* Unknown outcome: inspect exact immutable revision once, never retry a decision. */}
 const matches=(raw:unknown)=>{
  const r=projected(raw,scope),stored=raw as Record<string,unknown>|null;
  return r&&r.id===item.id&&r.key===item.key&&r.generation===item.generation&&r.goalsA===item.goalsA&&r.goalsB===item.goalsB&&r.playerA===item.playerA&&r.playerB===item.playerB&&r.comment===item.comment&&r.state===expected&&stored?.decided_by===actor.userId&&stored?.decided_discord_id===actor.discordId&&('reason' in command?r.decisionReason===command.reason:r.decisionReason===null)?r:null;
 };
 let receipt=matches(row);
 if(!receipt){try{const current=await readRows(scope,'inspect',item.id);receipt=matches(current.rows[0]);}catch{/* unavailable */}}
 return receipt?{status:'ready',receipt}:{status:'uncertain',error:'Рішення не підтверджено. Оновіть список та перевірте фактичний стан.'};
}
