'use client';
import {useState} from 'react';
import Link from 'next/link';
import {prepareUniversalConstructor,PREVIEW_ORG,type ConstructorPreview,type ConstructorInput} from '../../../lib/universal-constructor.mjs';
import {balancedGroupSizes,groupSizesValid,type Activity} from '../../../lib/universal-organization.mjs';
import {randomKnockoutDraw} from '../../../lib/universal-draw-calendar.mjs';
import type {StageFormat,StageRules,SeriesFormat,TieBreak} from '../../../lib/universal-tournament-contract.mjs';
const seriesOptions:[SeriesFormat,string][]=[['single','Один матч'],['aggregate_two','Два матчі (сума)'],['best_of_three','До двох перемог'],['best_of_five','До трьох перемог']];
const tieOptions:[TieBreak,string][]=[['goal_difference','Різниця голів'],['goals_for','Забиті голи'],['wins','Перемоги'],['head_to_head','Особисті зустрічі']];
const field='mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-slate-600 bg-il-background px-3 py-2 text-il-text outline-none focus-visible:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-400/40';
const button='min-h-10 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 disabled:opacity-40';
const panel='min-w-0 space-y-4 rounded-2xl border border-il-border bg-il-surface p-4 shadow-sm sm:p-5';
type Player={id:string;nickname:string};
type Scope={orgId:string;orgName:string;roster:{playerId:string;activity:Activity}[];technicalEnabled?:boolean;append?:{tournamentId:string;title:string;revision:number;sourceIds:string[];technical?:boolean}};
const activityLabels:Record<Activity,string>={active:'Активний',reserve:'Резерв',inactive:'Неактивний'};
export default function ConstructorEditor({catalog,live,scope,onBack}:{catalog:Player[];live:boolean;scope?:Scope;onBack?:()=>void}){
  const [technical,setTechnical]=useState(false);
  const [title,setTitle]=useState(scope?.append?.title??''),[name,setName]=useState(''),[format,setFormat]=useState<StageFormat>('single_elimination');
  const [series,setSeries]=useState<SeriesFormat>('single'),[finalSeries,setFinalSeries]=useState<SeriesFormat>('single');
  const [bronze,setBronze]=useState(false),[autoOpen,setAutoOpen]=useState(true),[circles,setCircles]=useState(1);
  const [groupCount,setGroupCount]=useState(2),[manualSizes,setManualSizes]=useState<number[]|null>(null),[points,setPoints]=useState({win:3,draw:1,loss:0});
  const [breaks,setBreaks]=useState<TieBreak[]>(['goal_difference','goals_for']);
  const [selected,setSelected]=useState<string[]>([]),[query,setQuery]=useState('');
  const [preview,setPreview]=useState<ConstructorPreview|null>(null),[error,setError]=useState(''),[password,setPassword]=useState('');
  const [busy,setBusy]=useState(false),[published,setPublished]=useState(false),[attempted,setAttempted]=useState(false),[limit,setLimit]=useState(80);
  const names=new Map(catalog.map(p=>[p.id,p.nickname]));
  const roster=new Map<string,Activity>(scope?.roster.map(p=>[p.playerId,p.activity])??[]);
  const [tab,setTab]=useState<'local'|'global'>(scope?.roster.length?'local':'global'),[activity,setActivity]=useState<Activity|'all'>('all');
  const [activitySort,setActivitySort]=useState(false);
  const groupSizes=manualSizes??balancedGroupSizes(selected.length,groupCount);
  const shown=catalog.filter(p=>(tab==='global'||roster.has(p.id))&&(activity==='all'||roster.get(p.id)===activity)&&p.nickname.toLowerCase().includes(query.toLowerCase()));
  if(activitySort)shown.sort((a,b)=>(['active','reserve','inactive',undefined].indexOf(roster.get(a.id)))-(['active','reserve','inactive',undefined].indexOf(roster.get(b.id))));
  const invalidate=()=>{setPreview(null);setPassword('');setError('');setLimit(80);};
  const change=(fn:()=>void)=>{if(busy||attempted)return;fn();invalidate();};
  const toggle=(id:string)=>change(()=>setSelected(a=>a.includes(id)?a.filter(x=>x!==id):a.length<64?[...a,id]:a));
  const makePreview=(random=false)=>{
    if(busy||attempted)return;
    if(format==='groups'&&!groupSizesValid(groupSizes,selected.length)){setPreview(null);setError('Розміри груп мають відповідати кількості вибраних учасників.');return;}
    if((technical||scope?.append?.technical)&&selected.some(id=>roster.get(id)!=='active')){setPreview(null);setError('Для технічного турніру потрібні активні гравці власної бази.');return;}
    try{
      const rules:StageRules=format==='single_elimination'?{version:1,format,participantCount:selected.length,series,finalSeries,thirdPlace:bronze,autoOpen}:
      {version:1,format,participantCount:selected.length,circles,points,tieBreaks:breaks,...(format==='groups'?{groupSizes}:{})} as StageRules;
      const playerIds=[...selected];
      if(random){for(let i=playerIds.length-1;i>0;i--){const r=new Uint32Array(1),max=Math.floor(2**32/(i+1))*(i+1);do{crypto.getRandomValues(r)}while(r[0]>=max);const j=r[0]%(i+1);[playerIds[i],playerIds[j]]=[playerIds[j],playerIds[i]];}}
      const input:ConstructorInput={requestId:crypto.randomUUID(),title:title.trim(),name:name.trim()||({single_elimination:'Плей-оф',league:'Ліга',groups:'Груповий етап'}[format]),rules,playerIds,...(technical?{technical:true as const}:{})};
      let plan=prepareUniversalConstructor(input,PREVIEW_ORG,catalog.map(p=>p.id));
      if(random&&format==='single_elimination'){
        const entries=plan.stage.plan.entries;
        const draw=randomKnockoutDraw(entries.map(e=>e.id)).map(id=>id===null?null:entries.find(e=>e.id===id)!.playerId);
        plan=prepareUniversalConstructor({...input,draw},PREVIEW_ORG,catalog.map(p=>p.id));
      }
      setPreview(plan);setError('');setPassword('');setLimit(80);
    }catch{setPreview(null);setError('Перевірте назву, кількість гравців і правила. Для плей-оф потрібно 4–64, для ліги 2–64; кожна група — від 2 гравців.');}
  };
  const swapDraw=(a:number,b:number)=>{
    if(!preview?.configuration.draw||busy||attempted)return;
    const draw=[...preview.configuration.draw];[draw[a],draw[b]]=[draw[b],draw[a]];
    try{setPreview(prepareUniversalConstructor({...preview.configuration,requestId:crypto.randomUUID(),draw},PREVIEW_ORG,catalog.map(p=>p.id)));setError('');setPassword('');}
    catch{setError('Не можна створювати пару з двох BYE.');}
  };
  const swapGroup=(g:number,i:number,id:string)=>{
    if(!preview?.configuration.groups||busy||attempted)return;
    const groups=preview.configuration.groups.map(a=>[...a]);
    const other=groups.findIndex(a=>a.includes(id));if(other<0)return;
    const j=groups[other].indexOf(id);[groups[g][i],groups[other][j]]=[groups[other][j],groups[g][i]];
    try{setPreview(prepareUniversalConstructor({...preview.configuration,requestId:crypto.randomUUID(),groups},PREVIEW_ORG,catalog.map(p=>p.id)));setError('');}
    catch{setError('Некоректний розподіл груп.');}
  };
  const updateSeries=(round:string,value:SeriesFormat|'default')=>{
    if(!preview||preview.configuration.rules.format!=='single_elimination'||busy||attempted)return;
    const c=preview.configuration;
    const roundSeries={...c.roundSeries};
    if(round!=='bronze'){if(value==='default')delete roundSeries[round];else roundSeries[round]=value;}
    const next={...c,requestId:crypto.randomUUID(),roundSeries};
    if(round==='bronze'){if(value==='default')delete next.bronzeSeries;else next.bronzeSeries=value;}
    try{setPreview(prepareUniversalConstructor(next,PREVIEW_ORG,catalog.map(p=>p.id)));setError('');setPassword('');}catch{setError('Некоректні правила раунду.');}
  };
  const publish=async()=>{
    if(!live||!preview||busy||published||(!scope&&!password))return;
    if(!window.confirm(preview.configuration.technical||scope?.append?.technical?'Зберегти технічний турнір або етап? Результати не ввійдуть до спортивної історії.':'Опублікувати саме цей склад і календар?'))return;
    setBusy(true);setAttempted(true);setError('');
    try{
      const body=scope?(scope.append?{op:'append',orgId:scope.orgId,tournamentId:scope.append.tournamentId,revision:scope.append.revision,sourceIds:scope.append.sourceIds,configuration:preview.configuration}:{op:'publish',orgId:scope.orgId,configuration:preview.configuration}):{password,configuration:preview.configuration};
      const res=await fetch(scope?'/api/universal-organizations':'/api/admin/universal-constructor',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(!res.ok){setError('Публікацію не підтверджено. Повторити можна лише той самий запит.');return;}
      const data=await res.json();if((scope?data.requestId:data.tournamentId)!==preview.configuration.requestId)throw new Error();
      setPublished(true);
    }catch{setError('Статус публікації невідомий. Повторіть той самий запит; не формуйте новий турнір.');}
    finally{setBusy(false);setPassword('');}
  };
  const label=(id:string|null,bye=false)=>id===null?(bye?'BYE':'Очікується'):names.get(preview?.stage.plan.entries.find(e=>e.id===id)?.playerId??'')??'Очікується';
  return <main className="min-h-screen w-full flex-1 bg-il-background text-il-text [color-scheme:dark]">
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
    <header className="space-y-2">
      {scope?<button disabled={busy||attempted&&!published} onClick={onBack} className="min-h-10 text-blue-300">← {scope.orgName}</button>:<Link href="/admin" className="inline-flex min-h-10 items-center text-sm font-medium text-blue-300 hover:text-blue-200">← Адміністрування</Link>}
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Конструктор турнірів</h1>
    </header>
    {!live&&<p className="rounded-xl border border-amber-700/70 bg-amber-950/40 p-3 text-sm text-amber-200">Локальний перегляд. Дані не зберігаються, публікація вимкнена.</p>}
    <div className="grid items-start gap-5 lg:grid-cols-2">
    <section className={panel}>
      <h2 id="constructor-settings-heading" className="text-lg font-semibold">1. Налаштування</h2>
      <fieldset aria-labelledby="constructor-settings-heading" disabled={busy||attempted} className="min-w-0 space-y-4">
      {scope?.technicalEnabled&&!scope.append&&<label className="block"><input type="checkbox" checked={technical} onChange={e=>change(()=>setTechnical(e.target.checked))}/> Технічний турнір (без публічної історії та статистики)</label>}
      {(technical||scope?.append?.technical)&&<p className="text-sm text-amber-200">Технічний режим незмінний після публікації. Обирайте лише гравців, які погодилися на перевірку.</p>}
      <label className="block">Назва турніру<input className={field} maxLength={160} value={title} readOnly={!!scope?.append} onChange={e=>change(()=>setTitle(e.target.value))}/></label>
      <label className="block">Назва етапу<input className={field} maxLength={120} value={name} onChange={e=>change(()=>setName(e.target.value))}/></label>
      <label className="block">Формат<select className={field} value={format} onChange={e=>change(()=>setFormat(e.target.value as StageFormat))}><option value="single_elimination">Плей-оф</option><option value="league">Ліга</option><option value="groups">Групи</option></select></label>
      {format==='single_elimination'?<div className="grid gap-3 sm:grid-cols-2">
        <label>Раунди<select className={field} value={series} onChange={e=>change(()=>setSeries(e.target.value as SeriesFormat))}>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Фінал<select className={field} value={finalSeries} onChange={e=>change(()=>setFinalSeries(e.target.value as SeriesFormat))}>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label><input type="checkbox" checked={bronze} onChange={e=>change(()=>setBronze(e.target.checked))}/> Матч за третє місце</label>
        <label><input type="checkbox" checked={autoOpen} onChange={e=>change(()=>setAutoOpen(e.target.checked))}/> Автоматично відкривати готові пари</label>
      </div>:<div className="space-y-3">
        <label>Кількість кіл<select className={field} value={circles} onChange={e=>change(()=>setCircles(Number(e.target.value)))}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
        {format==='groups'&&<div className="space-y-2">
          <label>Кількість груп<select className={field} value={groupCount} onChange={e=>change(()=>{setGroupCount(Number(e.target.value));setManualSizes(null);})}>{Array.from({length:Math.max(2,Math.floor(selected.length/2))-1},(_,i)=>i+2).concat(groupCount>Math.max(2,Math.floor(selected.length/2))?[groupCount]:[]).map(n=><option key={n}>{n}</option>)}</select></label>
          <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>change(()=>setManualSizes(null))}>Розподілити порівну</button><button type="button" className={button} disabled={!groupSizes.length} onClick={()=>change(()=>setManualSizes([...groupSizes]))}>Задати розміри</button></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{groupSizes.map((n,i)=><label key={i}>Група {i+1}<input className={field} type="number" min={2} max={64} readOnly={manualSizes===null} value={n} onChange={e=>change(()=>setManualSizes(a=>a?.map((x,j)=>i===j?Number(e.target.value):x)??null))}/></label>)}</div>
          {!groupSizesValid(groupSizes,selected.length)&&<p className="text-sm text-amber-200">Сума розмірів має дорівнювати кількості вибраних гравців; від 2 у кожній групі.</p>}
        </div>}
        <div className="grid grid-cols-3 gap-2">{([['win','Перемога'],['draw','Нічия'],['loss','Поразка']] as const).map(([k,l])=><label key={k}>{l}<input type="number" min={0} max={100} className={field} value={points[k]} onChange={e=>change(()=>setPoints(p=>({...p,[k]:Number(e.target.value)})))}/></label>)}</div>
        <p>Критерії рівності очок (у порядку вибору)</p>
        {tieOptions.map(([v,l])=><label className="block" key={v}><input type="checkbox" checked={breaks.includes(v)} onChange={()=>change(()=>setBreaks(a=>a.includes(v)?a.filter(x=>x!==v):[...a,v]))}/> {breaks.includes(v)?breaks.indexOf(v)+1+'. ':''}{l}</label>)}
      </div>}
      </fieldset>
    </section>
    <section className={panel}>
      <h2 id="constructor-players-heading" className="text-lg font-semibold">2. Учасники <span className="ml-1 text-sm font-medium tabular-nums text-il-secondary">({selected.length}/64)</span></h2>
      <fieldset aria-labelledby="constructor-players-heading" disabled={busy||attempted} className="min-w-0 space-y-3">
      {scope&&<><div className="flex flex-wrap gap-2"><button type="button" className={button} aria-pressed={tab==='local'} onClick={()=>setTab('local')}>Мої гравці ({roster.size})</button><button type="button" className={button} aria-pressed={tab==='global'} onClick={()=>setTab('global')}>Глобальний каталог</button></div><div className="flex flex-wrap items-center gap-2"><label>Активність<select className={field} value={activity} onChange={e=>setActivity(e.target.value as Activity|'all')}><option value="all">Усі</option>{Object.entries(activityLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label><input type="checkbox" checked={activitySort} onChange={e=>setActivitySort(e.target.checked)}/> Сортувати за активністю</label></div></>}
      <input className={field} placeholder="Пошук гравця" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="grid max-h-64 grid-cols-1 gap-1 overflow-auto rounded-lg border border-il-border bg-il-background p-2 sm:grid-cols-2">{shown.map(p=><label key={p.id} className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-il-elevated"><input className="shrink-0 accent-blue-500" type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id)}/><span className="min-w-0 break-words">{p.nickname}{scope&&roster.has(p.id)&&<span className="ml-1 text-xs text-il-secondary">· {activityLabels[roster.get(p.id)!]}</span>}</span></label>)}</div>
      <ol className="max-h-64 list-decimal space-y-1 overflow-auto pl-6 text-sm">{selected.map((id,i)=><li key={id} className="py-1">{names.get(id)} <button className="px-2 py-1 text-blue-300 disabled:opacity-30" aria-label={"Перемістити вище: "+names.get(id)} disabled={i===0} onClick={()=>change(()=>setSelected(a=>{const b=[...a];[b[i-1],b[i]]=[b[i],b[i-1]];return b;}))}>↑</button><button className="px-2 py-1 text-blue-300 disabled:opacity-30" aria-label={"Перемістити нижче: "+names.get(id)} disabled={i===selected.length-1} onClick={()=>change(()=>setSelected(a=>{const b=[...a];[b[i+1],b[i]]=[b[i],b[i+1]];return b;}))}>↓</button><button className="px-1 py-1 text-red-300" aria-label={"Вилучити: "+names.get(id)} onClick={()=>toggle(id)}>Вилучити</button></li>)}</ol>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>makePreview()}>Сформувати за списком</button><button className={button} onClick={()=>makePreview(true)}>Випадкове жеребкування</button></div>
      </fieldset>
    </section>
    </div>
    {preview&&<section className={panel}>
      <h2 className="text-lg font-semibold">3. Попередній перегляд</h2>
      <p>{preview.counts.participants} учасників · {preview.configuration.rules.format==='single_elimination'?<>{preview.counts.slots} позицій протистоянь · {preview.counts.byes} проходів без гри · {preview.counts.games} початкових матчів</>:<>{preview.counts.games} матчів календаря</>}</p>
      {preview.configuration.draw&&<fieldset disabled={busy||attempted} className="grid min-w-0 gap-3 sm:grid-cols-2"><legend className="mb-3 font-medium text-il-secondary">Позиції першого раунду (поміняти місцями)</legend>{preview.configuration.draw.map((id,i)=><label key={i}>{i+1}. {id===null?'BYE':names.get(id)} <select className={field} value={i} onChange={e=>swapDraw(i,Number(e.target.value))}>{preview.configuration.draw!.map((p,j)=><option key={j} value={j}>{j+1}. {p===null?'BYE':names.get(p)}</option>)}</select></label>)}</fieldset>}
      {preview.configuration.rules.format==='single_elimination'&&<fieldset disabled={busy||attempted} className="min-w-0 space-y-2">
        <legend className="mb-2 font-medium text-il-secondary">Додаткові правила раундів (необов’язково)</legend>
        {Array.from({length:Math.log2(preview.configuration.draw!.length)-1},(_,i)=>String(i+1)).map(round=><label key={round} className="block">Раунд {round}<select className={field} value={preview.configuration.roundSeries?.[round]??'default'} onChange={e=>updateSeries(round,e.target.value as SeriesFormat|'default')}><option value="default">Як у налаштуваннях</option>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>)}
        {preview.configuration.rules.thirdPlace&&<label>Третє місце<select className={field} value={preview.configuration.bronzeSeries??'default'} onChange={e=>updateSeries('bronze',e.target.value as SeriesFormat|'default')}><option value="default">Як у налаштуваннях</option>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
      </fieldset>}
      {preview.configuration.groups&&<fieldset disabled={busy||attempted} className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-il-secondary">Склад груп — можна міняти гравців місцями</legend>{preview.configuration.groups.map((g,i)=><div key={i} className="rounded-lg border border-il-border p-3"><p className="font-semibold">Група {i+1}</p>{g.map((id,j)=><label className="block" key={j}><span className="sr-only">Група {i+1}, позиція {j+1}</span><select className={field} value={id} onChange={e=>swapGroup(i,j,e.target.value)}>{preview.configuration.groups!.flat().map(p=><option key={p} value={p}>{names.get(p)}</option>)}</select></label>)}</div>)}</fieldset>}
      <div className="max-h-96 overflow-auto rounded-lg border border-il-border bg-il-background px-3">{preview.stage.nodes.slice(0,limit).map(n=><div key={n.key} className="border-b border-slate-700 py-2">Раунд {n.round}{n.groupNo? ' · Група '+n.groupNo:''}{n.kind==='bronze'?' · Третє місце':n.kind==='final'?' · Фінал':''}: {label(n.entryA,n.status==='bye')} — {label(n.entryB,n.status==='bye')} {n.status==='bye'?' (прохід без гри)':n.status==='waiting'?' (очікується)':''}</div>)}</div>
      {limit<preview.stage.nodes.length&&<button className={button} onClick={()=>setLimit(v=>v+80)}>Показати ще ({preview.stage.nodes.length-limit})</button>}
      {live&&!published&&<div className="space-y-2">{!scope&&<label>Пароль адміністратора<input className={field} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>}<button className={button} disabled={busy||(!scope&&!password)} onClick={publish}>{attempted?'Повторити той самий запит':preview.configuration.technical||scope?.append?.technical?'Підтвердити технічний турнір / етап':'Підтвердити та опублікувати'}</button></div>}
      {published&&<p role="status" className="text-green-300">Опубліковано. Ідентифікатор: {preview.configuration.requestId}</p>}
    </section>}
    {error&&<p role="alert" className="rounded bg-red-950 p-3 text-red-200">{error}</p>}
    </div>
  </main>;
}
