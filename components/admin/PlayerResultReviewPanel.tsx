'use client';
import {useRef,useState} from 'react';
import {RESULT_STATE_LABELS,validResultDecisionReason,type AdminResultCommand} from '../../lib/player-result-v2-contract.mjs';
import type {HistoryItem} from '../player-account/PlayerResultV2';
const btn='min-h-11 rounded-md border border-blue-400/40 px-3 py-2 text-sm text-blue-200 disabled:opacity-50';
const field='w-full rounded-md border border-white/15 bg-[#14243a] p-2 text-white';
export default function PlayerResultReviewPanel(){
 const [password,setPassword]=useState(''),[filter,setFilter]=useState<'pending'|'reserved'|'history'>('pending'),[items,setItems]=useState<HistoryItem[]|null>(null),[reasons,setReasons]=useState<Record<string,string>>({}),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[proof,setProof]=useState<{id:string;url:string}|null>(null);
 const active=useRef(false);
 async function call(command:AdminResultCommand){
  const response=await fetch('/api/admin/player-result-submissions',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-admin-password-encoded':encodeURIComponent(password)},body:JSON.stringify(command)});
  return {ok:response.ok,result:await response.json()};
 }
 async function run(task:()=>Promise<void>){if(active.current||!password)return;active.current=true;setBusy(true);try{await task();}catch{setNote('Не вдалося підтвердити запит. Оновіть список і перевірте стан.');}finally{active.current=false;setBusy(false);}}
 async function load(){setItems(null);setProof(null);const {ok,result}=await call({mode:'list',filter});if(!ok||result?.status!=='history'||!Array.isArray(result.items)){setNote('Не вдалося завантажити список.');return;}setItems(result.items);setNote(result.truncated?'Показано 60 останніх версій. Після обробки оновіть список.':'');}
 function decide(item:HistoryItem,mode:'approve'|'reject'|'cancel'){
  const reason=(reasons[item.id]??'').trim();if(mode!=='approve'&&!validResultDecisionReason(reason))return;
  if(!window.confirm(`${mode==='approve'?'Офіційно підтвердити':mode==='reject'?'Відхилити':'Скасувати незавершене подання'} ${item.nameA} ${item.goalsA} : ${item.goalsB} ${item.nameB}?`))return;
  void run(async()=>{
   // No optimistic official score, no retry. Refresh after any outcome.
   setProof(null);let message='Рішення не підтверджено. Перевірте стан.';
   try{const {ok,result}=await call(mode==='approve'?{mode,id:item.id}:{mode,id:item.id,reason});if(ok&&result?.status==='ready'&&result.receipt?.id===item.id&&result.receipt?.state===(mode==='approve'?'approved':mode==='reject'?'rejected':'cancelled'))message='Рішення підтверджено.';else if(typeof result?.error==='string')message=result.error;}catch{/* read below */}
   await load();setNote(message);
  });
 }
 return <section className="space-y-4 rounded-2xl border border-blue-400/25 bg-[#0a1a2b] p-4 sm:p-6">
  <h1 className="text-2xl font-black">Заявки результатів</h1><p className="text-sm text-white/70">Особисті сезонні та міжсезонні матчі. Ручне внесення результатів залишається в чинних адміністративних розділах незалежно від заявок.</p>
  <label className="block text-sm">Пароль адміністратора<input type="password" autoComplete="off" value={password} className={field} maxLength={512} disabled={busy} onChange={e=>{setPassword(e.target.value);setItems(null);setProof(null);setNote('');setReasons({});}}/></label>
  <div className="flex flex-wrap gap-2"><select value={filter} className="min-h-11 rounded-md bg-[#14243a] p-2" disabled={busy} onChange={e=>{setFilter(e.target.value as typeof filter);setItems(null);setProof(null);setReasons({});}}><option value="pending">Очікують перевірки</option><option value="reserved">Незавершені подання</option><option value="history">Історія рішень і версій</option></select><button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(load)}>Завантажити / оновити</button></div>
  {note&&<p role="status" className="text-sm text-blue-200">{note}</p>}{items?.length===0&&<p>За цим фільтром заявок немає.</p>}
  {items?.map(item=><article key={item.id} className="space-y-3 rounded-xl border border-white/15 p-4">
   <p className="break-all text-xs text-white/60">{item.key} · {new Date(item.createdAt).toLocaleString('uk-UA')}</p><h2 className="break-words text-lg font-bold">{item.nameA} {item.goalsA} : {item.goalsB} {item.nameB}</h2>{item.matchLabel&&<p className="text-sm text-blue-200">{item.matchLabel}</p>}
   <p className="text-sm">Автор: {item.authorPlayerId} · {RESULT_STATE_LABELS[item.state]}</p><p className="break-all text-xs text-white/60">Версія: {item.id}</p>
   {item.reason&&<p className="break-words text-amber-200">Без скриншота: {item.reason}</p>}{item.comment&&<div className="min-w-0 rounded-md border border-amber-300/40 bg-amber-300/5 p-3"><p className="text-sm font-semibold text-amber-200">Коментар гравця до матчу</p><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-white">{item.comment}</p></div>}{item.decisionReason&&<p className="break-words">Причина рішення: {item.decisionReason}</p>}
   {item.evidenceConfirmed&&<button type="button" className={btn} disabled={busy} onClick={()=>void run(async()=>{setProof(null);const {ok,result}=await call({mode:'evidence',id:item.id});if(!ok||result?.status!=='evidence'||result.id!==item.id||typeof result.url!=='string')throw new Error('Unavailable');setProof({id:item.id,url:result.url});setNote('Посилання на доказ діє 120 секунд.');})}>Отримати приватний доказ</button>}
   {proof?.id===item.id&&<a href={proof.url} target="_blank" rel="noopener noreferrer" className="block text-blue-200 underline">Відкрити скриншот (120 с)</a>}
   {(item.state==='pending'||item.state==='reserved')&&<><label className="block text-sm">Причина відхилення / скасування<textarea className={field} rows={2} maxLength={500} value={reasons[item.id]??''} disabled={busy} onChange={e=>setReasons(old=>({...old,[item.id]:e.target.value}))}/></label><div className="flex flex-wrap gap-2">{item.state==='pending'&&<button type="button" className={btn} disabled={busy} onClick={()=>decide(item,'approve')}>Підтвердити результат</button>}<button type="button" className={btn} disabled={busy||!validResultDecisionReason((reasons[item.id]??'').trim())} onClick={()=>decide(item,item.state==='reserved'?'cancel':'reject')}>{item.state==='reserved'?'Скасувати незавершене':'Відхилити заявку'}</button></div></>}
  </article>)}
 </section>;
}
