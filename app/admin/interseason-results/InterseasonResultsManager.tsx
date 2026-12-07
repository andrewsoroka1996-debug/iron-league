'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import PlayerEmblem from '../../../components/PlayerEmblem';
import { canApproveInterseasonGame, filterInterseasonAdminNodes, makeInterseasonAdminCommand, type AdminNode, type AdminView } from '../../../lib/interseason-admin-view.mjs';
import InterseasonRevertControl, { type RevertApply } from './InterseasonRevertControl';
import InterseasonReplacementControl from './InterseasonReplacementControl';
import type { ReplacementRequest } from '../../../lib/interseason-replacement-plan.mjs';
import type { RevertRequest } from '../../../lib/interseason-revert-plan.mjs';
import { officialResultWouldDraw, type InterseasonGame } from '../../../lib/interseason-result-plan.mjs';

type EventItem = {slug:string; title:string; status:string; participant_count:number};
type ReadResponse = {events:EventItem[]; view:AdminView|null; emblems:Record<string,string>};
type ResultRequest = ReturnType<typeof makeInterseasonAdminCommand>;
const control = 'min-w-0 rounded-xl border border-white/15 bg-[#0b1729] px-3 py-2 text-sm text-white disabled:opacity-50';
const button = 'rounded-xl border border-blue-400/30 bg-blue-500/10 px-4 py-2 text-sm font-bold text-blue-200 hover:bg-blue-500/20 disabled:cursor-not-allowed disabled:opacity-40';
const labels:Record<string,string> = {ready:'Доступне', 'in-progress':'Частково зіграно', complete:'Завершено', waiting:'Очікує суперників', bye:'Автопрохід', empty:'Без матчу', 'tie-break-required':'Потрібне виправлення рахунку', conditional:'За потреби', 'not-needed':'Не проводиться'};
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
function GameForm({view,node,game,busy,onSave,onRevert}:{view:AdminView;node:AdminNode;game:InterseasonGame;busy:boolean;onSave:(body:ResultRequest,password:string)=>Promise<void>;onRevert?:RevertApply}) {
  const [a,setA]=useState(''); const [b,setB]=useState(''); const [password,setPassword]=useState('');
  const editable = canApproveInterseasonGame(view,node,game);
  const valid = /^\d{1,2}$/.test(a) && /^\d{1,2}$/.test(b);
  const drawn = valid && officialResultWouldDraw(node.legs,node.matches,{...game,goals_a:Number(a),goals_b:Number(b),status:'approved'});
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !editable || !valid || drawn || !password) return;
    const body = makeInterseasonAdminCommand(view,node,game,a,b);
    if (!window.confirm(`Підтвердити ${node.id}, матч ${game.leg_number}: ${nameOf(view,game.player_a_id)} ${a}:${b} ${nameOf(view,game.player_b_id)}?`)) return;
    const secret = password; setPassword('');
    await onSave(body,secret);
  }
  return <div className="space-y-2 rounded-xl border border-white/10 bg-[#07101d] p-3">
    <p className="text-xs font-bold text-slate-400">Матч {game.leg_number} · {game.status==='approved'?'Підтверджено':'Очікує результату'}</p>
    <p className="break-words text-sm">{nameOf(view,game.player_a_id)} — {nameOf(view,game.player_b_id)}</p>
    {game.status==='approved'?<><p className="text-lg font-black text-emerald-300">{game.goals_a} : {game.goals_b}</p>{onRevert&&<InterseasonRevertControl view={view} game={game} busy={busy} onApply={onRevert}/>}</>:editable?<form onSubmit={submit} className="space-y-2" autoComplete="off">
      <fieldset disabled={busy} className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 text-xs text-slate-300">Голи: {nameOf(view,game.player_a_id)}<input aria-label={`Голи ${nameOf(view,game.player_a_id)}, ${node.id} матч ${game.leg_number}`} className={`${control} mt-1 w-full`} type="text" inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} required value={a} onChange={e=>setA(e.target.value)}/></label>
          <label className="min-w-0 text-xs text-slate-300">Голи: {nameOf(view,game.player_b_id)}<input aria-label={`Голи ${nameOf(view,game.player_b_id)}, ${node.id} матч ${game.leg_number}`} className={`${control} mt-1 w-full`} type="text" inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} required value={b} onChange={e=>setB(e.target.value)}/></label>
        </div>
        <p className="text-xs text-slate-400">Офіційний рахунок останнього матчу включає золотий гол, якщо він знадобився. Окремий матч не додається.</p>
        {drawn&&<p role="alert" className="rounded-lg bg-amber-400/10 p-2 text-xs text-amber-200">Підсумок нічийний. Внесіть золотий гол саме в останній матч протистояння. Якщо другий матч уже підтверджено, спочатку безпечно скасуйте його і внесіть правильний рахунок.</p>}
        <label className="block text-xs text-slate-300">Пароль адміністратора<input type="password" autoComplete="off" maxLength={512} required className={`${control} mt-1 w-full`} value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button type="submit" className={`${button} w-full`} disabled={!valid||drawn||!password||busy}>Підтвердити результат</button>
      </fieldset>
    </form>:<p className="text-xs text-slate-400">Запис недоступний.</p>}
  </div>;
}
function TieCard({view,node,emblems,busy,onSave,onRevert}:{view:AdminView;node:AdminNode;emblems:Record<string,string>;busy:boolean;onSave:(body:ResultRequest,password:string)=>Promise<void>;onRevert?:RevertApply}) {
  return <article className="min-w-0 space-y-3 rounded-2xl border border-blue-400/20 bg-[#0b1729] p-4">
    <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-bold text-blue-300">{node.id} · {node.legs===1?'1 матч':'2 матчі'}</span><span className={node.status==='tie-break-required'?'text-amber-300':'text-slate-300'}>{labels[node.status]??node.status}</span></div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
      <Player id={node.playerA} view={view} emblems={emblems}/><div className="text-center"><p className="text-xs text-slate-400">Сумарно</p><p className="whitespace-nowrap text-xl font-black">{node.aggregateA??'–'} : {node.aggregateB??'–'}</p></div><Player id={node.playerB} view={view} emblems={emblems}/>
    </div>
    {node.winnerId&&<p className="text-center text-xs font-bold text-emerald-300">{node.status==='bye'?'Автопрохід':'Переможець'}: {nameOf(view,node.winnerId)}</p>}
    {node.status==='tie-break-required'&&<p className="rounded-lg bg-amber-400/10 p-2 text-xs text-amber-200">Виявлено нічийний підсумок. Скасуйте результат останнього матчу і внесіть офіційний рахунок із золотим голом.</p>}
    {node.matches.map(g=><GameForm key={`${g.tie_key}:${g.leg_number}`} view={view} node={node} game={g} busy={busy} onSave={onSave} onRevert={onRevert}/>)}
  </article>;
}
export default function InterseasonResultsManager({revertEnabled,replacementEnabled}:{revertEnabled:boolean;replacementEnabled:boolean}) {
  const [data,setData]=useState<ReadResponse|null>(null); const [slug,setSlug]=useState('');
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
    if(lock.current)return; lock.current=true;setBusy(true);setError('');setMessage('');setSlug(nextSlug);setData(null);
    try {accept(await fetchView(nextSlug));} catch(e){setError(e instanceof Error?e.message:'Не вдалося оновити стан');}
    finally{lock.current=false;setBusy(false);}
  }
  async function save(body:ResultRequest|RevertRequest|ReplacementRequest,password:string) {
    const reverting=body.command.kind==='revert-game';
    const replacing=body.command.kind==='replace-player';
    if(reverting&&!revertEnabled||replacing&&!replacementEnabled)return;
    if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');
    let confirmed=false;
    try {
      const response=await fetch(replacing?'/api/admin/interseason-replace':reverting?'/api/admin/interseason-revert':'/api/admin/interseason-results',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,password})});
      const result=await response.json();
      if(!response.ok||result.success!==true)throw new Error(typeof result.error==='string'?result.error:'Не вдалося підтвердити результат');
      confirmed=true;setMessage(replacing?'Учасника замінено.':reverting?'Результат скасовано.':'Результат підтверджено.');
    } catch(e){setError(`${e instanceof Error?e.message:'Помилка запиту'}. Стан буде перевірено повторно; автоматичного повтору запису немає.`);}
    finally {
      // Even a lost response can hide a committed transaction. Never retry a write.
      setData(null);
      try {const next=await fetchView(body.slug);if(!next.view||next.view.slug!==body.slug)throw new Error('Missing view');accept(next);}
      catch {setError(confirmed?'Операцію виконано, але стан не оновлено. Натисніть «Оновити».':'Не вдалося перевірити актуальний стан. Запис заблоковано до оновлення.');}
      finally{lock.current=false;setBusy(false);}
    }
  }
  const view=data?.view;
  const rounds=view?[...new Set(view.nodes.filter(n=>!bracket||n.bracket===bracket).map(n=>n.round))].sort((a,b)=>a-b):[];
  const nodes=view?filterInterseasonAdminNodes(view,bracket,round,status,query):[];
  return <main className="min-h-screen bg-[#030711] text-white"><header className="border-b border-white/10"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4"><div><p className="font-black tracking-widest">IRON LEAGUE</p><p className="text-xs text-slate-400">Адмін-панель</p></div><nav className="flex flex-wrap gap-3 text-sm font-bold text-blue-300"><Link href="/admin">← Адмін-панель</Link><Link href="/admin/interseason-draw-preview">Жеребкування</Link></nav></div></header>
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-black sm:text-4xl">Управління міжсезонними матчами</h1>
      <div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-sm text-slate-300">Турнір<select className={`${control} mt-1 w-full`} value={slug} disabled={busy||!data?.events.length} onChange={e=>{setBracket('');setRound('');setStatus('open');setQuery('');void refresh(e.target.value);}}><option value="" disabled>Оберіть турнір</option>{data?.events.map(e=><option key={e.slug} value={e.slug}>{e.title} · {e.participant_count} · {e.status==='completed'?'завершено':'триває'}</option>)}</select></label><button className={button} disabled={busy} onClick={()=>void refresh('')}>Оновити список</button><button className={button} disabled={busy||!slug} onClick={()=>void refresh(slug)}>Оновити</button></div>
      {busy&&<p role="status" className="text-sm text-blue-200">Обробка запиту…</p>}{message&&<p role="status" className="text-sm text-emerald-300">{message}</p>}{error&&<p role="alert" className="rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">{error}</p>}
      {!busy&&data&&!data.events.length&&<p className="rounded-xl border border-white/10 p-4 text-slate-300">Опублікованих міжсезонних турнірів ще немає.</p>}
      {view&&<><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-black">{view.title}</h2><span className="text-xs text-slate-400">Версія {view.revision} · {view.status==='completed'?'Завершено':'Триває'}</span></div>
        {view.status==='completed'&&<p className="text-sm font-bold text-amber-300">Чемпіон: {nameOf(view,view.championId)} · Фіналіст: {nameOf(view,view.finalistId)}. Редагування заблоковано.</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Підтверджено матчів',view.counts.approved],['Доступно матчів',view.counts.scheduled],['Очікують пар',view.counts.waiting],['Потрібне виправлення',view.counts.unresolved]].map(([label,count])=><div key={label} className="rounded-xl border border-white/10 bg-[#0b1729] p-3"><p className="text-xs text-slate-400">{label}</p><p className="text-2xl font-black">{count}</p></div>)}</div>
        {replacementEnabled&&<InterseasonReplacementControl key={`${view.slug}:${view.revision}`} view={view} busy={busy} onApply={save}/>}
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-4"><label className="text-xs text-slate-300">Сітка<select className={`${control} mt-1 w-full`} value={bracket} onChange={e=>{setBracket(e.target.value);setRound('');}}><option value="">Усі сітки</option><option value="U">Верхня</option><option value="L">Нижня</option><option value="G">Гранд-фінал</option></select></label><label className="text-xs text-slate-300">Раунд<select className={`${control} mt-1 w-full`} value={round} onChange={e=>setRound(e.target.value)}><option value="">Усі раунди</option>{rounds.map(r=><option key={r} value={r}>{r}</option>)}</select></label><label className="text-xs text-slate-300">Статус<select className={`${control} mt-1 w-full`} value={status} onChange={e=>setStatus(e.target.value)}><option value="">Усі статуси</option><option value="open">Доступні та частково зіграні</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="text-xs text-slate-300">Пошук гравця або пари<input className={`${control} mt-1 w-full`} value={query} maxLength={128} onChange={e=>setQuery(e.target.value)} placeholder="Нік або U1-2"/></label></fieldset>
        <p className="text-xs text-slate-400">Протистоянь: {nodes.length}. Порядок гравців у другому матчі зворотний; вводьте рахунок відповідно до підписів.</p>
        {!nodes.length&&<p className="text-sm text-slate-300">За вибраними фільтрами протистоянь немає.</p>}
        <div className="grid gap-3 lg:grid-cols-2" key={`${view.slug}:${view.revision}`}>{nodes.map(node=><TieCard key={node.id} view={view} node={node} emblems={data?.emblems??{}} busy={busy} onSave={save} onRevert={revertEnabled?save:undefined}/>)}</div>
      </>}
    </section></main>;
}
