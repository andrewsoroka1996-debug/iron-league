'use client';
import {useRef,useState} from 'react';
import {intentUuid,intentSlot,intentAction} from '../../../lib/player-image-intent-command.mjs';
const button='rounded-lg border border-white/20 px-3 py-2 text-sm disabled:opacity-40';
const attestation='writers-drained-and-storage-settled';
type Actor={kind:'player'|'admin';userId:string;discordId:string;source?:string};
type HistoricalActor=Actor|{kind:Actor['kind'];userId:null;discordId:null;source?:string};
type Entry={id:string;playerId:string;slot:string;action:string;state:string;createdAt:string;resolvedAt:string|null;initiatedBy:HistoricalActor;resolvedBy:HistoricalActor|null};
type Attempt={attemptId:string;state:string;startedAt:string;startedBy:{userId:string;discordId:string};resolvedAt:string|null;resolvedBy:{userId:string;discordId:string}|null;outcome:string|null};
type Detail={status:'detail';operationId:string;playerId:string;slot:string;action:string;state:string;initiatedBy:Actor;resolvedBy:Actor|null;retired:{bucket:string;path:string;cleanedAt:string|null}|null;attempts:Attempt[];previewHash:string};
function object(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
function actor(v:unknown):v is Actor{return object(v)&&['player','admin'].includes(String(v.kind))&&intentUuid(v.userId)&&typeof v.discordId==='string'&&/^[0-9]{17,20}$/.test(v.discordId);}
function historicalActor(v:unknown):v is HistoricalActor{return actor(v)||(object(v)&&(v.kind==='player'||v.kind==='admin')&&v.userId===null&&v.discordId===null);}
function audit(v:unknown,playerId:string):v is {kind:'ready';operations:Entry[];total:number;truncated:boolean}{
 if(!object(v)||v.kind!=='ready'||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<0||v.truncated!==(v.total>50)||!Array.isArray(v.operations)||v.operations.length!==Math.min(v.total,50))return false;
 return v.operations.every(o=>object(o)&&o.playerId===playerId&&intentUuid(o.id)&&intentSlot(o.slot)&&intentAction(o.action)&&['pending','committed','aborted'].includes(String(o.state))&&(o.state==='pending'?actor(o.initiatedBy)&&o.resolvedBy===null:historicalActor(o.initiatedBy)&&historicalActor(o.resolvedBy))&&typeof o.createdAt==='string'&&(o.resolvedAt===null||typeof o.resolvedAt==='string'));
}
function detail(v:unknown,playerId:string,operationId:string):v is Detail{
 if(!object(v)||v.status!=='detail'||v.playerId!==playerId||v.operationId!==operationId||!intentUuid(operationId)||!intentSlot(v.slot)||!intentAction(v.action)||!['pending','committed','aborted'].includes(String(v.state))||!actor(v.initiatedBy)||(v.state==='pending'?v.resolvedBy!==null:!actor(v.resolvedBy))||typeof v.previewHash!=='string'||! /^[a-f0-9]{64}$/.test(v.previewHash)||v.previewHash.length!==64||!Array.isArray(v.attempts)||v.attempts.length>50)return false;
 if(v.retired!==null&&(!object(v.retired)||!['player-emblems','player-profile-images'].includes(String(v.retired.bucket))||typeof v.retired.path!=='string'||!v.retired.path.startsWith(playerId+'/')||!(v.retired.cleanedAt===null||typeof v.retired.cleanedAt==='string')))return false;
 return v.attempts.every(a=>object(a)&&intentUuid(a.attemptId)&&['started','uncertain','acknowledged','present_after_drain'].includes(String(a.state))&&object(a.startedBy)&&typeof a.startedBy.discordId==='string'&&(a.resolvedBy===null||(object(a.resolvedBy)&&typeof a.resolvedBy.discordId==='string')));
}
const actorLabel=(a:HistoricalActor|null)=>a?`${a.kind==='admin'?'Адміністратор':'Гравець'} · ${a.discordId===null?'Акаунт видалено':`Discord ${a.discordId}`}`:'—';
const historicalEntry=(e:Entry)=>e.initiatedBy.userId===null||e.resolvedBy?.userId===null;
export default function AdminImageRecovery({playerId,password,maintenance,onBusy}:{playerId:string;password:string;maintenance:boolean;onBusy:(busy:boolean)=>void}){
 const [entries,setEntries]=useState<Entry[]|null>(null),[total,setTotal]=useState(0),[operationId,setOperationId]=useState(''),[current,setCurrent]=useState<Detail|null>(null),[confirmed,setConfirmed]=useState(false),[observation,setObservation]=useState<'present'|'absent'|''>(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false);
 async function request(body:Record<string,unknown>){
  const response=await fetch('/api/admin/player-images-recovery',{method:'POST',headers:{'Content-Type':'application/json','x-admin-password-encoded':password},body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error'});
  return {code:response.status,body:await response.json() as unknown};
 }
 function begin(){if(lock.current)return false;lock.current=true;setBusy(true);onBusy(true);setMessage('');return true;}
 function end(){lock.current=false;setBusy(false);onBusy(false);}
 function clearPreview(){setCurrent(null);setConfirmed(false);setObservation('');}
 async function loadAudit(){if(!begin())return;setEntries(null);clearPreview();try{const r=await request({mode:'audit',playerId});if(r.code!==200||!audit(r.body,playerId))throw Error('audit');setEntries(r.body.operations);setTotal(r.body.total);}catch{setMessage('Не вдалося перевірити історію. Це не означає, що операцій немає.');}finally{end();}}
 async function loadDetail(id:string){if(!maintenance||!intentUuid(id)||!begin())return;setOperationId(id);clearPreview();try{const r=await request({mode:'detail',playerId,operationId:id});if(r.code!==200||!detail(r.body,playerId,id))throw Error('detail');setCurrent(r.body);}catch{setMessage('Стан операції не підтверджено. Не виконуйте очищення або повторне завантаження.');}finally{end();}}
 async function apply(mode:'abort'|'cleanup'|'reconcile',attemptId?:string){
  if(!maintenance||!current||!confirmed||current.operationId!==operationId||(mode==='reconcile'&&(!attemptId||!observation))||!begin())return;
  const body={mode,playerId,operationId,previewHash:current.previewHash,attestation,...(mode==='reconcile'?{attemptId,observation}:{})};
  clearPreview();setEntries(null);
  try{const r=await request(body);if(!object(r.body)||typeof r.body.status!=='string')throw Error('unknown');
   const text:Record<string,string>={committed:'Операцію вже завершено зі збереженням.',aborted:'Операцію припинено.',acknowledged:'Очищення підтверджено в журналі.',present_after_drain:'Наявність файлу після зупинки записів зафіксовано.',stale:'Стан змінився. Отримайте новий перегляд.',uncertain:'Стан невідомий. Потрібна ручна перевірка.',unavailable:'Стан не підтверджено.'};
   setMessage((text[r.body.status]??'Стан не підтверджено.')+(intentUuid(r.body.attemptId)?` Код спроби: ${r.body.attemptId}`:'')+' Отримайте актуальні дані перед наступною дією.');
  }catch{setMessage('Відповідь втрачено. Не повторюйте дію; перевірте стан і фізичний файл після зупинки записів.');}finally{end();}
 }
 const active=current?.attempts.find(a=>a.state==='started'||a.state==='uncertain');
 return <section className="space-y-3 rounded-lg border border-white/20 p-3" aria-busy={busy}>
  <h3 className="font-bold">Історія та відновлення зображень</h3>
  <button className={button} type="button" disabled={busy} onClick={loadAudit}>Отримати історію</button>
  {entries&&<><p className="text-xs">Операцій: {total}{total>50?' (останні 50)':''}</p>{entries.map(e=><article key={e.id} className="space-y-1 rounded border border-white/10 p-2 text-xs"><p>{e.slot} · {e.action} · {e.state} · {e.createdAt}</p><p>Ініціатор: {actorLabel(e.initiatedBy)}</p><p>Завершив: {actorLabel(e.resolvedBy)}</p><p className="break-all">{e.id}</p>{maintenance&&(historicalEntry(e)?<p>Архівний запис. Дії з відновлення недоступні.</p>:<button className={button} type="button" disabled={busy} onClick={()=>loadDetail(e.id)}>Перевірити операцію</button>)}</article>)}</>}
  {maintenance&&<><p className="text-sm text-amber-200">Режим обслуговування. Перш ніж підтвердити дію, зупиніть усі старі та поточні записувачі і перевірте завершеність зовнішніх запитів Storage. Один тайм-аут або відсутність запису metadata цього не доводить.</p>
   <label className="text-sm">ID операції<input className="w-full rounded border border-white/20 bg-transparent p-2" maxLength={36} value={operationId} disabled={busy} onChange={e=>{setOperationId(e.target.value);clearPreview();}}/></label><button type="button" className={button} disabled={busy||!intentUuid(operationId)} onClick={()=>loadDetail(operationId)}>Отримати актуальний стан</button>
   {current&&<div className="space-y-2 text-sm"><p>{current.slot} · {current.action} · {current.state}</p><p>Ініціатор: {actorLabel(current.initiatedBy)}. Завершив: {actorLabel(current.resolvedBy)}</p>
    {current.retired&&<p className="break-all">Файл для перевірки: {current.retired.bucket}/{current.retired.path} · {current.retired.cleanedAt?'Очищено':'Очікує очищення'}</p>}
    {current.attempts.map(a=><p key={a.attemptId} className="break-all text-xs">{a.attemptId} · {a.state} · Почав {a.startedBy.discordId} · Завершив {a.resolvedBy?.discordId??'—'} · {a.outcome??'—'}</p>)}
    {(current.state==='pending'||(current.retired&&!current.retired.cleanedAt))&&<label className="flex gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Підтверджую, що записувачі зупинені, зовнішні операції Storage завершені й перевірені.</label>}
    {current.state==='pending'&&<button className={button} type="button" disabled={busy||!confirmed} onClick={()=>apply('abort')}>Припинити незавершену операцію</button>}
    {current.retired&&!current.retired.cleanedAt&&!active&&<button className={button} type="button" disabled={busy||!confirmed} onClick={()=>apply('cleanup')}>Видалити перевірений непотрібний файл</button>}
    {current.retired&&!current.retired.cleanedAt&&active&&<><label>Фізичний стан файлу після незалежної перевірки<select className="block w-full rounded border border-white/20 bg-[#0a1a2b] p-2" value={observation} disabled={busy} onChange={e=>setObservation(e.target.value as typeof observation)}><option value="">Оберіть підтверджений стан</option><option value="present">Файл наявний</option><option value="absent">Файл відсутній</option></select></label><button className={button} type="button" disabled={busy||!confirmed||!observation} onClick={()=>apply('reconcile',active.attemptId)}>Зафіксувати результат перевірки</button></>}
   </div>}
  </>}
  {message&&<p role="status" className="break-words text-sm text-amber-200">{message}</p>}
 </section>;
}
