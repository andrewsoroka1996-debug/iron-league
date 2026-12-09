'use client';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {validCabinetImageFile} from '../../lib/player-cabinet-images.mjs';
import {intentUuid,intentSlot,intentAction,intentUploadForm,parseIntentOutcome,parseIntentInventory,parseIntentHistory,type IntentCard,type IntentReceipt,type IntentHistory,type IntentClientOutcome,type IntentCommand} from '../../lib/player-image-intent-command.mjs';
import type {ImageSlot} from '../../lib/player-image-operation.mjs';
const labels:Record<ImageSlot,string>={emblem:'Емблема',game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};
const button='rounded-lg border border-blue-300/30 bg-blue-500/15 px-3 py-2 text-sm text-blue-100 disabled:opacity-40';
const secondary='rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-40';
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
 return <section className="space-y-3" aria-busy={busy}>
  <p className="text-sm text-amber-100">Зображення доступні всім. Не завантажуйте особисті дані. PNG, JPEG, WebP до 3 МіБ.</p>
  <button type="button" className={button} disabled={busy} onClick={refresh}>Отримати актуальні зображення та історію</button>
  {active&&<div className="space-y-2 rounded-lg border border-amber-400/40 p-3 text-sm"><p>Код операції: {active.intentId} · {labels[active.slot]}</p><p>{stateText[state]??'Потрібно перевірити стан.'}</p><button type="button" className={button} disabled={busy} onClick={()=>check()}>Перевірити стан</button>{state==='issued'&&<button type="button" className={secondary} disabled={busy} onClick={()=>check(true)}>Скасувати невикористаний намір</button>}</div>}
  {cards&&<div className="grid gap-3 md:grid-cols-3">{cards.map(card=><article key={card.slot} className="min-w-0 space-y-2 rounded-xl border border-white/10 p-3">
   <h3 className="font-bold">{labels[card.slot]}</h3><p className="text-xs">До {card.slot==='emblem'?'512 × 512':'1920 × 1920'} · WebP</p>
   {card.url?<a href={card.url} target="_blank" rel="noopener noreferrer"><img src={card.url} alt={labels[card.slot]} referrerPolicy="no-referrer" className="aspect-video w-full object-contain"/></a>:<p className="text-sm">Не завантажено</p>}
   {card.pending&&<p role="status" className="text-amber-200 text-sm">Незавершена операція. Зміни заблоковано.</p>}
   <input aria-label={`Файл: ${labels[card.slot]}`} type="file" accept="image/png,image/jpeg,image/webp" className="w-full text-xs" disabled={disabled||card.pending||card.version===null} onChange={e=>selectFile(card,e)}/>
   {card.url&&<button type="button" className={secondary} disabled={disabled||card.pending||card.version===null} onClick={()=>{if(!lock.current&&!activeRef.current)setChoice({card:{...card},action:'delete'});}}>Видалити</button>}
   {choice?.card.slot===card.slot&&<div className="space-y-2 rounded border border-blue-300/30 p-2"><p className="text-sm">{choice.action==='replace'?'Зберегти нове зображення?':'Видалити це зображення?'}</p>{choice.action==='replace'&&<img src={choice.preview} alt="Попередній перегляд" className="max-h-48 w-full object-contain"/>}<p className="text-xs">Профіль: {playerId}</p><button type="button" disabled={disabled||card.pending} className={button} onClick={submit}>{choice.action==='replace'?'Підтвердити збереження':'Підтвердити видалення'}</button><button type="button" className={secondary} disabled={busy} onClick={()=>setChoice(null)}>Скасувати</button></div>}
  </article>)}</div>}
  {history&&<details><summary className="cursor-pointer text-sm">Останні наміри ({history.total}{history.truncated?', показано 20':''})</summary><div className="space-y-2 pt-2">{history.receipts.map(r=><div key={r.intentId} className="flex flex-wrap items-center gap-2 text-xs"><span>{r.issuedAt} · {labels[r.slot]} · {r.action==='replace'?'Заміна':'Видалення'} · {r.intentId}</span><button type="button" className={secondary} disabled={busy||active!==null} onClick={()=>{remember({intentId:r.intentId,slot:r.slot,action:r.action});setState('unknown');setChoice(null);}}>Вибрати для перевірки</button></div>)}</div></details>}
  {message&&<p role="status" className="break-words text-sm text-amber-100">{message}</p>}
 </section>;
}
