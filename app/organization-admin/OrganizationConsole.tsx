'use client';
import {useState,useRef} from 'react';
import Link from 'next/link';
import OfficialStagePanel from './OfficialStagePanel';
import OrganizationRequestsPanel from './OrganizationRequestsPanel';
import ConstructorEditor from '../admin/universal-constructor/ConstructorEditor';
import {ACTIVITIES,type Activity,type OrgStatus,type OrganizationCommand} from '../../lib/universal-organization.mjs';

type Org={id:string;slug:string;name:string;status:OrgStatus;revision:number;ratingsEnabled:boolean;role:'owner'|'admin'|null};
type Player={id:string;nickname:string};
type Detail=Org&{roster:{playerId:string;activity:Activity}[];admins:{discordId:string;role:'owner'|'admin';revoked:boolean}[];tournaments:{id:string;title:string;status:string;revision:number;technical?:boolean}[]};
type Context={id:string;title:string;status:string;revision:number;technical?:boolean;stages:{id:string;name:string;status:string;playerIds:string[]}[]};
type List={platform:boolean;organizations:Org[]};
const button='min-h-10 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-600 disabled:opacity-40';
const field='mt-1 min-h-10 w-full min-w-0 rounded-lg border border-slate-600 bg-il-background px-3 py-2 text-il-text';
const panel='space-y-3 rounded-2xl border border-il-border bg-il-surface p-4 sm:p-5';
const activities:Record<Activity,string>={active:'Активний',reserve:'Резерв',inactive:'Неактивний'};
const statuses:Record<OrgStatus,string>={active:'Активна',suspended:'Призупинена',archived:'Архівна'};
const roleName=(role:Org['role'])=>role==='owner'?'Власник':role==='admin'?'Адміністратор':'Без спортивних прав';
async function command<T>(cmd:OrganizationCommand):Promise<{result:T;catalog?:Player[]}>{
 const res=await fetch('/api/universal-organizations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd),cache:'no-store'});
 const data=await res.json();
 if(!res.ok||!data.result)throw new Error(typeof data.error==='string'?data.error:'Операцію не підтверджено');
 return data;
}
export default function OrganizationConsole({publishEnabled,resultsEnabled,submissionsEnabled=false,technicalEnabled=false}:{publishEnabled:boolean;resultsEnabled:boolean;submissionsEnabled?:boolean;technicalEnabled?:boolean}){
 const [list,setList]=useState<List|null>(null),[detail,setDetail]=useState<Detail|null>(null),[catalog,setCatalog]=useState<Player[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 const [slug,setSlug]=useState(''),[newName,setNewName]=useState(''),[ownerId,setOwnerId]=useState(''),[password,setPassword]=useState('');
 const [name,setName]=useState(''),[rating,setRating]=useState(false),[status,setStatus]=useState<OrgStatus>('active'),[target,setTarget]=useState('');
 const [query,setQuery]=useState(''),[tab,setTab]=useState<'local'|'global'>('local'),[activity,setActivity]=useState<Activity|'all'>('all'),[sortActivity,setSortActivity]=useState(false);
 const [officialStage,setOfficialStage]=useState<string|null>(null);
 const [context,setContext]=useState<Context|null>(null),[sources,setSources]=useState<string[]>([]),[constructor,setConstructor]=useState<'new'|'append'|null>(null);
 const open=async(id:string)=>{
  const d=await command<Detail>({op:'detail',orgId:id});setDetail(d.result);setCatalog(d.catalog??[]);
  setName(d.result.name);setRating(d.result.ratingsEnabled);setStatus(d.result.status);setContext(null);setOfficialStage(null);setSources([]);setTarget('');
 };
 const loadList=async()=>{const r=await command<List>({op:'list'});setList(r.result);};
 const run=async(fn:()=>Promise<void>)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){setError(e instanceof Error?e.message:'Операцію не підтверджено. Оновіть дані.');}
  finally{setPassword('');setBusy(false);lock.current=false;}
 };
 const mutate=(cmd:OrganizationCommand,message:string)=>run(async()=>{
  if(!window.confirm(message))return;
  await command(cmd);setNotice('Зміни збережено.');
  // Re-read authoritative revision rather than optimistic writes.
  if('orgId' in cmd)await open(cmd.orgId);await loadList();
 });
 const members=new Map<string,Activity>(detail?.roster.map(p=>[p.playerId,p.activity])??[]);
 const allowed=detail?.status==='active'&&!!detail.role;
 const own=allowed&&detail?.role==='owner';
 if(constructor&&detail){
  const eligible=constructor==='append'&&sources.length?new Set(context?.stages.filter(s=>sources.includes(s.id)).flatMap(s=>s.playerIds)):null;
  const pool=eligible?catalog.filter(p=>eligible.has(p.id)):catalog;
  return <ConstructorEditor key={constructor==='append'?context!.id:'new'} live={publishEnabled} catalog={pool}
   scope={{orgId:detail.id,orgName:detail.name,technicalEnabled,roster:detail.roster.filter(p=>!eligible||eligible.has(p.playerId)),
    ...(constructor==='append'&&context?{append:{tournamentId:context.id,title:context.title,revision:context.revision,sourceIds:sources,technical:context.technical}}:{})}}
   onBack={()=>{setConstructor(null);void run(()=>open(detail.id));}}/>;
 }
 if(resultsEnabled&&officialStage&&context&&detail&&allowed){
  return <main className="min-h-screen bg-il-background text-il-text [color-scheme:dark]"><div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6"><h1 className="text-xl font-bold">{detail.name} · {context.technical?'[Технічний] ':''}{context.title}</h1><OfficialStagePanel key={context.id+':'+officialStage} scope={{orgId:detail.id,tournamentId:context.id,stageId:officialStage}} catalog={catalog} onBack={async()=>{const r=await command<Context>({op:'context',orgId:detail.id,tournamentId:context.id});const d=await command<Detail>({op:'detail',orgId:detail.id});setContext(r.result);setDetail(d.result);setSources([]);setOfficialStage(null);}}/></div></main>;
 }
 return <main className="min-h-screen w-full bg-il-background text-il-text [color-scheme:dark]">
 <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/account" className="text-blue-300">← Особистий кабінет</Link><h1 className="mt-2 text-2xl font-bold">Керування організаціями</h1></div>
   <button className={button} disabled={busy} onClick={()=>void run(async()=>{await loadList();if(detail)await open(detail.id);})}>{list?'Оновити':'Завантажити мої організації'}</button></header>
  {error&&<p role="alert" className="rounded-lg bg-red-950 p-3 text-red-200">{error} <Link href="/account" className="underline">Кабінет</Link></p>}
  {notice&&<p role="status" className="rounded-lg bg-green-950 p-3 text-green-200">{notice}</p>}
  {!list&&!error&&<p>Увійдіть через свій Discord-акаунт у кабінеті та завантажте доступні організації.</p>}
  {list&&<section className={panel}><h2 className="text-lg font-semibold">Організації</h2>{!list.organizations.length&&<p>Немає доступних організацій.</p>}
   <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{list.organizations.map(o=><button key={o.id} type="button" disabled={busy} aria-pressed={detail?.id===o.id} className="rounded-lg border border-il-border p-3 text-left hover:bg-il-elevated" onClick={()=>void run(()=>open(o.id))}><strong>{o.name}</strong><span className="block text-sm text-il-secondary">{statuses[o.status]} · {roleName(o.role)}</span></button>)}</div></section>}
  {list?.platform&&<section className={panel}><h2 className="text-lg font-semibold">Власник платформи</h2>
   <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
    <label>Назва<input className={field} maxLength={120} value={newName} onChange={e=>setNewName(e.target.value)}/></label>
    <label>Коротка адреса (латиниця)<input className={field} maxLength={63} value={slug} onChange={e=>setSlug(e.target.value)}/></label>
    <label>Discord ID власника<input className={field} inputMode="numeric" maxLength={20} value={ownerId} onChange={e=>setOwnerId(e.target.value)}/></label>
    <label>Глобальний пароль (лише для платформи)<input type="password" className={field} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>
    <button className={button} disabled={!newName.trim()||!slug||!ownerId||!password} onClick={()=>mutate({op:'create',slug,name:newName.trim(),ownerDiscord:ownerId,password},'Створити приховану організацію та призначити власника?')}>Створити організацію</button>
   </fieldset></section>}
  {detail&&<><section className={panel}><h2 className="text-xl font-bold">{detail.name}</h2><p className="text-il-secondary">{statuses[detail.status]} · {roleName(detail.role)} · /{detail.slug}</p>
   {list?.platform&&detail.status!=='archived'&&<fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
    <label>Стан<select className={field} value={status} onChange={e=>setStatus(e.target.value as OrgStatus)}>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <button className={button} disabled={!password||status===detail.status} onClick={()=>mutate({op:'status',orgId:detail.id,revision:detail.revision,status,password},'Змінити стан організації? Архівування незворотне.')}>Підтвердити стан</button>
    <label>Discord ID нового власника для відновлення доступу<input className={field} value={target} onChange={e=>setTarget(e.target.value)}/></label>
    <button className={button} disabled={!password||!target} onClick={()=>mutate({op:'recovery_owner',orgId:detail.id,revision:detail.revision,targetDiscord:target,password},'Надати права власника цієї організації? Попередні власники не видаляються.')}>Додати власника</button>
   </fieldset>}
   {own&&<fieldset disabled={busy} className="space-y-3"><label>Назва організації<input className={field} value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
    <label className="block"><input type="checkbox" checked={rating} onChange={e=>setRating(e.target.checked)}/> Рейтинги увімкнені (обрахунок буде підключено окремо)</label>
    <button className={button} onClick={()=>mutate({op:'settings',orgId:detail.id,revision:detail.revision,name:name.trim(),ratingsEnabled:rating},'Зберегти налаштування?')}>Зберегти</button></fieldset>}
   {(own||list?.platform)&&<div className="space-y-2"><h3 className="font-semibold">Адміністрація</h3>{detail.admins.map(a=><div key={a.discordId} className="flex flex-wrap items-center gap-2 border-b border-il-border py-2"><span>{a.discordId} · {roleName(a.role)}{a.revoked?' · відкликано':''}</span>
    {list?.platform&&detail.status!=='archived'&&a.role==='owner'&&!a.revoked&&<button disabled={busy||!password} className="text-red-300" onClick={()=>mutate({op:'revoke_owner',orgId:detail.id,revision:detail.revision,targetDiscord:a.discordId,password},'Відкликати права власника? Має залишитися інший прив’язаний власник.')}>Відкликати власника</button>}
    {own&&a.role==='admin'&&!a.revoked&&<button disabled={busy} className="text-red-300" onClick={()=>mutate({op:'role_set',orgId:detail.id,revision:detail.revision,targetDiscord:a.discordId,revoked:true},'Відкликати права цього адміністратора?')}>Відкликати</button>}</div>)}
    {own&&<fieldset disabled={busy} className="flex flex-wrap items-end gap-2"><label>Discord ID адміністратора<input className={field} maxLength={20} value={target} onChange={e=>setTarget(e.target.value)}/></label><button className={button} disabled={!target} onClick={()=>mutate({op:'role_set',orgId:detail.id,revision:detail.revision,targetDiscord:target,revoked:false},'Надати права адміністратора цієї організації?')}>Призначити</button></fieldset>}</div>}
  </section>
  <section className={panel}><h2 className="text-lg font-semibold">База гравців</h2>
   <div className="flex flex-wrap gap-2"><button className={button} aria-pressed={tab==='local'} onClick={()=>setTab('local')}>Мої гравці ({members.size})</button><button className={button} aria-pressed={tab==='global'} onClick={()=>setTab('global')}>Глобальний каталог</button></div>
   <label>Пошук<input className={field} value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label>Активність<select className={field} value={activity} onChange={e=>setActivity(e.target.value as Activity|'all')}><option value="all">Усі</option>{ACTIVITIES.map(a=><option key={a} value={a}>{activities[a]}</option>)}</select></label>
   <label className="block"><input type="checkbox" checked={sortActivity} onChange={e=>setSortActivity(e.target.checked)}/> Сортувати за активністю</label>
   <div className="max-h-[32rem] overflow-auto">{catalog.filter(p=>(tab==='global'||members.has(p.id))&&(activity==='all'||members.get(p.id)===activity)&&p.nickname.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sortActivity?(['active','reserve','inactive',undefined].indexOf(members.get(a.id))-['active','reserve','inactive',undefined].indexOf(members.get(b.id))):0).map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-il-border py-2"><span>{p.nickname}</span>
    {members.has(p.id)?<div className="flex items-center gap-2"><select aria-label={'Активність: '+p.nickname} disabled={!allowed||busy} value={members.get(p.id)} className={field} onChange={e=>void mutate({op:'roster_set',orgId:detail.id,revision:detail.revision,playerId:p.id,activity:e.target.value as Activity},'Змінити активність?')}>{ACTIVITIES.map(a=><option key={a} value={a}>{activities[a]}</option>)}</select>{allowed&&<button className="text-red-300" disabled={busy} onClick={()=>mutate({op:'roster_remove',orgId:detail.id,revision:detail.revision,playerId:p.id},'Вилучити лише з робочого списку? Історія та картка залишаться.')}>Вилучити</button>}</div>:allowed&&<button className={button} disabled={busy} onClick={()=>mutate({op:'roster_set',orgId:detail.id,revision:detail.revision,playerId:p.id,activity:'active'},'Додати гравця до бази?')}>Додати</button>}</div>)}</div>
   {detail.roster.filter(p=>!catalog.some(c=>c.id===p.playerId)).map(p=><p className="text-amber-200" key={p.playerId}>Картка недоступна: {p.playerId}</p>)}
  </section>
  {submissionsEnabled&&allowed&&<OrganizationRequestsPanel key={detail.id} orgId={detail.id} tournaments={detail.tournaments.map(t=>({...t,title:t.technical?'[Технічний] '+t.title:t.title}))}/>}
  <section className={panel}><h2 className="text-lg font-semibold">Турніри</h2>{allowed&&<button className={button} disabled={busy} onClick={()=>setConstructor('new')}>Створити турнір</button>}
   {!publishEnabled&&<p className="text-amber-200">Публікація вимкнена.</p>}
   {detail.tournaments.map(t=><div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-il-border py-2"><span>{t.technical?'[Технічний] ':''}{t.title}</span>{allowed&&['published','completed'].includes(t.status)&&<button className={button} disabled={busy} onClick={()=>void run(async()=>{const r=await command<Context>({op:'context',orgId:detail.id,tournamentId:t.id});setContext(r.result);setOfficialStage(null);setSources([]);})}>Етапи</button>}</div>)}
   {context&&<div className="space-y-2 rounded-lg border border-il-border p-3"><h3 className="font-semibold">{context.technical?'[Технічний] ':''}{context.title}</h3><p>Виберіть завершені етапи як джерело учасників або не вибирайте жодного для незалежного етапу.</p>
    {context.stages.map(s=><div key={s.id} className="flex flex-wrap items-center gap-2"><label><input type="checkbox" disabled={busy||s.status!=='completed'||context.status!=='published'} checked={sources.includes(s.id)} onChange={e=>setSources(a=>e.target.checked?[...a,s.id]:a.filter(x=>x!==s.id))}/> {s.name} · {s.playerIds.length} учасників · {s.status==='completed'?'Завершено':'Не завершено'}</label>{resultsEnabled&&allowed&&<button className={button} disabled={busy} onClick={()=>setOfficialStage(s.id)}>Матчі та результати</button>}</div>)}
    
    <button className={button} disabled={busy||!allowed||context.status!=='published'} onClick={()=>setConstructor('append')}>Додати етап</button></div>}
  </section></>}
 </div></main>;
}
