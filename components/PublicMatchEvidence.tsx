'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {parsePublicProofResponse,type PublicResultCard} from '../lib/public-result-evidence.mjs';

export type MatchEvidenceEntry={card:PublicResultCard;nameA:string;nameB:string;label?:string};
export type EvidenceView=({status:'loading'|'unavailable'|'error'}|{status:'ready';url:string})&{identity:string;key:string};
const actionClass='rounded-lg border border-sky-800/70 px-3 py-2 text-xs font-bold text-sky-200 hover:border-sky-400 focus-visible:outline-2 focus-visible:outline-sky-400';
export function evidenceDialogClass(expanded:boolean){return `m-auto max-h-[94dvh] w-[calc(100%_-_1.5rem)] ${expanded?'max-w-[96vw]':'max-w-lg'} overflow-y-auto overscroll-contain rounded-xl border border-sky-800/70 bg-[#0a182b] p-3 text-slate-50 shadow-2xl backdrop:bg-black/75 sm:p-5`;}

// Presentation only. The live controller below is the sole caller of the protected API.
export function EvidenceDetails({entries,view,expanded,onLoad,onToggle,onImageError}:{entries:readonly MatchEvidenceEntry[];view:EvidenceView|null;expanded:boolean;onLoad:(entry:MatchEvidenceEntry)=>void;onToggle:()=>void;onImageError:()=>void}){
 const selected=view?entries.find(entry=>entry.card.key===view.key):undefined;
 return <div className="mt-3 space-y-3">
  <div className="space-y-2">
   {entries.map(entry=>{
    const active=selected?.card.key===entry.card.key;
    const score=<><span className="min-w-0 break-words text-right text-sky-200 [overflow-wrap:anywhere]">{entry.nameA}</span><strong className="shrink-0 whitespace-nowrap rounded-lg bg-sky-900/30 px-2.5 py-1.5 text-base tabular-nums text-sky-100">{entry.card.goalsA} : {entry.card.goalsB}</strong><span className="min-w-0 break-words text-sky-200 [overflow-wrap:anywhere]">{entry.nameB}</span></>;
    const scoreClass='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs font-semibold sm:text-sm';
    return <div key={entry.card.key} className="rounded-lg border border-white/10 bg-white/[0.025] p-2.5">
     <p className="mb-2 text-xs text-slate-400">{entry.label??'Офіційний результат'} · Завершено</p>
     {entries.length===1?<div className={scoreClass}>{score}</div>:<button type="button" aria-pressed={active} onClick={()=>{if(!active)onLoad(entry)}} className={`${scoreClass} w-full rounded-md border p-2 text-left ${active?'border-sky-500/70 bg-sky-900/15':'border-white/10 hover:border-sky-400/60'}`}>
      {score}<span className="col-span-3 text-center text-[11px] font-semibold text-sky-300">{active?'Обраний матч':'Переглянути скриншот за наявності ↗'}</span>
     </button>}
    </div>;
   })}
  </div>
  {!view&&entries.length>1&&<p className="text-xs text-slate-400">Оберіть матч для перегляду скриншота за наявності.</p>}
  {selected&&view?.status==='loading'&&<p role="status" className="text-sm text-slate-300">Перевіряємо наявність скриншота…</p>}
  {selected&&view?.status==='unavailable'&&<p role="status" className="text-xs text-slate-400">Скриншот не надано або він недоступний. Офіційний рахунок відображено вище.</p>}
  {selected&&view?.status==='error'&&<div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-xs text-slate-300">Не вдалося завантажити скриншот. Офіційний рахунок не змінено.</p><button type="button" className={actionClass} onClick={()=>onLoad(selected)}>Спробувати ще раз</button></div>}
  {selected&&view?.status==='ready'&&<div className="space-y-2">
   <div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 text-xs text-slate-300">Скриншот · {selected.label??'Матч'}</p><button type="button" className={actionClass} aria-pressed={expanded} onClick={onToggle}>{expanded?'Зменшити':'Збільшити'} ↗</button></div>
   {/* Use the already authorized image only; do not cache/optimize signed URLs or open another tab. */}
   <img key={view.url} src={view.url} alt={`Скриншот результату ${selected.nameA} — ${selected.nameB}`} referrerPolicy="no-referrer" className={`mx-auto w-auto max-w-full rounded-lg object-contain ${expanded?'max-h-[80dvh]':'max-h-[55dvh]'}`} onError={onImageError}/>
  </div>}
 </div>;
}
// Only server-verified real matches are included. A series is never itself an evidence target.
export function PublicSeriesEvidence({entries,children,label='Деталі протистояння'}:{entries:readonly MatchEvidenceEntry[];children:ReactNode;label?:string}){
 const dialog=useRef<HTMLDialogElement>(null),button=useRef<HTMLButtonElement>(null),inflight=useRef<AbortController|null>(null);
 const titleId=useId();const [storedView,setView]=useState<EvidenceView|null>(null),[expanded,setExpanded]=useState(false);
 const identity=JSON.stringify(entries);
 const view=storedView?.identity===identity?storedView:null;
 useEffect(()=>{if(dialog.current?.open)dialog.current.close();return ()=>{inflight.current?.abort();inflight.current=null;};},[identity]);
 function close(){inflight.current?.abort();inflight.current=null;setView(null);setExpanded(false);button.current?.focus();}
 async function load(entry:MatchEvidenceEntry){
  inflight.current?.abort();const controller=new AbortController();inflight.current=controller;
  const key=entry.card.key;setExpanded(false);setView({status:'loading',identity,key});
  try{
   const response=await fetch('/api/public/result-evidence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry.card),cache:'no-store',credentials:'omit',signal:controller.signal});
   const raw= response.ok?await response.json():null;
   const result=parsePublicProofResponse(raw);
   const unavailable=response.ok&&raw?.status==='unavailable'&&Object.keys(raw).length===1;
   if(inflight.current===controller&&!controller.signal.aborted&&dialog.current?.open)setView(result?{status:'ready',url:result.url,identity,key}:{status:unavailable?'unavailable':'error',identity,key});
  }catch{if(inflight.current===controller&&!controller.signal.aborted&&dialog.current?.open)setView({status:'error',identity,key});}
  finally{if(inflight.current===controller)inflight.current=null;}
 }
 function open(){
  if(!entries.length||!dialog.current||dialog.current.open)return;
  dialog.current.showModal();setView(null);setExpanded(false);
  if(entries.length===1)void load(entries[0]);
 }
 function imageError(){
  if(view?.status!=='ready')return;
  setView(old=>old?.identity===identity&&old.key===view.key&&old.status==='ready'&&old.url===view.url?{status:'error',identity,key:view.key}:old);
 }
 if(!entries.length)return <>{children}</>;
 return <>
  <button ref={button} type="button" className="block w-full min-w-0 cursor-pointer rounded-lg text-inherit underline decoration-sky-400/50 decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 hover:brightness-125" aria-label={label} title="Деталі та скриншот за наявності" onClick={()=>open()}>{children}</button>
  <dialog ref={dialog} aria-labelledby={titleId} onClose={close} className={evidenceDialogClass(expanded&&view?.status==='ready')}>
   <div className="flex items-center justify-between gap-2"><h2 id={titleId} className="text-lg font-black">{entries.length===1?'Деталі матчу':'Деталі протистояння'}</h2><button type="button" className="shrink-0 rounded-lg border border-white/20 px-3 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-sky-400" onClick={()=>dialog.current?.close()}>Закрити</button></div>
   <EvidenceDetails {...{entries,view,expanded}} onLoad={entry=>void load(entry)} onToggle={()=>setExpanded(v=>!v)} onImageError={imageError}/>
  </dialog>
 </>;
}
export default function PublicMatchEvidence({card,nameA,nameB,children,label}:MatchEvidenceEntry&{children:ReactNode}){
 return <PublicSeriesEvidence entries={[{card,nameA,nameB,label}]} label={`Деталі матчу: ${nameA} — ${nameB}, ${card.goalsA}:${card.goalsB}`}>{children}</PublicSeriesEvidence>;
}
