'use client';
import {useEffect,useRef,useState} from 'react';
import {RESULT_STATE_LABELS,validResultDecisionReason,parseResultTargetKey,type AdminResultCommand} from '../../lib/player-result-v2-contract.mjs';
import type {HistoryItem} from '../player-account/PlayerResultV2';
import PlayerEmblem from '../PlayerEmblem';
const btn='min-h-11 rounded-lg border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-sm font-semibold text-blue-200 disabled:opacity-50';
const field='min-h-11 w-full rounded-lg border border-white/15 bg-[#050b16] px-3 py-2 text-white';
const danger='min-h-11 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-200 disabled:opacity-50';
type Filter='pending'|'reserved'|'history';
type Source='all'|'season'|'interseason';
type Proof={id:string;url:string};
function matchingItems(items:HistoryItem[],search:string,source:Source){
 const q=search.trim().toLocaleLowerCase('uk-UA');
 return items.filter(item=>(source==='all'||parseResultTargetKey(item.key)?.kind===source)&&(!q||[item.nameA,item.nameB,item.playerA,item.playerB,item.authorPlayerId,item.matchLabel,item.key,item.id].some(v=>v?.toLocaleLowerCase('uk-UA').includes(q))));
}
function ReviewPlayer({name,id,emblems}:{name:string;id:string;emblems:Record<string,string>}){
 return <div className="flex min-w-0 flex-col items-center gap-1.5 text-center"><PlayerEmblem nickname={name} initials={name.slice(0,2).toUpperCase()} src={Object.hasOwn(emblems,id)?emblems[id]:null}/><span className="max-w-full break-words [overflow-wrap:anywhere] text-sm font-bold">{name}</span></div>;
}
export default function PlayerResultReviewPanel({emblems={}}:{emblems?:Record<string,string>}){
 const [password,setPassword]=useState(''),[filter,setFilter]=useState<Filter>('pending'),[items,setItems]=useState<HistoryItem[]|null>(null),[reasons,setReasons]=useState<Record<string,string>>({}),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[proof,setProof]=useState<Proof|null>(null);
 const [search,setSearch]=useState(''),[source,setSource]=useState<Source>('all'),[truncated,setTruncated]=useState(false),[rejectId,setRejectId]=useState<string|null>(null),[proofFailed,setProofFailed]=useState(false);
 const active=useRef(false);
 useEffect(()=>{if(!proof)return;const timer=setTimeout(()=>setProof(old=>old===proof?null:old),120_000);return ()=>clearTimeout(timer);},[proof]);
 function clearProof(){setProof(null);setProofFailed(false);}
 function clearList(){setItems(null);setTruncated(false);setReasons({});setRejectId(null);clearProof();}
 async function call(command:AdminResultCommand){
  const response=await fetch('/api/admin/player-result-submissions',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-admin-password-encoded':encodeURIComponent(password)},body:JSON.stringify(command)});
  return {ok:response.ok,result:await response.json()};
 }
 async function run(task:()=>Promise<void>){if(active.current||!password)return;active.current=true;setBusy(true);try{await task();}catch{setNote('Не вдалося підтвердити запит. Оновіть список і перевірте стан.');}finally{active.current=false;setBusy(false);}}
 async function load(){
  // Keep keyed cards mounted during refresh, but deny actions until confirmed; clear on failure.
  clearProof();setRejectId(null);setReasons({});setNote('');
  try{const {ok,result}=await call({mode:'list',filter});if(!ok||result?.status!=='history'||!Array.isArray(result.items)){clearList();setNote('Не вдалося завантажити список.');return false;}setItems(result.items);setTruncated(result.truncated===true);return true;}
  catch{clearList();setNote('Не вдалося завантажити список.');return false;}
 }
 function decide(item:HistoryItem,mode:'approve'|'reject'|'cancel'){
  if(active.current||!password||!items?.some(x=>x.id===item.id&&x.state===item.state)||item.state!==(mode==='cancel'?'reserved':'pending'))return;
  const reason=(reasons[item.id]??'').trim();if(mode!=='approve'&&!validResultDecisionReason(reason))return;
  if(!window.confirm(`${mode==='approve'?'Офіційно підтвердити':mode==='reject'?'Відхилити':'Скасувати незавершене подання'} ${item.nameA} ${item.goalsA} : ${item.goalsB} ${item.nameB}?`))return;
  void run(async()=>{
   // No optimistic official score, no retry. Refresh after any outcome.
   clearProof();let message='Рішення не підтверджено. Перевірте стан.';
   try{const {ok,result}=await call(mode==='approve'?{mode,id:item.id}:{mode,id:item.id,reason});if(ok&&result?.status==='ready'&&result.receipt?.id===item.id&&result.receipt?.state===(mode==='approve'?'approved':mode==='reject'?'rejected':'cancelled'))message='Рішення підтверджено.';else if(typeof result?.error==='string')message=result.error;}catch{/* read below */}
   const refreshed=await load();setNote(message+(refreshed?'':' Не вдалося оновити список. Завантажте його повторно.'));
  });
 }
 function openProof(item:HistoryItem){
  void run(async()=>{clearProof();const {ok,result}=await call({mode:'evidence',id:item.id});if(!ok||result?.status!=='evidence'||result.id!==item.id||typeof result.url!=='string')throw new Error('Unavailable');
   // The server validates the canonical signed URL. Reject unexpected schemes/paths in the UI as well.
   const url=new URL(result.url);if(url.protocol!=='https:'||url.username||url.password||url.hash||url.pathname!==`/storage/v1/object/sign/iron-result-evidence-v2/v2/${item.id}.webp`||!url.searchParams.get('token'))throw new Error('Unavailable');
   setProof({id:item.id,url:url.href});setNote('Посилання на доказ діє 120 секунд.');});
 }
 const visible=matchingItems(items??[],search,source);
 return <section className="min-w-0 space-y-4 rounded-2xl border border-white/10 bg-[#0a1322] p-3 sm:p-5" aria-busy={busy}>
  <div><h1 className="text-xl font-black sm:text-2xl">Заявки результатів</h1><p className="mt-1 text-sm text-slate-400">Сезонні та міжсезонні матчі. Ручне внесення результатів доступне окремо.</p></div>
  <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
   <label className="block min-w-0 space-y-1 text-sm text-slate-300">Пароль адміністратора<input type="password" autoComplete="off" value={password} className={field} maxLength={512} disabled={busy} onChange={e=>{setPassword(e.target.value);clearList();setNote('');}}/></label>
   <label className="block min-w-0 space-y-1 text-sm text-slate-300">Статус заявок<select value={filter} className={field} disabled={busy} onChange={e=>{setFilter(e.target.value as Filter);clearList();setNote('');}}><option value="pending">Очікують перевірки</option><option value="reserved">Незавершені подання</option><option value="history">Історія рішень і версій</option></select></label>
   <button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(async()=>{await load();})}>Завантажити / оновити</button>
  </div>
  <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
   <label className="block min-w-0 space-y-1 text-sm text-slate-300">Пошук у завантажених заявках<input type="search" className={field} placeholder="Нік, ID або матч" value={search} disabled={busy} onChange={e=>{setSearch(e.target.value);clearProof();setRejectId(null);setReasons({});}}/></label>
   <label className="block min-w-0 space-y-1 text-sm text-slate-300">Змагання<select className={field} value={source} disabled={busy} onChange={e=>{setSource(e.target.value as Source);clearProof();setRejectId(null);setReasons({});}}><option value="all">Усі змагання</option><option value="season">Сезонні</option><option value="interseason">Міжсезонні</option></select></label>
  </div>
  {note&&<p role="status" className="sticky top-0 z-10 rounded-lg border border-blue-400/20 bg-[#14243a] p-2 text-sm text-blue-100">{note}</p>}
  {items===null&&!busy&&<p className="text-sm text-slate-400">Введіть пароль і завантажте заявки.</p>}
  {busy&&<p role="status" className="text-sm text-slate-400">Виконується запит…</p>}
  {items!==null&&<p className="text-sm text-slate-400">Показано {visible.length} із {items.length} завантажених заявок.{truncated&&' Доступні лише 60 останніх версій. Після обробки оновіть список.'}</p>}
  {items?.length===0&&<p>За цим фільтром заявок немає.</p>}{items&&items.length>0&&visible.length===0&&<p>За пошуком заявок немає.</p>}
  <div className="grid items-start gap-3 xl:grid-cols-2">{visible.map(item=>{
   const target=parseResultTargetKey(item.key),author=item.authorPlayerId===item.playerA?item.nameA:item.authorPlayerId===item.playerB?item.nameB:item.authorPlayerId;
   const actionable=item.state==='pending'||item.state==='reserved';
   return <article key={item.id} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-[#0d1a2b] p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-semibold text-blue-200">{target?.kind==='interseason'?`Міжсезоння · ${target.tieKey} · Матч ${target.legNumber}`:target?.kind==='season'?'Сезонний матч':'Матч'}</span><span className={`rounded-full px-2 py-1 ${item.state==='approved'?'bg-emerald-500/10 text-emerald-300':actionable?'bg-amber-500/10 text-amber-200':'bg-white/5 text-slate-300'}`}>{RESULT_STATE_LABELS[item.state]}</span></div>
    {item.matchLabel&&<p className="break-words text-sm text-slate-300">{item.matchLabel}</p>}
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg bg-[#091321] p-3"><ReviewPlayer id={item.playerA} name={item.nameA} emblems={emblems}/><div className="text-center"><p className="text-xs text-slate-400">Поданий рахунок</p><p className="whitespace-nowrap text-2xl font-black">{item.goalsA} : {item.goalsB}</p></div><ReviewPlayer id={item.playerB} name={item.nameB} emblems={emblems}/></div>
    <p className="break-words text-sm text-slate-300">Автор: {author} · {new Date(item.createdAt).toLocaleString('uk-UA')}</p>
    {item.reason&&<p className="break-words [overflow-wrap:anywhere] rounded-lg bg-amber-500/5 p-2 text-sm text-amber-200">Без скриншота: {item.reason}</p>}{item.comment&&<div className="min-w-0 rounded-md border border-amber-300/40 bg-amber-300/5 p-3"><p className="text-sm font-semibold text-amber-200">Коментар гравця до матчу</p><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-white">{item.comment}</p></div>}{item.decisionReason&&<p className="break-words [overflow-wrap:anywhere] text-sm">Причина рішення: {item.decisionReason}</p>}
    {item.evidenceConfirmed&&(proof?.id===item.id?<div className="space-y-2"><button type="button" className={`${btn} w-full`} disabled={busy} onClick={clearProof}>Закрити скриншот</button>{!proofFailed?<img src={proof.url} alt="Скриншот поданого результату" referrerPolicy="no-referrer" className="max-h-[420px] w-full rounded-lg bg-black object-contain" onError={()=>setProofFailed(true)}/>:<p className="text-sm text-amber-200">Не вдалося показати зображення. Отримайте нове посилання.</p>}<a href={proof.url} target="_blank" rel="noopener noreferrer" className="block text-sm text-blue-200 underline">Відкрити скриншот (120 с)</a>{proofFailed&&<button type="button" className={btn} disabled={busy} onClick={()=>openProof(item)}>Оновити посилання</button>}</div>:<button type="button" className={`${btn} w-full`} disabled={busy} onClick={()=>openProof(item)}>Переглянути скриншот</button>)}
    {actionable&&<div className="space-y-2">{item.state==='pending'&&<button type="button" className="min-h-11 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={busy} onClick={()=>decide(item,'approve')}>Підтвердити результат</button>}
     <button type="button" className={`${danger} w-full`} disabled={busy} aria-expanded={rejectId===item.id} onClick={()=>{setRejectId(rejectId===item.id?null:item.id);setReasons({});}}>{rejectId===item.id?'Закрити форму':item.state==='reserved'?'Скасувати незавершене':'Відхилити заявку'}</button>
     {rejectId===item.id&&<div className="space-y-2 rounded-lg border border-red-400/20 p-2"><label className="block text-sm">Причина відхилення / скасування<textarea className={field} rows={2} maxLength={500} value={reasons[item.id]??''} disabled={busy} onChange={e=>setReasons(old=>({...old,[item.id]:e.target.value}))}/></label><button type="button" className={`${danger} w-full`} disabled={busy||!validResultDecisionReason((reasons[item.id]??'').trim())} onClick={()=>decide(item,item.state==='reserved'?'cancel':'reject')}>{item.state==='reserved'?'Підтвердити скасування':'Підтвердити відхилення'}</button></div>}
    </div>}
    <details className="text-xs text-slate-400"><summary className="cursor-pointer">Технічні деталі</summary><p className="break-all">{item.key}</p><p className="break-all">Версія: {item.id}</p><p className="break-all">ID автора: {item.authorPlayerId}</p></details>
   </article>;
  })}</div>
 </section>;
}
