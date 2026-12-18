'use client';
import {useRef,useState} from 'react';
import type {OfficialScope,OfficialCommand,OfficialRequest,OfficialView} from '../../lib/universal-official-stage.mjs';
import type {StageNode} from '../../lib/universal-stage-engine.mjs';
import type {GameResult,Side} from '../../lib/universal-tournament-contract.mjs';
import type {ManualOrder} from '../../lib/universal-standings.mjs';
type WithoutHeader<T> = T extends OfficialCommand ? Omit<T,'id'|'expectedRevision'> : never;
type Action=WithoutHeader<OfficialCommand>;
type Preview={changes:{key:string;before:string;after:string;entryA:string|null;entryB:string|null;winner:string|null;games:{number:number;result:GameResult}[]}[];finalSummary:{standings:OfficialView['standings'];placements:OfficialView['placements']}|null;completeTournament:boolean};
const btn='min-h-10 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-40';
const field='min-h-10 min-w-0 rounded-lg border border-slate-600 bg-il-background px-2 py-2 text-il-text';
const statuses:Record<string,string>={waiting:'Очікує учасників',ready:'Готово до відкриття',open:'Відкрито',complete:'Завершено',bye:'Прохід без гри',scheduled:'Не зіграно',played:'Зіграно',technical_score:'Технічний рахунок',closed_unplayed:'Закрито без гри',cancelled:'Скасовано'};
async function post(req:OfficialRequest){
 const r=await fetch('/api/universal-stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),cache:'no-store'});
 const data=await r.json();if(!r.ok)throw new Error(data.error??'Операцію не підтверджено');return data;
}
export default function OfficialStagePanel({scope,catalog,onBack}:{scope:OfficialScope;catalog:{id:string;nickname:string}[];onBack:()=>Promise<void>}){
 const [view,setView]=useState<OfficialView|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selected,setSelected]=useState<{key:string;number:number}|null>(null);
 const [ga,setGa]=useState(''),[gb,setGb]=useState(''),[resultType,setResultType]=useState<'played'|'technical_score'|'closed_unplayed'>('played');
 const [decider,setDecider]=useState<'penalties'|'golden_goal'|'organizer_rule'>('penalties'),[winner,setWinner]=useState<Side>('A');
 const [cancelReason,setCancelReason]=useState('wrong_result');
 const [orders,setOrders]=useState<ManualOrder[]>([]);
 const [pending,setPending]=useState<{request:Extract<OfficialRequest,{op:'preview'|'apply'}>;preview:Preview}|null>(null);
 const lock=useRef(false);
 const label=(id:string|null)=>{const player=view?.entries.find(e=>e.id===id)?.playerId;return player?catalog.find(p=>p.id===player)?.nickname??player:'Очікується';};
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Операцію не підтверджено');}finally{setBusy(false);lock.current=false;}};
 const load=async(page=0)=>{const r=await post({...scope,op:'read',page});const v=r.view as OfficialView;setView(v);setSelected(null);setOrders(v.standings?.flatMap(g=>g.unresolved.map(order=>({groupNo:g.groupNo,order:[...order]})))??[]);};
 const begin=(action:Action)=>void run(async()=>{
  if(!view)return;
  const command={...action,id:crypto.randomUUID(),expectedRevision:view.revision} as OfficialCommand;
  const request={...scope,op:'preview' as const,page:view.page,tournamentRevision:view.tournamentRevision,command};
  const r=await post(request);
  if(!r.preview)throw new Error('Попередній перегляд недоступний');
  setPending({request,preview:r.preview});setNotice('');
 });
 const apply=()=>void run(async()=>{
  if(!pending)return;
  const r=await post({...pending.request,op:'apply'});
  if(!r.receipt)throw new Error('Збереження не підтверджено. Повторіть той самий запит.');
  setPending(null);setNotice('Операцію підтверджено.');await load(pending.request.page);
 });
 function edit(n:StageNode,number:number){
  setSelected({key:n.key,number});setGa('');setGb('');setResultType('played');setWinner('A');
 }
 const node=view?.nodes.find(n=>n.key===selected?.key);
 const drawn=ga!==''&&gb!==''&&Number(ga)===Number(gb);
 const needsGameDecider=node?.kind!=='table'&&node?.series!=='aggregate_two'&&drawn&&resultType==='played';
 const validScore=/^\d{1,2}$/.test(ga)&&/^\d{1,2}$/.test(gb);
 const sendScore=()=>{
  if(!selected||!node)return;
  let result:GameResult;
  if(resultType==='closed_unplayed')result={status:resultType,goalsA:null,goalsB:null,decider:null,winnerSide:null};
  else {if(!validScore||resultType==='technical_score'&&drawn)return;const a=Number(ga),b=Number(gb);result={status:resultType,goalsA:a,goalsB:b,decider:needsGameDecider?decider:null,winnerSide:a>b?'A':b>a?'B':needsGameDecider?winner:null};}
  begin({kind:'result',nodeKey:selected.key,number:selected.number,result});
 };
 const writable=view?.status==='published'&&view.tournamentStatus==='published'&&!busy&&!pending;
 return <section className="space-y-4 rounded-xl border border-il-border p-3 sm:p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Матчі та результати</h3><button className={field} disabled={busy||!!pending} onClick={()=>void run(onBack)}>Назад до турніру</button><button className={btn} disabled={busy||!!pending} onClick={()=>void run(()=>load(view?.page??0))}>{view?'Оновити':'Завантажити матчі'}</button></div>
  {error&&<p role="alert" className="rounded bg-red-950 p-3 text-red-200">{error}</p>}{notice&&<p role="status" className="text-green-300">{notice}</p>}
  {pending&&<div className="space-y-3 rounded-lg border border-amber-600 bg-il-background p-3">
   <strong>Підтвердження операції</strong>
   <p>Зміни позицій: {pending.preview.changes.length}. {pending.preview.completeTournament?'Турнір буде завершено.':pending.preview.finalSummary?'Етап буде завершено, підсумки зафіксовано.':''}</p>
   <div className="max-h-64 space-y-2 overflow-auto">{pending.preview.changes.slice(0,40).map(c=><div key={c.key} className="border-b border-il-border py-1">{c.key}: {label(c.entryA)} — {label(c.entryB)} · {statuses[c.before]} → {statuses[c.after]}{c.winner&&<span className="block">Переможець: {label(c.winner)}</span>}{c.games.map(g=><span key={g.number} className="block text-sm">Матч {g.number}: {g.result.goalsA===null?statuses[g.result.status]:g.result.goalsA+' : '+g.result.goalsB+' · '+statuses[g.result.status]}</span>)}</div>)}</div>
   {pending.preview.changes.length>40&&<p>Показано перші 40 змін.</p>}
   <div className="flex flex-wrap gap-2"><button className={btn} disabled={busy} onClick={apply}>Підтвердити та зберегти</button><button className={field} disabled={busy} onClick={()=>setPending(null)}>Закрити перегляд</button></div>
  </div>}
  {view&&<>
   <div className="flex flex-wrap items-center justify-between gap-2"><strong>{view.name} · {view.status==='completed'?'Завершено':'Триває'}</strong><div className="flex gap-2"><button className={field} disabled={busy||!!pending||view.page===0} onClick={()=>void run(()=>load(view.page-1))}>Назад</button><span className="self-center">{view.page+1}/{view.pages}</span><button className={field} disabled={busy||!!pending||view.page+1>=view.pages} onClick={()=>void run(()=>load(view.page+1))}>Далі</button></div></div>
   <label className="block text-sm">Причина скасування <select className={field} value={cancelReason} onChange={e=>setCancelReason(e.target.value)} disabled={!writable}><option value="wrong_result">Помилка в рахунку</option><option value="organizer_decision">Рішення організатора</option><option value="wrong_match">Помилково вибраний матч</option></select></label>
   <div className="space-y-3">{view.nodes.map(n=><div key={n.key} className="space-y-2 rounded-lg border border-il-border bg-il-background p-3">
    <div className="text-sm text-il-secondary">{n.kind==='table'?'Тур':n.kind==='final'?'Фінал · раунд':n.kind==='bronze'?'Третє місце · раунд':'Раунд'} {n.round}{n.groupNo&&' · Група '+n.groupNo} · {statuses[n.status]}</div>
    <div className="break-words font-semibold">{n.entryA?label(n.entryA):n.status==='bye'?'Без суперника':'Очікується'} — {n.entryB?label(n.entryB):n.status==='bye'?'Без суперника':'Очікується'}</div>
    {n.winner&&<div className="text-green-300">Переможець: {label(n.winner)}</div>}
    {n.decider&&<div>Переможець за тай-брейком: {label(n.winner)}</div>}
    {n.status==='ready'&&<div className="flex flex-wrap gap-2"><button disabled={!writable} className={btn} onClick={()=>begin({kind:'open',nodeKey:n.key})}>Відкрити пару</button><button disabled={!writable} className={field} onClick={()=>begin({kind:'open_round',round:n.round})}>Відкрити раунд</button></div>}
    {n.games.map(g=><div key={g.number} className="flex flex-wrap items-center justify-between gap-2 border-t border-il-border pt-2"><span>Матч {g.number}: {g.result.goalsA===null?statuses[g.result.status]:g.result.goalsA+' : '+g.result.goalsB+' · '+statuses[g.result.status]} {g.result.decider?' · тай-брейк':''}</span>
     <div className="flex flex-wrap gap-2">
     {g.result.status==='scheduled'&&n.status==='open'&&!n.needsDecider&&!n.needsDecision&&<button className={btn} disabled={!writable} onClick={()=>edit(n,g.number)}>Внести результат</button>}
     {g.result.status!=='scheduled'&&n.outcome!=='technical'&&<button className={field} disabled={!writable} onClick={()=>begin({kind:'revert_result',nodeKey:n.key,number:g.number,reason:cancelReason})}>Скасувати результат</button>}
     {g.result.status==='scheduled'&&view.reverts.filter(r=>r.nodeKey===n.key&&r.number===g.number).map(r=><button key={r.id} className={field} disabled={!writable} onClick={()=>begin({kind:'restore_result',nodeKey:n.key,number:g.number,eventId:r.id})}>Відновити результат</button>)}
     </div></div>)}
    {n.needsDecider&&<div className="flex flex-wrap gap-2"><select className={field} value={decider} onChange={e=>setDecider(e.target.value as typeof decider)}><option value="penalties">Пенальті</option><option value="golden_goal">Золотий гол</option><option value="organizer_rule">За регламентом</option></select>{(['A','B'] as const).map(side=><button key={side} className={btn} disabled={!writable} onClick={()=>begin({kind:'decide_tie',nodeKey:n.key,winnerSide:side,decider})}>Переміг {label(side==='A'?n.entryA:n.entryB)}</button>)}</div>}
    {n.kind!=='table'&&['open','ready'].includes(n.status)&&<details><summary className="cursor-pointer text-amber-200">Технічний прохід без рахунку</summary><div className="mt-2 flex flex-wrap gap-2">{(['A','B'] as const).map(side=><button key={side} disabled={!writable} className={field} onClick={()=>begin({kind:'technical_pass',nodeKey:n.key,winnerSide:side,reason:'organizer_decision'})}>Прохід: {label(side==='A'?n.entryA:n.entryB)}</button>)}</div></details>}
    {selected?.key===n.key&&<div className="space-y-3 rounded-lg border border-blue-700 p-3"><strong>Результат матчу {selected.number}</strong>
      <label className="block">Тип результату <select className={field} value={resultType} onChange={e=>setResultType(e.target.value as typeof resultType)}><option value="played">Зіграний матч</option><option value="technical_score">Технічний рахунок</option><option value="closed_unplayed">Закрити без гри</option></select></label>
      {resultType!=='closed_unplayed'&&<div className="grid grid-cols-2 gap-2"><label className="min-w-0 break-words">{label(n.entryA)}<input className={field+' block w-full'} inputMode="numeric" maxLength={2} value={ga} onChange={e=>setGa(e.target.value)}/></label><label className="min-w-0 break-words">{label(n.entryB)}<input className={field+' block w-full'} inputMode="numeric" maxLength={2} value={gb} onChange={e=>setGb(e.target.value)}/></label></div>}
      {needsGameDecider&&<div className="grid gap-2 sm:grid-cols-2"><label>Тай-брейк<select className={field+' w-full'} value={decider} onChange={e=>setDecider(e.target.value as typeof decider)}><option value="penalties">Пенальті</option><option value="golden_goal">Золотий гол</option><option value="organizer_rule">За регламентом</option></select></label><label>Переможець<select className={field+' w-full'} value={winner} onChange={e=>setWinner(e.target.value as Side)}><option value="A">{label(n.entryA)}</option><option value="B">{label(n.entryB)}</option></select></label></div>}
      <div className="flex flex-wrap gap-2"><button className={btn} disabled={!writable||(resultType!=='closed_unplayed'&&(!validScore||resultType==='technical_score'&&drawn))} onClick={sendScore}>Перевірити та підтвердити</button><button className={field} onClick={()=>setSelected(null)}>Закрити</button></div>
    </div>}
   </div>)}</div>
   {view.standings?.map(g=><div key={g.groupNo??0} className="overflow-auto"><h4 className="font-semibold">{g.groupNo?'Група '+g.groupNo:'Таблиця ліги'}</h4><table className="w-full whitespace-nowrap text-sm"><thead><tr>{['М','Гравець','І','В','Н','П','РГ','О'].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{g.rows.map(r=><tr key={r.entryId} className="border-b border-il-border"><td className="p-2">{r.rank}{r.tied?'=':''}</td><td>{label(r.entryId)}</td><td>{r.played}</td><td>{r.wins}</td><td>{r.draws}</td><td>{r.losses}</td><td>{r.goalDifference}</td><td>{r.points}</td></tr>)}</tbody></table></div>)}
   {view.terminal&&view.status==='published'&&<div className="space-y-3 border-t border-il-border pt-3">{orders.length>0&&<p>Учасники з рівними показниками: встановіть остаточний порядок та підтвердіть завершення.</p>}{orders.map((o,i)=><div key={i} className="space-y-1">{o.order.map((id,j)=><div key={id} className="flex items-center gap-2"><span>{j+1}. {label(id)}</span>{([-1,1] as const).map(d=><button key={d} className={field} disabled={!writable||j+d<0||j+d>=o.order.length} onClick={()=>setOrders(prev=>prev.map((x,k)=>{if(k!==i)return x;const order=[...x.order];[order[j],order[j+d]]=[order[j+d],order[j]];return {...x,order};}))}>{d===-1?'↑':'↓'}</button>)}</div>)}</div>)}<button className={btn} disabled={!writable} onClick={()=>begin({kind:'finalize',manualOrders:orders})}>Завершити етап</button></div>}
   {view.placements&&<div className="space-y-1"><strong>Підсумки</strong><p>Переможець: {label(view.placements.champion)}</p><p>Фіналіст: {label(view.placements.runnerUp)}</p>{view.placements.third&&<p>Третє місце: {label(view.placements.third)}</p>}</div>}
   {view.status==='completed'&&view.allStagesCompleted&&view.tournamentStatus==='published'&&<button className={btn} disabled={busy||!!pending} onClick={()=>begin({kind:'complete_tournament'})}>Завершити весь турнір</button>}
  </>}
 </section>;
}
