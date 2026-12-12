'use client';
import {useEffect,useRef,useState} from 'react';
import type {CabinetGame} from '../../lib/player-cabinet-season.mjs';
import type {ResultDraft,ResultReceipt,ResultSnapshot} from '../../lib/player-result-request-v2.mjs';
import {parseResultDraft,resultCardKey,resultSnapshotMatches,validResultReason,RESULT_COMMENT_MAX_LENGTH,resultUuid,RESULT_STATE_LABELS,type OwnerResultCommand} from '../../lib/player-result-v2-contract.mjs';

import {prepareResultEvidenceFile as prepareFile} from '../../lib/result-evidence-browser';
const button='min-h-11 rounded-md border border-blue-400/40 px-3 py-2 text-sm font-semibold text-blue-200 disabled:opacity-50';
const field='block w-full min-w-0 rounded-md border border-white/15 bg-[#0a1a2b] p-2 text-white';
export type HistoryItem=ResultReceipt&{authorPlayerId:string;createdAt:string;nameA:string;nameB:string;matchLabel:string|null};
async function ownerCall(playerId:string,body:OwnerResultCommand|FormData){
 const res=await fetch(`/api/player-account/result-submissions?playerId=${encodeURIComponent(playerId)}`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:body instanceof FormData?undefined:{'Content-Type':'application/json'},body:body instanceof FormData?body:JSON.stringify(body)});
 const result=await res.json();return {ok:res.ok,result};
}
function PreparedEvidence({file}:{file:File}){
 const [url,setUrl]=useState<string|null>(null);
 useEffect(()=>{const next=URL.createObjectURL(file);setUrl(next);return ()=>URL.revokeObjectURL(next);},[file]);
 return url?<a href={url} target="_blank" rel="noopener noreferrer" className="block text-sm text-blue-200 underline">Перевірити підготовлений скриншот</a>:null;
}
type Editor={target:ResultSnapshot|null;receipt:ResultReceipt|null;ga:string;gb:string;reason:string;comment:string;file:File|null;without:boolean;note:string};
const blank=():Editor=>({target:null,receipt:null,ga:'',gb:'',reason:'',comment:'',file:null,without:false,note:''});
const score=(n:string)=>/^\d{1,2}$/.test(n)?Number(n):NaN;
function draftFor(e:Editor):ResultDraft|null{
 if(!e.target||e.target.busy||(e.target.pending&&!e.target.previousId))return null;
 if(e.without?!validResultReason(e.reason.trim()):!e.file)return null;
 return parseResultDraft({key:e.target.key,generation:e.target.generation,playerA:e.target.playerA,playerB:e.target.playerB,goalsA:score(e.ga),goalsB:score(e.gb),previousId:e.target.previousId,reason:e.without?e.reason.trim():null,comment:e.comment.trim()||null});
}
export default function PlayerResultV2({games,playerId,nickname}:{games:CabinetGame[];playerId:string;nickname:string}){
 const eligible=games.filter(g=>resultCardKey(g)!==null);
 const [opened,setOpened]=useState(false),[editors,setEditors]=useState<Record<string,Editor>>({}),[busy,setBusy]=useState(false);
 const active=useRef(false);
 const update=(key:string,patch:Partial<Editor>)=>setEditors(old=>({...old,[key]:{...(old[key]??blank()),...patch}}));
 async function locked(run:()=>Promise<void>){if(active.current)return;active.current=true;setBusy(true);try{await run();}finally{active.current=false;setBusy(false);}}
 async function load(game:CabinetGame){
  const key=resultCardKey(game);if(!key)return;
  update(key,{...blank(),note:'Перевіряємо стан матчу…'});
  try{
   const {ok,result}=await ownerCall(playerId,{mode:'snapshot',key});
   if(!ok||result?.status!=='ready'||!resultSnapshotMatches(result.target,game,playerId)){update(key,{target:null,note:'Стан матчу змінився або подання недоступне. Оновіть календар.'});return;}
   const target:ResultSnapshot=result.target;
   const ownId=target.ownReservedId??target.previousId;let receipt:ResultReceipt|null=null;
   if(ownId){const check=await ownerCall(playerId,{mode:'inspect',id:ownId});if(!check.ok||check.result?.status!=='ready'||check.result.receipt?.id!==ownId||check.result.receipt?.key!==key||check.result.receipt?.generation!==target.generation||check.result.receipt?.state!==(target.ownReservedId?'reserved':target.pending?'pending':'rejected')){update(key,{target:null,note:'Не вдалося підтвердити власну версію. Перевірте стан повторно.'});return;}receipt=check.result.receipt;}
   update(key,{...blank(),target,receipt,ga:receipt?String(receipt.goalsA):'',gb:receipt?String(receipt.goalsB):'',comment:receipt?.comment??'',note:''});
  }catch{update(key,{target:null,note:'Не вдалося перевірити стан. Спробуйте оновити.'});}
 }
 async function send(game:CabinetGame,e:Editor){
  const key=resultCardKey(game),draft=draftFor(e);if(!key||!draft||draft.key!==key||!resultSnapshotMatches(e.target,game,playerId))return false;
  const form=new FormData();form.set('draft',JSON.stringify(draft));if(!e.without&&e.file)form.set('file',e.file);
  // Invalidate local ability to submit before first network call. Never automatically retry an upload.
  update(key,{target:null,file:null,note:'Надсилаємо результат…'});
  try{
   const {ok,result}=await ownerCall(playerId,form);
   const id=resultUuid(result?.receiptId)?result.receiptId:null;
   if(ok&&result?.status==='pending'&&id){update(key,{note:`Заявку подано на перевірку.`});return true;}
   update(key,{note:`Результат подання не підтверджено${id?`. ID: ${id}`:''}. Перевірте статус матчу та історію перед повторним поданням.`});return false;
  }catch{update(key,{note:'Відповідь втрачено. Перевірте статус матчу та історію; не надсилайте повторно без перевірки.'});return false;}
 }
 if(!eligible.length)return null;
 return <div className="w-full space-y-2">
  <button type="button" className={button} disabled={busy} onClick={()=>{if(!opened){setOpened(true);void locked(async()=>{for(const game of eligible)await load(game);});}else setOpened(false);}}>{opened?'Згорнути подання':eligible.length===2?'Подати результати / перевірити статус':'Подати результат / перевірити статус'}</button>
  {opened&&<div className="space-y-3 rounded-lg border border-blue-400/20 bg-[#0a1a2b] p-3">
   {eligible.map(game=>{const key=resultCardKey(game)!;const e=editors[key]??blank();const t=e.target;const own=e.receipt;const canEdit=!!t&&!t.busy&&(!t.pending||!!t.previousId);
    return <article key={key} className="space-y-3 rounded-md border border-white/10 p-3">
     <p className="font-semibold">{game.twoLeg&&game.leg?`Матч ${game.leg} · `:''}{game.home?`${nickname} — ${game.opponentName}`:`${game.opponentName} — ${nickname}`}</p>
     {t&&<p role="status" className="text-sm text-amber-200">{t.busy?(t.ownReservedId?'Є власне незавершене подання.':'Інший учасник завершує подання.'):t.pending?(t.previousId?'Ваша заявка очікує перевірки.':'Заявка суперника очікує перевірки.'):own?.state==='rejected'?'Попередню заявку відхилено.':'Можна подати результат.'}</p>}
     {own&&<p className="text-sm text-white/75">{RESULT_STATE_LABELS[own.state]} · {own.goalsA} : {own.goalsB}{own.decisionReason?` · Причина: ${own.decisionReason}`:''}</p>}
     {own?.comment&&<p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-blue-200">Коментар до матчу: {own.comment}</p>}
     {e.note&&<p role="status" className="break-words text-sm text-blue-200">{e.note}</p>}
     <button type="button" className={button} disabled={busy} onClick={()=>void locked(()=>load(game))}>Оновити статус</button>
     {t?.ownReservedId&&<button type="button" className={button} disabled={busy} onClick={()=>{const id=t.ownReservedId;if(!id||!window.confirm('Скасувати лише незавершене подання? Попередня заявка та доказ не видаляються.'))return;void locked(async()=>{try{await ownerCall(playerId,{mode:'cancel',id});}catch{/* read state below */}await load(game);});}}>Скасувати незавершене подання</button>}
     {canEdit&&<>
      <div className="grid grid-cols-2 gap-2">
       <label className="min-w-0 text-sm break-words">{game.home?nickname:game.opponentName}<input className={field} inputMode="numeric" maxLength={2} value={e.ga} disabled={busy} onChange={ev=>update(key,{ga:ev.target.value})}/></label>
       <label className="min-w-0 text-sm break-words">{game.home?game.opponentName:nickname}<input className={field} inputMode="numeric" maxLength={2} value={e.gb} disabled={busy} onChange={ev=>update(key,{gb:ev.target.value})}/></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.without} disabled={busy} onChange={ev=>update(key,{without:ev.target.checked,file:null,reason:''})}/>Не маю скриншота</label>
      {e.without?<label className="block text-sm">Причина відсутності доказу<textarea className={field} maxLength={1000} rows={3} value={e.reason} disabled={busy} onChange={ev=>update(key,{reason:ev.target.value})}/></label>:<label className="block min-w-0 space-y-2 text-sm"><span className="block">Скриншот результату</span><span className="relative flex min-h-11 w-full items-center justify-center rounded-md border border-blue-400/40 px-3 py-2 text-base font-semibold text-blue-200 focus-within:ring-2 focus-within:ring-blue-300 sm:w-fit sm:text-sm"><span>{e.file?'Замінити скриншот':'Вибрати скриншот'}</span><input aria-label={e.file?'Замінити скриншот':'Вибрати скриншот'} type="file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={ev=>{const file=ev.target.files?.[0];ev.target.value='';update(key,{file:null});if(file)void locked(async()=>{try{const ready=await prepareFile(file);update(key,{file:ready,note:`Підготовлено ${(ready.size/1024).toFixed(0)} КіБ${ready!==file?' · локально оптимізовано':''}. Переконайтеся, що рахунок на зображенні читабельний.`});}catch(error){update(key,{file:null,note:error instanceof Error?error.message:'Не вдалося підготувати файл.'});}});}}/></span><span className="block text-xs text-white/60">PNG, JPG або WebP</span>{e.file&&<span className="block break-all text-sm text-blue-200">{e.file.name} · {(e.file.size/1024).toFixed(0)} КіБ</span>}</label>}
      {!e.without&&e.file&&<PreparedEvidence file={e.file}/>}
      <label className="block min-w-0 space-y-1 text-sm"><span className="font-semibold">Коментар до матчу (необов’язково)</span><textarea className={`${field} text-base sm:text-sm`} rows={4} value={e.comment} disabled={busy} placeholder="Розрив з’єднання, вихід суперника з гри або інші обставини…" onChange={ev=>update(key,{comment:[...ev.target.value].slice(0,RESULT_COMMENT_MAX_LENGTH).join('')})}/><span className="flex flex-wrap justify-between gap-1 text-xs text-white/70"><span>Доступний лише вам та адміністрації.</span><span>{[...e.comment].length}/{RESULT_COMMENT_MAX_LENGTH}</span></span></label>
      <button type="button" className={button} disabled={busy||!draftFor(e)} onClick={()=>{if(window.confirm('Надіслати цю версію результату на перевірку?'))void locked(async()=>{await send(game,e);});}}>{t?.pending?'Надіслати виправлення':'Надіслати на перевірку'}</button>
     </>}
    </article>;
   })}
   {eligible.length===2&&<button type="button" className={button} disabled={busy||eligible.some(g=>!editors[resultCardKey(g)!]||!draftFor(editors[resultCardKey(g)!]))} onClick={()=>{if(!window.confirm('Надіслати обидва результати окремими послідовними запитами?'))return;void locked(async()=>{for(const game of eligible){if(!await send(game,editors[resultCardKey(game)!]))break;}});}}>Надіслати обидва результати</button>}
   <p className="text-xs text-white/60">Рахунок стає офіційним лише після рішення адміністратора. Після підтвердження скриншот може бути доступний усім відвідувачам сайту. Перевірте, що на ньому немає особистої інформації. Докази передаються окремо для кожної гри. Якщо відповідь невідома, перевірте статус та історію.</p>
  </div>}
 </div>;
}

export function PlayerResultHistoryV2({playerId}:{playerId:string}){
 const [items,setItems]=useState<HistoryItem[]|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[proof,setProof]=useState<{id:string;url:string}|null>(null);
 const active=useRef(false);
 async function run(task:()=>Promise<void>){if(active.current)return;active.current=true;setBusy(true);try{await task();}catch{setNote('Не вдалося підтвердити запит. Оновіть історію.');}finally{active.current=false;setBusy(false);}}
 async function load(){setProof(null);setItems(null);const {ok,result}=await ownerCall(playerId,{mode:'history'});if(!ok||result?.status!=='history'||!Array.isArray(result.items))throw new Error('Unavailable');setItems(result.items);setNote(result.truncated?'Показано 60 останніх версій.':'');}
 return <section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4">
  <h3 className="text-lg font-bold">Мої заявки та історія версій</h3><button type="button" className={button} disabled={busy} onClick={()=>void run(load)}>Завантажити / оновити заявки</button>
  {note&&<p role="status" className="text-sm text-blue-200">{note}</p>}
  {items?.length===0&&<p className="text-sm text-white/70">Власних заявок немає.</p>}
  {items?.map(item=><article key={item.id} className="space-y-2 rounded-lg border border-white/10 p-3 text-sm">
   <p className="break-words font-semibold">{item.nameA} {item.goalsA} : {item.goalsB} {item.nameB}</p>{item.matchLabel&&<p className="text-xs text-blue-200">{item.matchLabel}</p>}<p className="break-all text-xs text-white/60">{new Date(item.createdAt).toLocaleString('uk-UA')}</p>
   <p className={item.state==='approved'?'text-emerald-300':item.state==='rejected'?'text-red-300':item.state==='pending'||item.state==='reserved'?'text-amber-200':'text-white/70'}>{RESULT_STATE_LABELS[item.state]}</p>{item.reason&&<p className="break-words">Пояснення: {item.reason}</p>}{item.comment&&<p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-blue-200">Коментар до матчу: {item.comment}</p>}{item.decisionReason&&<p className="break-words text-amber-200">Причина рішення: {item.decisionReason}</p>}
   {item.state==='reserved'&&<button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm('Скасувати незавершене подання?'))void run(async()=>{await ownerCall(playerId,{mode:'cancel',id:item.id});await load();});}}>Скасувати незавершене</button>}
   {item.evidenceConfirmed&&<button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{setProof(null);const {ok,result}=await ownerCall(playerId,{mode:'evidence',id:item.id});if(!ok||result?.status!=='evidence'||result.id!==item.id||typeof result.url!=='string')throw new Error('Unavailable');setProof({id:item.id,url:result.url});setNote('Посилання на доказ діє 120 секунд.');})}>Отримати приватний доказ</button>}
   {proof?.id===item.id&&<a className="block text-blue-200 underline" href={proof.url} target="_blank" rel="noopener noreferrer">Відкрити скриншот (120 с)</a>}
  </article>)}
 </section>;
}
