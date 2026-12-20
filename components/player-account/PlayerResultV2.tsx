'use client';
import {useEffect,useRef,useState,type ClipboardEvent} from 'react';
import PlayerEmblem from '../PlayerEmblem';
import type {CabinetGame} from '../../lib/player-cabinet-season.mjs';
import type {ResultDraft,ResultReceipt,ResultSnapshot} from '../../lib/player-result-request-v2.mjs';
import {parseResultDraft,resultCardKey,resultSnapshotMatches,validResultReason,RESULT_COMMENT_MAX_LENGTH,resultUuid,RESULT_STATE_LABELS,type OwnerResultCommand} from '../../lib/player-result-v2-contract.mjs';

import {prepareResultEvidenceFile as prepareFile,readResultEvidencePaste} from '../../lib/result-evidence-browser';
const button='min-h-11 rounded-md border border-blue-400/40 px-3 py-2 text-sm font-semibold text-blue-200 disabled:opacity-50';
const field='block w-full min-w-0 rounded-md border border-white/15 bg-[#0a1a2b] p-2 text-white';
const primary='inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-blue-400/50 bg-blue-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-blue-500 disabled:border-white/10 disabled:bg-white/5 disabled:text-slate-400 disabled:opacity-70';
const goalField='h-12 w-14 max-w-full rounded-lg border border-blue-400/35 bg-[#07121f] text-center text-2xl font-black tabular-nums text-white placeholder:text-slate-500 disabled:opacity-50';
export type HistoryItem=ResultReceipt&{authorPlayerId:string;createdAt:string;nameA:string;nameB:string;matchLabel:string|null};
async function ownerCall(playerId:string,body:OwnerResultCommand|FormData){
 const res=await fetch(`/api/player-account/result-submissions?playerId=${encodeURIComponent(playerId)}`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:body instanceof FormData?undefined:{'Content-Type':'application/json'},body:body instanceof FormData?body:JSON.stringify(body)});
 const result=await res.json();return {ok:res.ok,result};
}
export function PreparedEvidence({file}:{file:File}){
 const [preview,setPreview]=useState<{file:File;url:string}|null>(null);
 useEffect(()=>{const next=URL.createObjectURL(file);setPreview({file,url:next});return ()=>URL.revokeObjectURL(next);},[file]);
 return preview?.file===file?<a href={preview.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-3 rounded-lg border border-blue-400/20 bg-[#07121f] p-2 text-sm text-blue-200 hover:border-blue-300/50">
  <img src={preview.url} alt="Підготовлений скриншот результату" className="h-16 w-24 max-w-[40%] shrink-0 rounded-md object-contain" />
  <span className="min-w-0"><span className="block break-all text-xs text-slate-300">{file.name} · {(file.size/1024).toFixed(0)} КіБ</span><span className="mt-1 block font-semibold underline">Перевірити скриншот ↗</span></span>
 </a>:null;
}
type Editor={target:ResultSnapshot|null;receipt:ResultReceipt|null;ga:string;gb:string;reason:string;comment:string;file:File|null;without:boolean;note:string};
const blank=():Editor=>({target:null,receipt:null,ga:'',gb:'',reason:'',comment:'',file:null,without:false,note:''});
const score=(n:string)=>/^\d{1,2}$/.test(n)?Number(n):NaN;
function draftFor(e:Editor):ResultDraft|null{
 if(!e.target||e.target.busy||(e.target.pending&&!e.target.previousId))return null;
 if(e.without?!validResultReason(e.reason.trim()):!e.file)return null;
 return parseResultDraft({key:e.target.key,generation:e.target.generation,playerA:e.target.playerA,playerB:e.target.playerB,goalsA:score(e.ga),goalsB:score(e.gb),previousId:e.target.previousId,reason:e.without?e.reason.trim():null,comment:e.comment.trim()||null});
}
export default function PlayerResultV2({games,playerId,nickname,emblems}:{games:CabinetGame[];playerId:string;nickname:string;emblems?:Readonly<Record<string,string>>}){
 const eligible=games.filter(g=>resultCardKey(g)!==null);
 const [opened,setOpened]=useState(false),[editors,setEditors]=useState<Record<string,Editor>>({}),[busy,setBusy]=useState(false);
 const [selectedKey,setSelectedKey]=useState<string|null>(null);
 const dialogRef=useRef<HTMLDialogElement>(null);
 const triggerRef=useRef<HTMLButtonElement>(null);
 const hasEligible=eligible.length>0;
 const active=useRef(false);
 const visibleKey=eligible.some(g=>resultCardKey(g)===selectedKey)?selectedKey:eligible[0]?resultCardKey(eligible[0]):null;
 useEffect(()=>{
  if(!opened||!hasEligible)return;
  const dialog=dialogRef.current;if(!dialog)return;
  const previousOverflow=document.body.style.overflow;const trigger=triggerRef.current;
  dialog.showModal();document.body.style.overflow='hidden';
  return ()=>{if(dialog.open)dialog.close();document.body.style.overflow=previousOverflow;if(trigger?.isConnected&&!trigger.disabled)trigger.focus({preventScroll:true});};
 },[opened,hasEligible]);
 function close(){
  if(active.current)return;
  if(Object.values(editors).some(e=>e.target&&(e.file||e.without||e.ga!==(e.receipt?String(e.receipt.goalsA):'')||e.gb!==(e.receipt?String(e.receipt.goalsB):'')||e.comment!==(e.receipt?.comment??'')))&&!window.confirm('Закрити форму? Незбережені дані буде втрачено.'))return;
  setOpened(false);setEditors({});
 }
 const update=(key:string,patch:Partial<Editor>)=>setEditors(old=>({...old,[key]:{...(old[key]??blank()),...patch}}));
 async function locked(run:()=>Promise<void>){if(active.current)return;active.current=true;setBusy(true);try{await run();}finally{active.current=false;setBusy(false);}}
 function canChooseEvidence(key:string){
  const e=editors[key],t=e?.target;
  return opened&&visibleKey===key&&!busy&&!active.current&&!!t&&!t.busy&&(!t.pending||!!t.previousId)&&!e.without;
 }
 function chooseEvidence(key:string,file:File){
  if(!canChooseEvidence(key))return;
  void locked(async()=>{
   update(key,{file:null,note:'Готуємо скриншот…'});
   try{
    const ready=await prepareFile(file);
    update(key,{file:ready,note:`Підготовлено ${(ready.size/1024).toFixed(0)} КіБ${ready!==file?' · локально оптимізовано':''}. Переконайтеся, що рахунок на зображенні читабельний.`});
   }catch(error){update(key,{file:null,note:error instanceof Error?error.message:'Не вдалося підготувати файл.'});}
  });
 }
 function pasteEvidence(ev:ClipboardEvent<HTMLDialogElement>){
  const key=visibleKey;
  if(!key||!canChooseEvidence(key)||ev.defaultPrevented)return;
  // Preserve ordinary text paste, including rich clipboard content in text fields.
  if((ev.target as Element).closest?.('textarea, input:not([type="file"]):not([type="checkbox"]), [contenteditable="true"]')&&ev.clipboardData.types.includes('text/plain'))return;
  const pasted=readResultEvidencePaste(ev.clipboardData);
  if(pasted.kind==='none')return;
  ev.preventDefault();
  if(pasted.kind==='multiple'){update(key,{note:'Вставляйте один скриншот за раз.'});return;}
  if(pasted.kind==='unavailable'){update(key,{note:'Не вдалося прочитати скриншот. Оберіть файл вручну.'});return;}
  chooseEvidence(key,pasted.file);
 }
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
  setSelectedKey(key);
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
 return <div className="w-full min-w-0 space-y-2">
  <button ref={triggerRef} type="button" className={`${button} w-full text-left sm:w-auto`} aria-haspopup="dialog" aria-expanded={opened} disabled={busy} onClick={()=>{if(opened)return;setSelectedKey(resultCardKey(eligible[0]));setOpened(true);void locked(async()=>{for(const game of eligible)await load(game);});}}>{eligible.length===2?'Подати результати / перевірити статус':'Подати результат / перевірити статус'} <span aria-hidden="true" className="ml-1">↗</span></button>
  {opened&&<dialog ref={dialogRef} aria-label="Подання результатів" onPaste={pasteEvidence} onCancel={ev=>{ev.preventDefault();close();}} className="fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none overflow-y-auto overscroll-contain border-0 bg-[#0a1525] p-0 text-white backdrop:bg-black/75 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100%_-_2rem)] sm:max-w-[34rem] sm:rounded-2xl sm:border sm:border-blue-400/30">
   <div className="sticky top-0 z-10 space-y-2 border-b border-white/10 bg-[#0a1525] p-3 sm:p-4">
    <div className="flex items-center justify-between gap-2"><h4 className="text-lg font-bold text-white">Подання результатів</h4><button type="button" className={button} disabled={busy} onClick={close}>Закрити</button></div>
    <p className="break-words text-xs text-blue-200">{eligible[0].competitionLabel}{eligible[0].tieLabel?` · ${eligible[0].tieLabel}`:''}</p>
    {eligible.length===2&&<div className="grid grid-cols-2 gap-2" role="group" aria-label="Вибір матчу">{eligible.map(game=>{const key=resultCardKey(game)!;const e=editors[key];return <button key={key} type="button" aria-pressed={visibleKey===key} disabled={busy} onClick={()=>setSelectedKey(key)} className={`${button} ${visibleKey===key?'bg-blue-600/30':'bg-white/5'}`}><span className="block">Матч {game.leg}</span>{e?.note==='Заявку подано на перевірку.'?<span className="block text-xs text-emerald-300">Подано</span>:e?.target?.pending?<span className="block text-xs text-amber-200">На перевірці</span>:e&&draftFor(e)?<span className="block text-xs text-blue-200">Готово до подання</span>:null}</button>;})}</div>}
   </div>
   <div className="min-w-0 space-y-3 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4">
   <div className="min-w-0">
   {eligible.map(game=>{const key=resultCardKey(game)!;const e=editors[key]??blank();const t=e.target;const own=e.receipt;const canEdit=!!t&&!t.busy&&(!t.pending||!!t.previousId);
    const sides=game.home?[{id:playerId,name:nickname},{id:game.opponentId,name:game.opponentName}]:[{id:game.opponentId,name:game.opponentName},{id:playerId,name:nickname}];
    return <article key={key} hidden={visibleKey!==key} className="min-w-0 space-y-3 rounded-xl border border-blue-400/20 bg-[#101e30] p-3">
     <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-1">
      <h5 className="text-xs font-bold uppercase tracking-wide text-amber-200">{game.twoLeg&&game.leg?`Матч ${game.leg}`:'Матч'}</h5>
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-blue-200 hover:bg-blue-400/10 disabled:opacity-50" disabled={busy} onClick={()=>void locked(()=>load(game))}><svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 8a7 7 0 0 1 11.6-2.4L20 9M4 15l2.8 3.4A7 7 0 0 0 18.4 16"/></svg>Оновити статус</button>
     </div>
     {t&&<p role="status" className="text-xs font-semibold text-amber-200">{t.busy?(t.ownReservedId?'Є власне незавершене подання.':'Інший учасник завершує подання.'):t.pending?(t.previousId?'Ваша заявка очікує перевірки.':'Заявка суперника очікує перевірки.'):own?.state==='rejected'?'Попередню заявку відхилено.':'Можна подати результат.'}</p>}
     <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 rounded-xl bg-[#0a1525] p-2">
      {sides.map((side,index)=><div key={side.id} className={`min-w-0 ${index===0?'col-start-1':'col-start-3'} row-start-1`}>
       <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
        <PlayerEmblem nickname={side.name} initials={Array.from(side.name).slice(0,2).join('').toUpperCase()} src={emblems&&Object.hasOwn(emblems,side.id)?emblems[side.id]:undefined}/>
        <span className="w-full break-words text-xs font-bold [overflow-wrap:anywhere] sm:text-sm">{side.name}</span>
        <span className="text-[11px] text-slate-400">{game.source==='season'?(index===0?'Господар':'Гість'):(index===0?'Сторона A':'Сторона B')}</span>
        {canEdit?<input aria-label={`Голи — ${side.name}`} className={goalField} inputMode="numeric" maxLength={2} placeholder="–" value={index===0?e.ga:e.gb} disabled={busy} onChange={ev=>update(key,index===0?{ga:ev.target.value}:{gb:ev.target.value})}/>:<span className="flex h-12 w-14 max-w-full items-center justify-center rounded-lg bg-white/5 text-2xl font-black tabular-nums text-slate-300">{own?(index===0?own.goalsA:own.goalsB):'–'}</span>}
       </div>
      </div>)}
      <span aria-hidden="true" className="col-start-2 row-start-1 flex h-12 items-center text-xl font-black text-slate-500">:</span>
     </div>
     {own&&<p className="text-sm text-white/75">{RESULT_STATE_LABELS[own.state]} · {own.goalsA} : {own.goalsB}{own.decisionReason?` · Причина: ${own.decisionReason}`:''}</p>}
     {own?.comment&&<p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-blue-200">Коментар до матчу: {own.comment}</p>}
     {e.note&&<p role="status" className="break-words text-sm text-blue-200">{e.note}</p>}
     {t?.ownReservedId&&<button type="button" className={button} disabled={busy} onClick={()=>{const id=t.ownReservedId;if(!id||!window.confirm('Скасувати лише незавершене подання? Попередня заявка та доказ не видаляються.'))return;void locked(async()=>{try{await ownerCall(playerId,{mode:'cancel',id});}catch{/* read state below */}await load(game);});}}>Скасувати незавершене подання</button>}
     {canEdit&&<>
      {e.without?<label className="block min-w-0 space-y-1 text-sm"><span className="font-semibold">Причина відсутності доказу</span><textarea className={`${field} text-base sm:text-sm`} maxLength={1000} rows={3} value={e.reason} disabled={busy} onChange={ev=>update(key,{reason:ev.target.value})}/></label>:<div className="min-w-0 space-y-2">
       <label className="relative flex min-h-16 min-w-0 items-center justify-center gap-2 rounded-lg border border-dashed border-blue-400/40 bg-blue-400/5 p-3 text-center text-blue-200 focus-within:ring-2 focus-within:ring-blue-300 hover:bg-blue-400/10">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" className="shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg>
        <span className="min-w-0"><span className="block text-sm font-bold">{e.file?'Замінити скриншот':'Додати скриншот'}</span><span className="mt-1 block text-xs text-slate-400">PNG, JPG, WebP · до 20 МіБ</span><span className="mt-1 block text-xs text-blue-200">Або вставте скриншот: Ctrl+V / ⌘V</span></span>
        <input aria-label={e.file?'Замінити скриншот':'Вибрати скриншот'} type="file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={ev=>{const file=ev.target.files?.[0];ev.target.value='';if(file)chooseEvidence(key,file);}}/>
       </label>
       <p className="text-[11px] text-slate-400">Файл понад 3 МіБ готується локально перед поданням.</p>
       {e.file&&<PreparedEvidence file={e.file}/>}
      </div>}
      <label className="flex min-h-11 items-center gap-2 text-sm text-slate-200"><input type="checkbox" className="h-4 w-4 shrink-0 accent-blue-500" checked={e.without} disabled={busy} onChange={ev=>update(key,{without:ev.target.checked,file:null,reason:''})}/>Не маю скриншота</label>
      <details open={!!own?.comment} className="min-w-0 rounded-lg border border-white/10 bg-[#0a1525] px-2">
       <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-blue-200 focus-visible:outline-2 focus-visible:outline-blue-300">Коментар до матчу (необов’язково) <span className="text-xs font-normal text-slate-400">{[...e.comment].length}/{RESULT_COMMENT_MAX_LENGTH}</span></summary>
       <label className="block min-w-0 space-y-1 pb-2 text-sm"><span className="sr-only">Коментар до матчу (необов’язково)</span><textarea className={`${field} text-base sm:text-sm`} rows={3} value={e.comment} disabled={busy} placeholder="Розрив з’єднання, вихід суперника з гри або інші обставини…" onChange={ev=>update(key,{comment:[...ev.target.value].slice(0,RESULT_COMMENT_MAX_LENGTH).join('')})}/><span className="block text-xs text-white/70">Доступний лише вам та адміністрації.</span></label>
      </details>
      <button type="button" className={primary} disabled={busy||!draftFor(e)} onClick={()=>{if(window.confirm('Надіслати цю версію результату на перевірку?'))void locked(async()=>{await send(game,e);});}}>{t?.pending?'Надіслати виправлення':'Надіслати на перевірку'}</button>
     </>}
    </article>;
   })}
   </div>
   {eligible.length===2&&<button type="button" className={primary} disabled={busy||eligible.some(g=>!editors[resultCardKey(g)!]||!draftFor(editors[resultCardKey(g)!]))} onClick={()=>{if(!window.confirm('Надіслати обидва результати окремими послідовними запитами?'))return;void locked(async()=>{for(const game of eligible){if(!await send(game,editors[resultCardKey(game)!]))break;}});}}>Надіслати обидва результати</button>}
   <p className="text-xs text-white/60">Рахунок стає офіційним лише після рішення адміністратора. Після підтвердження скриншот може бути доступний усім відвідувачам сайту. Перевірте, що на ньому немає особистої інформації. Докази передаються окремо для кожної гри. Якщо відповідь невідома, перевірте статус та історію.</p>
   </div>
  </dialog>}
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
