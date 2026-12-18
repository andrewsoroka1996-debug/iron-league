'use client';
import {useRef,useState,type FormEvent} from 'react';
import type {GameResult} from '../../lib/universal-tournament-contract.mjs';
import type {Match,Submission,SubmitRequest} from '../../lib/universal-requests.mjs';
import {button,field,panel,Paging,SubmissionText,EvidenceButton,universalRequest} from '../account-ui/UniversalRequestUI';
type Page<T>={items:T[];more:boolean};
const statuses:Record<Match['status'],string>={scheduled:'Очікується результат',played:'Підтверджено',technical_score:'Технічний результат',closed_unplayed:'Закрито без гри',cancelled:'Не проводиться'};
function SubmitForm({game,playerId,onSaved}:{game:Match;playerId:string;onSaved:()=>Promise<void>}){
 const [a,setA]=useState(''),[b,setB]=useState(''),[side,setSide]=useState<'A'|'B'>('A'),[decider,setDecider]=useState<NonNullable<GameResult['decider']>>('penalties');
 const [file,setFile]=useState<File>(),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),retry=useRef<{key:string;id:string}|null>(null);
 const needs=game.kind!=='table'&&game.series!=='aggregate_two'&&a!==''&&b!==''&&Number(a)===Number(b);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(lock.current)return;
  if(!/^\d{1,2}$/.test(a)||!/^\d{1,2}$/.test(b)||(game.requiredEvidence&&!file)){setError('Введіть рахунок і додайте обов’язковий скріншот.');return;}
  if(file&&file.size>3*1024*1024){setError('Скріншот має бути не більше 3 МБ.');return;}
  const goalsA=Number(a),goalsB=Number(b);
  const base:Omit<SubmitRequest,'id'>={op:'submit',playerId,orgId:game.orgId,gameId:game.gameId,gameRevision:game.gameRevision,previousId:game.pendingId,goalsA,goalsB,decider:needs?decider:null,winnerSide:goalsA>goalsB?'A':goalsB>goalsA?'B':needs?side:null,comment:comment.trim()||null};
  if(!confirm(game.pendingId?'Подати нову версію заявки? Попередня залишиться в історії.':'Надіслати рахунок на адміністративне підтвердження?'))return;
  // Same exact form can retry with the same ID. Changing an input resets it.
  const key=JSON.stringify(base);
  if(!retry.current||retry.current.key!==key)retry.current={key,id:crypto.randomUUID()};
  const cmd:SubmitRequest={...base,id:retry.current.id};
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const r=await universalRequest<{id:string;state:string}>(cmd,file);if(r.id!==cmd.id)throw new Error('Подання не підтверджено');setNotice('Стан заявки оновлено.');await onSaved();}
  catch(e){setError(e instanceof Error?e.message:'Не вдалося підтвердити подання. Оновіть матч.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <form className="space-y-3 rounded-xl border border-blue-400/20 p-3" onSubmit={submit}>
  <div className="grid grid-cols-2 gap-3"><label className="min-w-0 break-words text-sm">{game.nameA}<input className={field} value={a} onChange={e=>setA(e.target.value)} inputMode="numeric" maxLength={2} required/></label><label className="min-w-0 break-words text-sm">{game.nameB}<input className={field} value={b} onChange={e=>setB(e.target.value)} inputMode="numeric" maxLength={2} required/></label></div>
  {needs&&<div className="grid gap-2 sm:grid-cols-2"><label>Тай-брейк<select className={field} value={decider} onChange={e=>setDecider(e.target.value as NonNullable<GameResult['decider']>)}><option value="penalties">Пенальті</option><option value="golden_goal">Золотий гол</option><option value="organizer_rule">За регламентом</option></select></label><label>Переможець<select className={field} value={side} onChange={e=>setSide(e.target.value as 'A'|'B')}><option value="A">{game.nameA}</option><option value="B">{game.nameB}</option></select></label></div>}
  <label className="block text-sm">Скріншот {game.requiredEvidence?'(обов’язково)':'(необов’язково)'}<input className={field} type="file" accept="image/jpeg,image/png,image/webp" required={game.requiredEvidence} onChange={e=>{retry.current=null;setFile(e.target.files?.[0]);}}/></label>
  <label className="block text-sm">Коментар (необов’язково)<textarea className={field} maxLength={1000} rows={2} value={comment} onChange={e=>setComment(e.target.value)}/></label>
  <button className={button} disabled={busy} type="submit">{busy?'Надсилання…':game.pendingId?'Подати нову версію':'Подати результат'}</button>
  {error&&<p className="text-red-300" role="alert">{error}</p>}{notice&&<p role="status" className="text-green-300">{notice}</p>}
 </form>;
}
export default function UniversalCabinetRequests({playerId,mode}:{playerId:string;mode:'matches'|'history'}){
 const [page,setPage]=useState(0),[data,setData]=useState<Page<Match|Submission>|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState('');
 const lock=useRef(false);
 async function load(p:number){if(lock.current)return;lock.current=true;setBusy(true);setError('');setSelected('');
  try{const result=await universalRequest<Page<Match|Submission>>({op:mode,playerId,page:p});setData(result);setPage(p);}
  catch(e){setData(null);setError(e instanceof Error?e.message:'Не вдалося завантажити дані');}
  finally{setBusy(false);lock.current=false;}
 }
 return <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold">{mode==='matches'?'Матчі універсальних турнірів':'Заявки універсальних турнірів'}</h3><button className={button} disabled={busy} onClick={()=>void load(data?page:0)}>{busy?'Завантаження…':data?'Оновити':'Показати'}</button></div>
 {error&&<p role="alert" className="text-red-300">{error}</p>}
 {data&&data.items.length===0&&<p className="text-sm text-slate-300">{mode==='matches'?'Матчів поки немає.':'Заявок поки немає.'}</p>}
 {data&&mode==='matches'&&(data.items as Match[]).map(g=><article key={g.orgId+g.gameId} className="space-y-2 rounded-lg border border-white/10 p-3">
  <p className="text-xs text-blue-200">{g.organization} · {g.tournament} · {g.stage} · Раунд {g.round} · Матч {g.number}</p>
  <p className="break-words font-bold">{g.nameA} {g.goalsA===null?'—':g.goalsA+' : '+g.goalsB} {g.nameB}</p>
  <p className="text-sm text-slate-300">{g.status==='scheduled'&&g.slotStatus==='ready'?'Матч ще не відкрито':statuses[g.status]}</p>
  {g.pendingId&&g.status==='scheduled'&&<p className="text-sm text-amber-200">Заявлено {g.pendingGoalsA} : {g.pendingGoalsB} — очікує перевірки</p>}
  {g.status==='scheduled'&&g.slotStatus==='open'&&<><button type="button" className={button} onClick={()=>setSelected(selected===g.gameId?'':g.gameId)}>{selected===g.gameId?'Закрити':g.pendingId?'Нова версія':'Подати результат'}</button>{selected===g.gameId&&<SubmitForm game={g} playerId={playerId} onSaved={()=>load(page)}/>}</>}
 </article>)}
 {data&&mode==='history'&&(data.items as Submission[]).map(r=><article key={r.id} className="space-y-2 rounded-lg border border-white/10 p-3"><SubmissionText item={r}/>{r.evidenceAvailable&&<EvidenceButton command={{op:'player_evidence',playerId,id:r.id}}/>}</article>)}
 {data&&<Paging page={page} more={data.more} busy={busy} onPage={p=>void load(p)}/>}
 </section>;
}
