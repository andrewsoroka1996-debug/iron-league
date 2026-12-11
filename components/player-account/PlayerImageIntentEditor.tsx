'use client';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {validCabinetImageFile} from '../../lib/player-cabinet-images.mjs';
import {intentUuid,intentSlot,intentAction,intentUploadForm,parseIntentOutcome,parseIntentInventory,parseIntentHistory,type IntentCard,type IntentReceipt,type IntentHistory,type IntentClientOutcome,type IntentCommand} from '../../lib/player-image-intent-command.mjs';
import type {ImageSlot} from '../../lib/player-image-operation.mjs';
const labels:Record<ImageSlot,string>={emblem:'Емблема',game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};
const control='inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-3 text-center text-base font-semibold sm:text-sm leading-snug break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 disabled:cursor-not-allowed disabled:opacity-50';
const button=control+' border border-blue-400/50 bg-blue-500/20 text-blue-100 hover:bg-blue-500/30';
const secondary=control+' border border-slate-500/50 bg-slate-800/50 text-slate-100 hover:bg-slate-700/60';
const settled=(s:string)=>['committed','aborted','cancelled','expired','stale'].includes(s);
const stateText:Record<string,string>={committed:'Зміну збережено.',aborted:'Зміну не збережено.',cancelled:'Невикористаний намір скасовано.',expired:'Строк невикористаного наміру минув.',stale:'Версія зображення змінилася. Намір більше не діє.',issued:'Намір видано, але операція ще не підтверджена. Можна скасувати лише невикористаний намір.',pending:'Операція ще не завершена. Не повторюйте завантаження.',uncertain:'Стан невідомий. Не повторюйте завантаження.'};
type Choice={card:IntentCard;action:'replace';file:File;preview:string}|{card:IntentCard;action:'delete'};
function receiptOf(v:unknown):IntentReceipt|null{
 if(!v||typeof v!=='object')return null;
 const r=v as Record<string,unknown>;
 return Object.keys(r).length===3&&intentUuid(r.intentId)&&intentSlot(r.slot)&&intentAction(r.action)?{intentId:r.intentId,slot:r.slot,action:r.action}:null;
}
/** Shared UI: the confirmation captures an atomic slot version, not the older inventory. */
export default function PlayerImageIntentEditor({playerId,adminPassword,onBusy}:{playerId:string;adminPassword?:string;onBusy?:(busy:boolean)=>void}){
 const admin=adminPassword!==undefined;
 const endpoint=`/api/${admin?'admin/player-images':'player-account/images'}?playerId=${encodeURIComponent(playerId)}`;
 const storageKey=`iron-league:image-receipt:${admin?'admin':'player'}:${playerId}`;
 const [cards,setCards]=useState<IntentCard[]|null>(null);
 const [history,setHistory]=useState<IntentHistory|null>(null);
 const [choice,setChoice]=useState<Choice|null>(null);
 const [active,setActive]=useState<IntentReceipt|null>(null);
 const [state,setState]=useState<IntentClientOutcome['status']|'unknown'>('unknown');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[loaded,setLoaded]=useState(false);
 const lock=useRef(false),activeRef=useRef<IntentReceipt|null>(null);
 const preview=choice?.action==='replace'?choice.preview:null;
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
 useEffect(()=>{
  try{const raw=sessionStorage.getItem(storageKey);if(raw){const r=receiptOf(JSON.parse(raw));if(r){activeRef.current=r;setActive(r);}else{setMessage('Попередній код пошкоджено. Перевірте історію на сервері.');}}}catch{setMessage('Локальна історія недоступна. Використовуйте історію сервера.');}
 },[storageKey]);
 function begin(){if(lock.current)return false;lock.current=true;setBusy(true);onBusy?.(true);return true;}
 function end(){lock.current=false;setBusy(false);onBusy?.(false);}
 function remember(r:IntentReceipt){activeRef.current=r;setActive(r);try{sessionStorage.setItem(storageKey,JSON.stringify(r));return true;}catch{return false;}}
 function forget(){activeRef.current=null;setActive(null);try{sessionStorage.removeItem(storageKey);}catch{/* Server history is authoritative. */}}
 async function request(body:IntentCommand|FormData){
  const headers:Record<string,string>={};if(adminPassword!==undefined)headers['x-admin-password-encoded']=adminPassword;
  const form=body instanceof FormData;if(!form)headers['Content-Type']='application/json';
  const r=await fetch(endpoint,{method:'POST',headers,body:form?body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error'});
  return {code:r.status,body:await r.json() as unknown};
 }
 async function refresh(){
  if(!begin())return;setCards(null);setHistory(null);setLoaded(false);setChoice(null);setMessage('');
  try{
   const r=await request({mode:'inventory'}),h=await request({mode:'history'});
   const c=r.code===200?parseIntentInventory(playerId,r.body):null;
   const recent=h.code===200?parseIntentHistory(playerId,h.body):null;
   if(!c||!recent)throw Error('unavailable');setCards(c);setHistory(recent);setLoaded(true);
  }catch{setMessage('Не вдалося отримати актуальні зображення та історію. Нові зміни недоступні.');}finally{end();}
 }
 function showResult(result:IntentClientOutcome){
  setState(result.status);setMessage(stateText[result.status]);setCards(null);setChoice(null);setLoaded(false);
  if(settled(result.status))forget();
 }
 async function check(cancel=false){
  const receipt=activeRef.current;if(!receipt||!begin())return;
  try{
   const response=await request({mode:cancel?'cancel':'inspect',...receipt});
   const outcome=[200,503].includes(response.code)?parseIntentOutcome(response.body,receipt.intentId):null;
   if(!outcome)throw Error('unknown');showResult(outcome);
  }catch{setState('unknown');setMessage('Стан не підтверджено. Не повторюйте завантаження.');}finally{end();}
 }
 const disabled=busy||!loaded||active!==null;
 function selectFile(card:IntentCard,event:ChangeEvent<HTMLInputElement>){
  const file=event.currentTarget.files?.[0];event.currentTarget.value='';
  if(lock.current||activeRef.current||disabled||card.pending||card.version===null||!file)return;
  setChoice(null);if(!validCabinetImageFile(file)){setMessage('PNG, JPEG або WebP до 3 МіБ.');return;}
  setChoice({card:{...card},action:'replace',file,preview:URL.createObjectURL(file)});
 }
 async function submit(){
  if(disabled||activeRef.current||!choice||choice.card.version===null||choice.card.pending||!begin())return;
  const selected=choice;setChoice(null);setCards(null);setLoaded(false);setMessage('');
  try{
   const issued=await request({mode:'issue',slot:selected.card.slot,action:selected.action,version:selected.card.version!});
   const receipt=[200,503].includes(issued.code)?parseIntentOutcome(issued.body):null;
   if(!receipt){setMessage('Намір не підтверджено; завантаження не починалося. Оновіть історію.');return;}
   if(receipt.status!=='issued'||issued.code!==200){setMessage('Завантаження не розпочато. Перевірте історію сервера. Код наміру: '+receipt.intentId);return;}
   const binding={intentId:receipt.intentId,slot:selected.card.slot,action:selected.action};
   const saved=remember(binding);setState(receipt.status);
   if(!saved){setMessage('Завантаження не розпочато. Перевірте або скасуйте намір.');return;}
   const form=intentUploadForm(binding.slot,binding.action,binding.intentId,selected.action==='replace'?selected.file:undefined);
   if(!form){setMessage('Файл не підтверджено. Скасуйте невикористаний намір.');return;}
   // Exactly one consume request after a durable server receipt, never a retry.
   const response=await request(form);
   const outcome=[200,503].includes(response.code)?parseIntentOutcome(response.body,binding.intentId):null;
   if(!outcome)throw Error('unknown');showResult(outcome);
  }catch{setState('unknown');setMessage('Відповідь не підтверджено. Перевірте стан або історію; не повторюйте завантаження.');}finally{end();}
 }
 return <section className="min-w-0 space-y-4 text-sm leading-relaxed text-slate-100" aria-busy={busy}>
  <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm leading-relaxed text-amber-100">Зображення доступні всім. Не завантажуйте особисті дані. PNG, JPEG, WebP до 3 МіБ.</p>
  <button type="button" className={button+' sm:w-auto'} disabled={busy} onClick={refresh}>Отримати актуальні зображення та історію</button>
  {active&&<div className="min-w-0 space-y-3 rounded-xl border border-amber-400/40 p-3 text-sm leading-relaxed"><p className="break-all text-slate-300">Код операції: {active.intentId} · {labels[active.slot]}</p><p>{stateText[state]??'Потрібно перевірити стан.'}</p><div className="flex flex-wrap gap-2"><button type="button" className={button+' sm:w-auto'} disabled={busy} onClick={()=>check()}>Перевірити стан</button>{state==='issued'&&<button type="button" className={secondary+' sm:w-auto'} disabled={busy} onClick={()=>check(true)}>Скасувати невикористаний намір</button>}</div></div>}
  {cards&&<div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3">{cards.map(card=><article key={card.slot} className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-500/30 bg-[#0d1e30] p-4">
   <div className="min-w-0"><h3 className="text-base font-bold leading-snug text-slate-100">{labels[card.slot]}</h3><p className="mt-1 text-sm text-slate-300">До {card.slot==='emblem'?'512 × 512':'1920 × 1920'} · WebP</p></div>
   <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#07111e]">{card.url?<a href={card.url} target="_blank" rel="noopener noreferrer" className="block h-full w-full"><img src={card.url} alt={labels[card.slot]} referrerPolicy="no-referrer" className="h-full w-full object-contain"/></a>:<p className="px-3 text-center text-sm text-slate-300">Не завантажено</p>}</div>
   {card.pending&&<p role="status" className="rounded-lg border border-amber-400/30 p-3 text-sm text-amber-200">Незавершена операція. Зміни заблоковано.</p>}
   <div className="mt-auto flex min-w-0 flex-col gap-2">
    <label className={'relative flex min-h-12 w-full items-center justify-center rounded-xl border border-blue-400/50 bg-blue-500/20 px-3 py-3 text-center text-base font-semibold sm:text-sm leading-snug text-blue-100 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-300 '+(disabled||card.pending||card.version===null?'cursor-not-allowed opacity-50':'cursor-pointer hover:bg-blue-500/30')}>
     <span aria-hidden="true">{card.url?'Замінити зображення':'Вибрати зображення'}</span>
     <input aria-label={`${card.url?'Замінити зображення':'Вибрати зображення'}: ${labels[card.slot]}`} type="file" accept="image/png,image/jpeg,image/webp" className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" disabled={disabled||card.pending||card.version===null} onChange={e=>selectFile(card,e)}/>
    </label>
    {card.url&&<button type="button" className={secondary} disabled={disabled||card.pending||card.version===null} onClick={()=>{if(!lock.current&&!activeRef.current)setChoice({card:{...card},action:'delete'});}}>Видалити</button>}
   </div>
   {choice?.card.slot===card.slot&&<div className="min-w-0 space-y-3 rounded-xl border border-blue-300/30 bg-[#101f34] p-3"><p className="text-sm font-semibold text-slate-100">{choice.action==='replace'?'Зберегти нове зображення?':'Видалити це зображення?'}</p>{choice.action==='replace'&&<><img src={choice.preview} alt="Попередній перегляд" className="max-h-48 w-full rounded-lg object-contain"/><p className="break-all text-sm text-slate-300">{choice.file.name}</p></>}<p className="break-all text-sm text-slate-300">Профіль: {playerId}</p><div className="flex flex-col gap-2"><button type="button" disabled={disabled||card.pending} className={button} onClick={submit}>{choice.action==='replace'?'Підтвердити збереження':'Підтвердити видалення'}</button><button type="button" className={secondary} disabled={busy} onClick={()=>setChoice(null)}>Скасувати</button></div></div>}
  </article>)}</div>}
  {history&&<details className="min-w-0 rounded-xl border border-slate-500/30 bg-[#0d1e30] px-3"><summary className="min-h-11 cursor-pointer rounded-lg py-3 text-base font-semibold text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300">Історія операцій ({history.total}{history.truncated?', показано 20':''})</summary><div className="space-y-2 pb-3">{history.receipts.map(r=><div key={r.intentId} className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg border border-white/10 p-3 text-sm"><div className="min-w-0 flex-1 basis-48"><p className="font-semibold text-slate-100">{labels[r.slot]} · {r.action==='replace'?'Заміна':'Видалення'}</p><p className="break-words text-slate-300">{r.issuedAt}</p><p className="break-all text-slate-300">{r.intentId}</p></div><button type="button" className={secondary+' sm:w-auto'} disabled={busy||active!==null} onClick={()=>{remember({intentId:r.intentId,slot:r.slot,action:r.action});setState('unknown');setChoice(null);}}>Вибрати для перевірки</button></div>)}</div></details>}
  {message&&<p role="status" className="break-words rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-sm leading-relaxed text-amber-100">{message}</p>}
 </section>;
}
