'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PlayerEmblem from '../../../components/PlayerEmblem';
import { canApproveInterseasonGame, filterInterseasonAdminNodes, makeInterseasonAdminCommand, type AdminNode, type AdminView } from '../../../lib/interseason-admin-view.mjs';
import DQControl from './DQControl';
import type { DQRequest } from '../../../lib/interseason-disqualification-plan.mjs';
import InterseasonRevertControl, { type RevertApply } from './InterseasonRevertControl';
import InterseasonReplacementControl from './InterseasonReplacementControl';
import type { ReplacementRequest } from '../../../lib/interseason-replacement-plan.mjs';
import type { RevertRequest } from '../../../lib/interseason-revert-plan.mjs';
import { officialResultWouldDraw } from '../../../lib/interseason-result-plan.mjs';

import { prepareAdminScores, submitAdminScores, type ScoreDraft } from '../../../lib/interseason-admin-score-batch.mjs';

type EventItem = {slug:string; title:string; status:string; participant_count:number};
type ReadResponse = {events:EventItem[]; view:AdminView|null; emblems:Record<string,string>};
type ResultRequest = ReturnType<typeof makeInterseasonAdminCommand>;
const control = 'min-w-0 rounded-xl border border-white/15 bg-[#0b1729] px-3 py-2 text-sm text-white disabled:opacity-50';
const button = 'rounded-xl border border-blue-400/30 bg-blue-500/10 px-4 py-2 text-sm font-bold text-blue-200 hover:bg-blue-500/20 disabled:cursor-not-allowed disabled:opacity-40';
const labels:Record<string,string> = {disqualified:'Дискваліфіковано',ready:'Доступне', 'in-progress':'Частково зіграно', complete:'Завершено', waiting:'Очікує суперників', bye:'Автопрохід', empty:'Без матчу', 'tie-break-required':'Потрібне виправлення рахунку', conditional:'За потреби', 'not-needed':'Не проводиться'};
const nameOf = (view:AdminView,id:string|null) => id ? view.names[id] ?? id : '—';
async function fetchView(slug:string,signal?:AbortSignal):Promise<ReadResponse> {
  const url = '/api/admin/interseason-results-view' + (slug ? `?slug=${encodeURIComponent(slug)}` : '');
  const response = await fetch(url,{cache:'no-store',credentials:'same-origin',signal});
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error==='string'?data.error:'Не вдалося отримати стан турніру');
  if (!Array.isArray(data.events) || !('view' in data) || !data.emblems) throw new Error('Некоректна відповідь сервера');
  return data;
}
function Player({id,view,emblems}:{id:string|null;view:AdminView;emblems:Record<string,string>}) {
  const name = nameOf(view,id);
  return <div className="flex min-w-0 flex-col items-center gap-2 text-center"><PlayerEmblem nickname={name} initials={name.slice(0,2).toUpperCase()} src={id && Object.hasOwn(emblems,id) ? emblems[id] : null}/><span className="max-w-full break-words text-sm font-bold">{name}</span></div>;
}
type ScoreSave=(view:AdminView,node:AdminNode,drafts:ScoreDraft[],password:string)=>Promise<void>;
function ScoreEditor({view,node,busy,onSave}:{view:AdminView;node:AdminNode;busy:boolean;onSave:ScoreSave}) {
  const [drafts,setDrafts]=useState<ScoreDraft[]>(()=>node.matches.filter(g=>canApproveInterseasonGame(view,node,g)).map(g=>({leg:g.leg_number,a:'',b:''})));
  const [password,setPassword]=useState('');
  const [localError,setLocalError]=useState('');
  const valid=(d:ScoreDraft)=>/^\d{1,2}$/.test(d.a)&&/^\d{1,2}$/.test(d.b);
  function change(leg:1|2,key:'a'|'b',value:string){setLocalError('');setDrafts(old=>old.map(d=>d.leg===leg?{...d,[key]:value}:d));}
  function reason(items:ScoreDraft[]){if(!items.length||!items.every(valid))return '';try{prepareAdminScores(view,node,items);return '';}catch(e){return e instanceof Error?e.message:'Запис недоступний';}}
  async function submit(items:ScoreDraft[]){
    if(busy||!password||!items.every(valid))return;
    const issue=reason(items);if(issue){setLocalError(issue);return;}
    const bodies=prepareAdminScores(view,node,items);
    if(!window.confirm('Підтвердити офіційні результати?\n'+bodies.map(({command:c})=>`Матч ${c.legNumber}: ${nameOf(view,c.playerA)} ${c.goalsA}:${c.goalsB} ${nameOf(view,c.playerB)}`).join('\n')))return;
    const secret=password;setPassword('');setLocalError('');await onSave(view,node,items,secret);
  }
  const combined=drafts.length===2;
  const batchReason=combined?reason(drafts):'';
  if(!drafts.length)return null;
  return <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-[#07101d] p-2 sm:p-3">
    <legend className="px-1 text-sm font-bold text-blue-200">Внесення результатів</legend>
    {drafts.map(d=>{const g=node.matches.find(g=>g.leg_number===d.leg)!;const drawn=valid(d)&&officialResultWouldDraw(node.legs,node.matches,{...g,status:'approved',goals_a:Number(d.a),goals_b:Number(d.b)});return <div key={d.leg} className="space-y-2 border-b border-white/10 pb-3">
      <p className="text-xs font-bold text-slate-400">Матч {d.leg}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_3rem_auto_3rem_minmax(0,1fr)] items-center gap-1 sm:gap-2">
        <span className="min-w-0 break-all text-right text-xs font-semibold sm:text-sm">{nameOf(view,g.player_a_id)}</span>
        <input aria-label={`Голи ${nameOf(view,g.player_a_id)}, ${node.id} матч ${d.leg}`} className={`${control} h-11 w-full px-1 text-center text-lg font-black`} type="text" inputMode="numeric" maxLength={2} value={d.a} onChange={e=>change(d.leg,'a',e.target.value)} />
        <span>:</span>
        <input aria-label={`Голи ${nameOf(view,g.player_b_id)}, ${node.id} матч ${d.leg}`} className={`${control} h-11 w-full px-1 text-center text-lg font-black`} type="text" inputMode="numeric" maxLength={2} value={d.b} onChange={e=>change(d.leg,'b',e.target.value)} />
        <span className="min-w-0 break-all text-xs font-semibold sm:text-sm">{nameOf(view,g.player_b_id)}</span>
      </div>
      {drawn&&<p role="alert" className="text-xs text-amber-200">Підсумок нічийний. Врахуйте золотий гол; якщо останній матч уже підтверджено, спочатку безпечно скасуйте його.</p>}
    </div>;})}
    <label className="block text-xs text-slate-300">Пароль адміністратора<input type="password" autoComplete="off" maxLength={512} className={`${control} mt-1 min-h-11 w-full`} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <div className={`grid gap-2 ${combined?'sm:grid-cols-2':''}`}>{drafts.map(d=><button key={d.leg} type="button" className={`${button} min-h-11 w-full`} disabled={!valid(d)||!!reason([d])||!password||busy} onClick={()=>void submit([d])}>Підтвердити матч {d.leg}</button>)}</div>
    {combined&&<><p className="text-xs text-slate-400">Обидва матчі записуються послідовно. Якщо перший не підтверджено або стан змінився, другий не надсилається.</p>{batchReason&&<p role="alert" className="text-xs text-amber-200">{batchReason}</p>}<button type="button" className={`${button} min-h-11 w-full bg-blue-600/30`} disabled={busy||!password||!drafts.every(valid)||!!batchReason} onClick={()=>void submit(drafts)}>Підтвердити обидва результати</button></>}
    {localError&&<p role="alert" className="text-xs text-amber-200">{localError}</p>}
    <p className="text-xs text-slate-400">Офіційний рахунок останнього матчу включає золотий гол, якщо він знадобився. Окремий матч не додається.</p>
  </fieldset>;
}
function TieCard({view,node,emblems,busy,editorEpoch,onSave,onRevert,onDQ}:{onDQ?:(body:DQRequest,password:string)=>Promise<void>;view:AdminView;node:AdminNode;emblems:Record<string,string>;busy:boolean;editorEpoch:number;onSave:ScoreSave;onRevert?:RevertApply}) {
  const [expanded,setExpanded]=useState(false);
  const editable=node.matches.some(g=>canApproveInterseasonGame(view,node,g));
  return <article data-il-tie={node.id} className="min-w-0 space-y-3 self-start rounded-2xl border border-blue-400/20 bg-[#0b1729] p-3 sm:p-4">
    <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-bold text-blue-300">{node.id} · {node.legs===1?'1 матч':'2 матчі'}</span><span className={node.status==='tie-break-required'?'text-amber-300':'text-slate-300'}>{labels[node.status]??node.status}</span></div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
      <Player id={node.playerA} view={view} emblems={emblems}/><div className="text-center"><p className="text-xs text-slate-400">Сумарно</p><p className="whitespace-nowrap text-xl font-black">{node.aggregateA??'–'} : {node.aggregateB??'–'}</p></div><Player id={node.playerB} view={view} emblems={emblems}/>
    </div>
    {node.winnerId&&<p className="text-center text-xs font-bold text-emerald-300">{node.status==='bye'?'Автопрохід':'Переможець'}: {nameOf(view,node.winnerId)}</p>}
    {node.status==='tie-break-required'&&<p className="rounded-lg bg-amber-400/10 p-2 text-xs text-amber-200">Виявлено нічийний підсумок. Скасуйте результат останнього матчу і внесіть офіційний рахунок із золотим голом.</p>}
    {node.matches.map(g=><div key={g.leg_number} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg bg-[#07101d] px-2 py-2 text-xs"><span className="min-w-0 break-all text-right">{nameOf(view,g.player_a_id)}</span><span className="text-center"><span className="block text-[10px] text-slate-400">Матч {g.leg_number}</span><b className={g.status==='approved'?'text-emerald-300':'text-slate-400'}>{g.goals_a??'–'} : {g.goals_b??'–'}</b></span><span className="min-w-0 break-all">{nameOf(view,g.player_b_id)}</span></div>)}
    {onDQ&&<DQControl key={view.revision} view={view} node={node} busy={busy} onApply={onDQ}/>}
    {node.status!=='disqualified'&&node.matches.length>0&&(editable||onRevert&&node.matches.some(g=>g.status==='approved')&&view.status==='active')&&<button type="button" aria-expanded={expanded} disabled={busy} className={`${button} min-h-11 w-full`} onClick={()=>setExpanded(v=>!v)}>{expanded?'Згорнути':editable?'Внести результат':'Дії з результатами'}</button>}
    {node.status!=='disqualified'&&expanded&&<div key={`${view.revision}:${editorEpoch}`} className="space-y-2"><ScoreEditor view={view} node={node} busy={busy} onSave={onSave}/>{onRevert&&node.matches.filter(g=>g.status==='approved').map(g=><div key={g.leg_number} className="rounded-lg border border-white/10 p-2"><p className="text-xs text-slate-300">Матч {g.leg_number}: {g.goals_a}:{g.goals_b}</p><InterseasonRevertControl view={view} game={g} busy={busy} onApply={onRevert}/></div>)}</div>}
  </article>;
}
export default function InterseasonResultsManager({dqAllowed,revertEnabled,replacementEnabled}:{dqAllowed:boolean;revertEnabled:boolean;replacementEnabled:boolean}) {
  const [data,setData]=useState<ReadResponse|null>(null); const [slug,setSlug]=useState('');
  const [editorEpoch,setEditorEpoch]=useState(0);
  const [busy,setBusy]=useState(true); const lock=useRef(true);
  const [message,setMessage]=useState(''); const [error,setError]=useState('');
  const [bracket,setBracket]=useState(''); const [round,setRound]=useState(''); const [status,setStatus]=useState('open'); const [query,setQuery]=useState('');
  function accept(next:ReadResponse) {setData(next);setSlug(next.view?.slug??'');}
  useEffect(()=>{
    const abort=new AbortController();
    fetchView('',abort.signal).then(next=>{if(!abort.signal.aborted)accept(next);}).catch(()=>{if(!abort.signal.aborted)setError('Не вдалося завантажити турніри. Перевірте доступ та оновіть.');}).finally(()=>{if(!abort.signal.aborted){lock.current=false;setBusy(false);}});
    return ()=>abort.abort();
  },[]);
  async function refresh(nextSlug:string) {
    if(lock.current)return; lock.current=true;setBusy(true);setError('');setMessage('');setSlug(nextSlug);if(nextSlug!==slug)setData(null);
    try {const next=await fetchView(nextSlug);if(nextSlug&&next.view?.slug!==nextSlug)throw new Error('Турнір не знайдено');if(nextSlug===slug)acceptAfterWrite(next);else accept(next);} catch(e){setData(null);setError(e instanceof Error?e.message:'Не вдалося оновити стан');}
    finally{lock.current=false;setBusy(false);}
  }
  const anchor=useRef<{id:string;top:number}|null>(null);
  const [replacementOpen,setReplacementOpen]=useState(false);
  function acceptAfterWrite(next:ReadResponse) {
    const visible=new Set(next.view?filterInterseasonAdminNodes(next.view,bracket,round,status,query).map(n=>n.id):[]);
    const cards=Array.from(document.querySelectorAll<HTMLElement>('[data-il-tie]'));
    const candidate=cards.filter(el=>visible.has(el.dataset.ilTie??'')&&el.getBoundingClientRect().bottom>0).sort((a,b)=>Math.abs(a.getBoundingClientRect().top)-Math.abs(b.getBoundingClientRect().top))[0];
    anchor.current=candidate?{id:candidate.dataset.ilTie!,top:candidate.getBoundingClientRect().top}:null;
    setEditorEpoch(v=>v+1);accept(next);
  }
  useLayoutEffect(()=>{const saved=anchor.current;anchor.current=null;if(!saved)return;const el=Array.from(document.querySelectorAll<HTMLElement>('[data-il-tie]')).find(e=>e.dataset.ilTie===saved.id);if(el)window.scrollBy(0,el.getBoundingClientRect().top-saved.top);},[data]);
  async function write(body:ResultRequest|RevertRequest|ReplacementRequest|DQRequest,password:string) {
    const dq=body.command.kind==='double-disqualify'||body.command.kind==='undo-double-disqualification';
    const reverting=body.command.kind==='revert-game';
    const replacing=body.command.kind==='replace-player';
    const response=await fetch(dq?'/api/admin/interseason-dq':replacing?'/api/admin/interseason-replace':reverting?'/api/admin/interseason-revert':'/api/admin/interseason-results',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,password})});
    const result=await response.json();
    if(!response.ok||result.success!==true)throw new Error(typeof result.error==='string'?result.error:'Не вдалося підтвердити результат');
    return result.revision;
  }
  async function verifyAfterWrite(slug:string,confirmed:boolean){
    try {const next=await fetchView(slug);if(!next.view||next.view.slug!==slug)throw new Error('Missing view');acceptAfterWrite(next);}
    catch {setData(null);setError(confirmed?'Операцію підтверджено сервером, але стан не оновлено. Натисніть «Оновити».':'Не вдалося перевірити актуальний стан. Запис заблоковано до оновлення.');}
    finally{lock.current=false;setBusy(false);}
  }
  async function save(body:ResultRequest|RevertRequest|ReplacementRequest|DQRequest,password:string) {
    const dq=body.command.kind==='double-disqualify'||body.command.kind==='undo-double-disqualification';
    const reverting=body.command.kind==='revert-game';
    const replacing=body.command.kind==='replace-player';
    if(dq&&!dqAllowed||reverting&&!revertEnabled||replacing&&!replacementEnabled)return;
    if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');
    let confirmed=false;
    try {await write(body,password);confirmed=true;setMessage(dq?'Зміни дискваліфікації збережено.':replacing?'Учасника замінено.':reverting?'Результат скасовано.':'Результат підтверджено.');}
    catch(e){setError(`${e instanceof Error?e.message:'Помилка запиту'}. Стан буде перевірено повторно; автоматичного повтору запису немає.`);}
    finally {await verifyAfterWrite(body.slug,confirmed);}
  }
  async function saveScores(current:AdminView,node:AdminNode,drafts:ScoreDraft[],password:string){
    if(lock.current||!password||data?.view!==current)return;
    lock.current=true;setBusy(true);setError('');setMessage('');let confirmed=0;
    try {
      const result=await submitAdminScores(current,node,drafts,body=>write(body,password),async slug=>(await fetchView(slug)).view);
      confirmed=result.confirmed;
      if(confirmed)setMessage(`Сервер підтвердив ${confirmed} з ${drafts.length} матчів.`);
      if(result.error)setError(`${result.error}. Перевіряємо офіційний стан. Автоматичного повтору запису немає.`);
    }catch(e){setError(e instanceof Error?e.message:'Помилка запиту');}
    finally {await verifyAfterWrite(current.slug,confirmed>0);}
  }
  const view=data?.view;
  const rounds=view?[...new Set(view.nodes.filter(n=>!bracket||n.bracket===bracket).map(n=>n.round))].sort((a,b)=>a-b):[];
  const nodes=view?filterInterseasonAdminNodes(view,bracket,round,status,query):[];
  return <main className="min-h-screen bg-[#030711] text-white">
    <section className="mx-auto max-w-[1600px] space-y-4 px-3 py-4 sm:px-6 sm:py-6">
      <h1 className="text-xl font-black sm:text-3xl">Управління міжсезонними матчами</h1>
      <div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-sm text-slate-300">Турнір<select className={`${control} mt-1 w-full`} value={slug} disabled={busy||!data?.events.length} onChange={e=>{setBracket('');setRound('');setStatus('open');setQuery('');setReplacementOpen(false);void refresh(e.target.value);}}><option value="" disabled>Оберіть турнір</option>{data?.events.map(e=><option key={e.slug} value={e.slug}>{e.title} · {e.participant_count} · {e.status==='completed'?'завершено':'триває'}</option>)}</select></label><button className={button} disabled={busy} onClick={()=>void refresh('')}>Оновити список</button><button className={button} disabled={busy||!slug} onClick={()=>void refresh(slug)}>Оновити</button></div>
      <div className="sticky top-0 z-10 space-y-1 bg-[#030711]" aria-live="polite">{busy&&<p role="status" className="rounded-lg bg-[#0b1729] p-2 text-sm text-blue-200">Обробка запиту…</p>}{(message||error)&&<div className="flex items-start gap-2 rounded-lg border border-white/10 bg-[#0b1729] p-2"><div className="min-w-0 flex-1 space-y-1">{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}{error&&<p role="alert" className="break-words text-sm text-amber-200">{error}</p>}</div><button type="button" aria-label="Закрити повідомлення" className="min-h-11 min-w-11 text-slate-300" disabled={busy} onClick={()=>{setMessage('');setError('');}}>×</button></div>}</div>
      {!busy&&data&&!data.events.length&&<p className="rounded-xl border border-white/10 p-4 text-slate-300">Опублікованих міжсезонних турнірів ще немає.</p>}
      {view&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-black">{view.title}</h2><span className="text-xs text-slate-400">Версія {view.revision} · {view.status==='completed'?'Завершено':'Триває'}</span></div>
        {view.status==='completed'&&<p className="text-sm font-bold text-amber-300">{view.championId?'Чемпіон — '+nameOf(view,view.championId)+(view.finalistId?' · Фіналіст — '+nameOf(view,view.finalistId):' · Без фіналіста'):'Без переможця'}. Внесення рахунків закрито.</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Підтверджено матчів',view.counts.approved],['Доступно матчів',view.counts.scheduled],['Очікують пар',view.counts.waiting],['Потрібне виправлення',view.counts.unresolved]].map(([label,count])=><div key={label} className="rounded-xl border border-white/10 bg-[#0b1729] p-3"><p className="text-xs text-slate-400">{label}</p><p className="text-2xl font-black">{count}</p></div>)}</div>
        {replacementEnabled&&<div className="rounded-xl border border-white/10 p-2"><button type="button" className={`${button} min-h-11 w-full sm:w-auto`} aria-expanded={replacementOpen} disabled={busy} onClick={()=>setReplacementOpen(v=>!v)}>{replacementOpen?'Згорнути заміну':'Заміна учасника'}</button>{replacementOpen&&<InterseasonReplacementControl key={`${view.slug}:${view.revision}:${editorEpoch}`} view={view} busy={busy} onApply={save}/>}</div>}
        <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4"><label className="text-xs text-slate-300">Сітка<select className={`${control} mt-1 w-full`} value={bracket} onChange={e=>{setBracket(e.target.value);setRound('');}}><option value="">Усі сітки</option><option value="U">Верхня</option><option value="L">Нижня</option><option value="G">Гранд-фінал</option></select></label><label className="text-xs text-slate-300">Раунд<select className={`${control} mt-1 w-full`} value={round} onChange={e=>setRound(e.target.value)}><option value="">Усі раунди</option>{rounds.map(r=><option key={r} value={r}>{r}</option>)}</select></label><label className="text-xs text-slate-300">Статус<select className={`${control} mt-1 w-full`} value={status} onChange={e=>setStatus(e.target.value)}><option value="">Усі статуси</option><option value="open">Доступні та частково зіграні</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="col-span-2 text-xs text-slate-300 lg:col-span-1">Пошук гравця або пари<input className={`${control} mt-1 w-full`} value={query} maxLength={128} onChange={e=>setQuery(e.target.value)} placeholder="Нік або U1-2"/></label></fieldset>
        <p className="text-xs text-slate-400">Протистоянь: {nodes.length}. Порядок гравців у другому матчі зворотний; вводьте рахунок відповідно до підписів.</p>
        {!nodes.length&&<p className="text-sm text-slate-300">За вибраними фільтрами протистоянь немає.</p>}
        <div className="grid items-start gap-3 xl:grid-cols-2" key={view.slug}>{nodes.map(node=><TieCard key={node.id} view={view} node={node} emblems={data?.emblems??{}} busy={busy} editorEpoch={editorEpoch} onDQ={dqAllowed&&view.slug==='iron-cup-ukraine'?save:undefined} onSave={saveScores} onRevert={revertEnabled?save:undefined}/>)}</div>
      </>}
    </section></main>;
}
