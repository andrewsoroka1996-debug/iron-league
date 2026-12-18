'use client';
import {useEffect,useRef,useState} from 'react';
import type {Reason,Submission,UniversalRequest} from '../../lib/universal-requests.mjs';
export const button='min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-50';
export const field='mt-1 min-h-10 w-full min-w-0 rounded-lg border border-slate-600 bg-[#091321] px-3 py-2 text-white';
export const panel='space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5';
export const stateLabels:Record<Submission['state'],string>={pending:'Очікує перевірки',superseded:'Замінено новою версією',rejected:'Відхилено',approved:'Підтверджено',stale:'Неактуальна заявка'};
export const reasons:Record<Reason,string>={wrong_score:'Некоректний рахунок',wrong_match:'Інший матч',proof_invalid:'Доказ не підтверджує результат',other:'Інша причина — зверніться до організатора'};
export async function universalRequest<T>(cmd:UniversalRequest,file?:File):Promise<T>{
 let body:BodyInit,headers:HeadersInit|undefined;
 if(cmd.op==='submit'){const form=new FormData();form.append('command',JSON.stringify(cmd));if(file)form.append('file',file);body=form;}
 else{headers={'Content-Type':'application/json'};body=JSON.stringify(cmd);}
 const response=await fetch('/api/universal-requests',{method:'POST',headers,body,cache:'no-store'});
 const data=await response.json();
 if(!response.ok||!data.result)throw new Error(typeof data.error==='string'?data.error:'Операцію не підтверджено');
 return data.result as T;
}
export function EvidenceButton({command}:{command:{op:'player_evidence';playerId:string;id:string}|{op:'admin_evidence';orgId:string;id:string}}){
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=useRef(''),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(current.current)URL.revokeObjectURL(current.current);};},[]);
 async function open(){
  if(busy)return;setBusy(true);setError('');
  try{
   const r=await fetch('/api/universal-requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),cache:'no-store'});
   if(!r.ok||r.headers.get('content-type')!=='image/webp')throw new Error();
   const blob=await r.blob();if(blob.size>524288||blob.size<12||!mounted.current)throw new Error();
   if(current.current)URL.revokeObjectURL(current.current);
   current.current=URL.createObjectURL(blob);setUrl(current.current);
  }catch{if(mounted.current)setError('Не вдалося отримати доказ.');}finally{if(mounted.current)setBusy(false);}
 }
 function close(){if(current.current)URL.revokeObjectURL(current.current);current.current='';setUrl('');}
 return <div className="space-y-2">{url?<><button type="button" className={button} onClick={close}>Закрити скріншот</button>{/* Blob from verified, private endpoint only. */}<img src={url} alt="Скріншот результату" className="max-h-[75vh] w-full rounded-lg object-contain"/></>:<button type="button" className={button} disabled={busy} onClick={()=>void open()}>{busy?'Завантаження…':'Переглянути скріншот'}</button>}{error&&<p role="alert" className="text-red-300">{error}</p>}</div>;
}
export function SubmissionText({item}:{item:Submission}){
 return <><p className="text-xs text-slate-300">{item.organization} · {item.tournament} · {item.stage} · Матч {item.number}</p>
 <p className="break-words text-lg font-bold">{item.nameA} {item.goalsA} : {item.goalsB} {item.nameB}</p>
 {item.decider&&<p className="text-sm text-blue-200">Тай-брейк: {item.decider==='penalties'?'пенальті':item.decider==='golden_goal'?'золотий гол':'регламент'} · {item.winnerSide==='A'?item.nameA:item.nameB}</p>}
 <p className="text-sm text-slate-300">{stateLabels[item.state]} · {new Date(item.createdAt).toLocaleString('uk-UA')}</p>
 {item.reason&&<p className="text-amber-200">{reasons[item.reason]}</p>}
 {item.comment&&<p className="whitespace-pre-wrap break-words text-sm text-slate-200">{item.comment}</p>}
 </>;
}
export function Paging({page,more,busy,onPage}:{page:number;more:boolean;busy:boolean;onPage:(p:number)=>void}){
 return <div className="flex flex-wrap items-center gap-2"><button className={button} disabled={page===0||busy} onClick={()=>onPage(page-1)}>Назад</button><span className="text-sm text-slate-300">Сторінка {page+1}</span><button className={button} disabled={!more||busy} onClick={()=>onPage(page+1)}>Далі</button></div>;
}
