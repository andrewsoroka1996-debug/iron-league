'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {parsePublicProofResponse,type PublicResultCard} from '../lib/public-result-evidence.mjs';

export type MatchEvidenceEntry={card:PublicResultCard;nameA:string;nameB:string;label?:string};
type View=({status:'loading'|'unavailable'}|{status:'ready';url:string})&{identity:string;key:string};
// Only server-verified real matches are included. A series is never itself an evidence target.
export function PublicSeriesEvidence({entries,children,label='Деталі протистояння'}:{entries:readonly MatchEvidenceEntry[];children:ReactNode;label?:string}){
 const dialog=useRef<HTMLDialogElement>(null),button=useRef<HTMLButtonElement>(null),inflight=useRef<AbortController|null>(null);
 const titleId=useId();const [storedView,setView]=useState<View|null>(null);
 const identity=JSON.stringify(entries);
 const view=storedView?.identity===identity?storedView:null;
 const selected=view?entries.find(entry=>entry.card.key===view.key):null;
 useEffect(()=>{if(dialog.current?.open)dialog.current.close();return ()=>{inflight.current?.abort();inflight.current=null;};},[identity]);
 function close(){inflight.current?.abort();inflight.current=null;setView(null);button.current?.focus();}
 async function load(entry:MatchEvidenceEntry){
  inflight.current?.abort();const controller=new AbortController();inflight.current=controller;
  const key=entry.card.key;setView({status:'loading',identity,key});
  try{
   const response=await fetch('/api/public/result-evidence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry.card),cache:'no-store',credentials:'omit',signal:controller.signal});
   const result=response.ok?parsePublicProofResponse(await response.json()):null;
   if(inflight.current===controller&&!controller.signal.aborted&&dialog.current?.open)setView(result?{status:'ready',url:result.url,identity,key}:{status:'unavailable',identity,key});
  }catch{if(inflight.current===controller&&!controller.signal.aborted&&dialog.current?.open)setView({status:'unavailable',identity,key});}
  finally{if(inflight.current===controller)inflight.current=null;}
 }
 function open(){
  if(!entries.length||!dialog.current||dialog.current.open)return;
  dialog.current.showModal();setView(null);
  if(entries.length===1)void load(entries[0]);
 }
 if(!entries.length)return <>{children}</>;
 return <>
  <button ref={button} type="button" className="block w-full rounded-xl text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 hover:brightness-125" aria-label={label} onClick={()=>open()}>{children}</button>
  <dialog ref={dialog} aria-labelledby={titleId} onClose={close} className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl border border-blue-400/30 bg-[#0a1728] p-4 text-white shadow-2xl backdrop:bg-black/75 sm:p-6">
   <div className="flex items-center justify-between gap-3"><h2 id={titleId} className="text-lg font-bold">{entries.length===1?'Деталі матчу':'Зіграні матчі протистояння'}</h2><button type="button" className="rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold" onClick={()=>dialog.current?.close()}>Закрити</button></div>
   <div className="my-5 space-y-2">
    {entries.map(entry=>{
     const score=<><span className="break-words text-right">{entry.nameA}</span><span className="rounded-xl bg-blue-500/15 px-3 py-2 text-xl text-blue-300">{entry.card.goalsA} : {entry.card.goalsB}</span><span className="break-words">{entry.nameB}</span></>;
     return <div key={entry.card.key}>{entry.label&&<p className="text-xs text-slate-400">{entry.label}</p>}{entries.length===1?<div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm font-bold sm:text-base">{score}</div>:<button type="button" aria-pressed={selected?.card.key===entry.card.key} onClick={()=>void load(entry)} className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-lg border border-white/15 px-2 py-2 text-sm font-bold hover:border-blue-400/60 aria-pressed:border-blue-400 sm:text-base">{score}</button>}</div>;
    })}
   </div>
   {!view&&entries.length>1&&<p className="text-sm text-white/70">Оберіть окремий матч, щоб переглянути його скриншот.</p>}
   {view?.status==='loading'&&<p role="status" className="text-sm text-white/70">Перевіряємо наявність скриншота…</p>}
   {view?.status==='unavailable'&&<p role="status" className="text-sm text-white/70">Скриншот недоступний. Офіційний рахунок відображено вище.</p>}
   {view?.status==='ready'&&selected&&<div className="space-y-2"><p className="text-sm text-white/70">Скриншот: {selected.nameA} — {selected.nameB}</p>{/* Never use Next Image optimization/cache for private signed URLs. */}<img key={view.url} src={view.url} alt={`Скриншот результату ${selected.nameA} — ${selected.nameB}`} referrerPolicy="no-referrer" className="mx-auto max-h-[65dvh] w-full rounded-lg object-contain" onError={()=>setView(old=>old?.identity===identity&&old.key===view.key&&old.status==='ready'&&old.url===view.url?{status:'unavailable',identity,key:view.key}:old)}/></div>}
  </dialog>
 </>;
}
export default function PublicMatchEvidence({card,nameA,nameB,children}:MatchEvidenceEntry&{children:ReactNode}){
 return <PublicSeriesEvidence entries={[{card,nameA,nameB}]} label={`Деталі матчу: ${nameA} — ${nameB}, ${card.goalsA}:${card.goalsB}`}>{children}</PublicSeriesEvidence>;
}
