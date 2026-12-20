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
const steps=['Основне','Учасники','Правила','Жеребкування','Підтвердження'] as const;
const formatLabels:Record<StageFormat,string>={single_elimination:'Плей-оф',league:'Ліга',groups:'Групи'};
const activityLabels:Record<Activity,string>={active:'Активний',reserve:'Резерв',inactive:'Неактивний'};
export default function ConstructorEditor({catalog,live,scope,onBack}:{catalog:Player[];live:boolean;scope?:Scope;onBack?:()=>void}){
  const [technical,setTechnical]=useState(false);
  const [step,setStep]=useState(1);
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
    if(step!==5||!live||!preview||busy||published||(!scope&&!password))return;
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
  const go=(next:number)=>{setStep(next);setError('');setPassword('');};
  const next=()=>{
    if(busy||attempted)return;
    if(step===1){
      if(!title.trim()||/[\u0000-\u001f\u007f]/.test(title.trim())){setError('Вкажіть назву турніру.');return;}
      go(2);
    }else if(step===2){
      const min=format==='single_elimination'||format==='groups'?4:2;
      if(selected.length<min||selected.length>64){setError('Виберіть від '+min+' до 64 учасників.');return;}
      if((technical||scope?.append?.technical)&&selected.some(id=>roster.get(id)!=='active')){setError('Для технічного турніру потрібні активні гравці власної бази.');return;}
      go(3);
    }else if(step===3){go(4);}
    else if(step===4&&preview&&!error){go(5);}
  };
  const label=(id:string|null,bye=false)=>id===null?(bye?'BYE':'Очікується'):names.get(preview?.stage.plan.entries.find(e=>e.id===id)?.playerId??'')??'Очікується';
  return <main className="min-h-screen w-full flex-1 bg-il-background text-il-text [color-scheme:dark]">
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
    <header className="space-y-2">
      {scope?(onBack?<button disabled={busy||attempted&&!published} onClick={onBack} className="min-h-10 text-blue-300">← {scope.orgName}</button>:<p className="text-blue-300">{scope.orgName}</p>):<Link href="/admin" className="inline-flex min-h-10 items-center text-sm font-medium text-blue-300 hover:text-blue-200">← Адміністрування</Link>}
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{scope?.append?'Додати етап':'Конструктор турнірів'}</h1>
    </header>
    {!live&&<p className="rounded-xl border border-amber-700/70 bg-amber-950/40 p-3 text-sm text-amber-200">Локальний перегляд. Дані не зберігаються, публікація вимкнена.</p>}
    <ol aria-label="Кроки конструктора" className="grid grid-cols-2 gap-2 sm:grid-cols-5">{steps.map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} className={'min-w-0 rounded-lg border px-3 py-2 text-sm font-semibold '+(step===i+1?'border-blue-400 bg-blue-950 text-blue-100':i+1<step?'border-il-border bg-il-surface text-emerald-300':'border-il-border bg-il-surface text-il-secondary')}><span className="mr-2 tabular-nums">{i+1}.</span>{label}</li>)}</ol>
    {step===1&&<section className={panel}>
      <h2 id="constructor-settings-heading" className="text-lg font-semibold">Основні налаштування</h2>
      <fieldset aria-labelledby="constructor-settings-heading" disabled={busy||attempted} className="min-w-0 space-y-4">
      {scope?.technicalEnabled&&!scope.append&&<label className="block"><input type="checkbox" checked={technical} onChange={e=>change(()=>setTechnical(e.target.checked))}/> Технічний турнір (без публічної історії та статистики)</label>}
      {(technical||scope?.append?.technical)&&<p className="text-sm text-amber-200">Технічний режим незмінний після публікації. Обирайте лише гравців, які погодилися на перевірку.</p>}
      <label className="block">Назва турніру<input className={field} maxLength={160} value={title} readOnly={!!scope?.append} onChange={e=>change(()=>setTitle(e.target.value))}/></label>
      <label className="block">Назва етапу<input className={field} maxLength={120} placeholder={format==='single_elimination'?'Плей-оф':format==='league'?'Ліга':'Груповий етап'} value={name} onChange={e=>change(()=>setName(e.target.value))}/></label>
      <fieldset className="space-y-2"><legend className="font-medium">Формат етапу</legend><div className="grid gap-3 sm:grid-cols-3">{([['single_elimination','Вибування після поразки в парі'],['league','Кожен з кожним в одній таблиці'],['groups','Окремі групи зі своїми таблицями']] as const).map(([v,description])=><label key={v} className={'flex cursor-pointer items-start gap-3 rounded-xl border p-4 '+(format===v?'border-blue-400 bg-blue-950':'border-il-border bg-il-background')}><input type="radio" name="format" className="mt-1 accent-blue-500" checked={format===v} onChange={()=>change(()=>{setFormat(v);setManualSizes(null);})}/><span><strong className="block">{formatLabels[v]}</strong><span className="mt-1 block text-sm text-il-secondary">{description}</span></span></label>)}</div></fieldset>
      </fieldset>
    </section>}
    {step===2&&<section className={panel}>
      <h2 id="constructor-players-heading" className="text-lg font-semibold">Учасники <span className="ml-1 text-sm font-medium tabular-nums text-il-secondary">({selected.length}/64)</span></h2>
      <fieldset aria-labelledby="constructor-players-heading" disabled={busy||attempted} className="min-w-0 space-y-3">
      {scope&&<><div className="flex flex-wrap gap-2"><button type="button" className={tab==='local'?button:'min-h-10 rounded-lg border border-il-border bg-il-background px-4 py-2 font-semibold'} aria-pressed={tab==='local'} onClick={()=>setTab('local')}>Мої гравці ({roster.size})</button><button type="button" className={tab==='global'?button:'min-h-10 rounded-lg border border-il-border bg-il-background px-4 py-2 font-semibold'} aria-pressed={tab==='global'} onClick={()=>setTab('global')}>Глобальний каталог</button></div></>}
      <div className={'grid items-end gap-2 '+(scope?'md:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)_auto]':'')}><label className="min-w-0">Пошук<input className={field} placeholder="Пошук гравця" value={query} onChange={e=>setQuery(e.target.value)}/></label>{scope&&<><label className="min-w-0">Активність<select className={field} value={activity} onChange={e=>setActivity(e.target.value as Activity|'all')}><option value="all">Усі</option>{Object.entries(activityLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={activitySort} onChange={e=>setActivitySort(e.target.checked)}/> Сортувати за активністю</label></>}</div>
      <div className="grid gap-3 lg:grid-cols-2"><div><h3 className="mb-2 font-semibold">Каталог</h3><div className="grid max-h-80 grid-cols-1 gap-1 overflow-auto rounded-lg border border-il-border bg-il-background p-2 sm:grid-cols-2">{shown.map(p=><label key={p.id} className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-il-elevated"><input className="shrink-0 accent-blue-500" type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id)}/><span className="min-w-0 break-words">{p.nickname}{scope&&roster.has(p.id)&&<span className="ml-1 text-xs text-il-secondary">· {activityLabels[roster.get(p.id)!]}</span>}</span></label>)}</div></div>
      <div><h3 className="mb-2 font-semibold">Обрані учасники ({selected.length})</h3>{selected.length===0&&<p className="text-sm text-il-secondary">Оберіть гравців у каталозі.</p>}<ol className="max-h-80 list-decimal space-y-1 overflow-auto pl-6 text-sm">{selected.map((id,i)=><li key={id} className="py-1">{names.get(id)} <button className="px-2 py-1 text-blue-300 disabled:opacity-30" aria-label={"Перемістити вище: "+names.get(id)} disabled={i===0} onClick={()=>change(()=>setSelected(a=>{const b=[...a];[b[i-1],b[i]]=[b[i],b[i-1]];return b;}))}>↑</button><button className="px-2 py-1 text-blue-300 disabled:opacity-30" aria-label={"Перемістити нижче: "+names.get(id)} disabled={i===selected.length-1} onClick={()=>change(()=>setSelected(a=>{const b=[...a];[b[i+1],b[i]]=[b[i],b[i+1]];return b;}))}>↓</button><button className="px-1 py-1 text-red-300" aria-label={"Вилучити: "+names.get(id)} onClick={()=>toggle(id)}>Вилучити</button></li>)}</ol></div></div>
      </fieldset>
    </section>}
    {step===3&&<section className={panel}><h2 className="text-lg font-semibold">Правила · {formatLabels[format]}</h2><p className="text-sm text-il-secondary">{selected.length} учасників</p><fieldset disabled={busy||attempted} className="space-y-4">
      {format==='single_elimination'?<div className="grid gap-3 sm:grid-cols-2">
        <label>Раунди<select className={field} value={series} onChange={e=>change(()=>setSeries(e.target.value as SeriesFormat))}>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Фінал<select className={field} value={finalSeries} onChange={e=>change(()=>setFinalSeries(e.target.value as SeriesFormat))}>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label><input type="checkbox" checked={bronze} onChange={e=>change(()=>setBronze(e.target.checked))}/> Матч за третє місце</label>
        <details className="sm:col-span-2 rounded-lg border border-il-border p-3"><summary className="cursor-pointer text-blue-200">Розширені правила</summary><label className="mt-3 block"><input type="checkbox" checked={autoOpen} onChange={e=>change(()=>setAutoOpen(e.target.checked))}/> Автоматично відкривати готові пари</label></details>
      </div>:<div className="space-y-3">
        <label>Кількість кіл<select className={field} value={circles} onChange={e=>change(()=>setCircles(Number(e.target.value)))}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
        {format==='groups'&&<div className="space-y-2">
          <label>Кількість груп<select className={field} value={groupCount} onChange={e=>change(()=>{setGroupCount(Number(e.target.value));setManualSizes(null);})}>{Array.from({length:Math.max(2,Math.floor(selected.length/2))-1},(_,i)=>i+2).concat(groupCount>Math.max(2,Math.floor(selected.length/2))?[groupCount]:[]).map(n=><option key={n}>{n}</option>)}</select></label>
          <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>change(()=>setManualSizes(null))}>Розподілити порівну</button><button type="button" className={button} disabled={!groupSizes.length} onClick={()=>change(()=>setManualSizes([...groupSizes]))}>Задати розміри</button></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{groupSizes.map((n,i)=><label key={i}>Група {i+1}<input className={field} type="number" min={2} max={64} readOnly={manualSizes===null} value={n} onChange={e=>change(()=>setManualSizes(a=>a?.map((x,j)=>i===j?Number(e.target.value):x)??null))}/></label>)}</div>
          {!groupSizesValid(groupSizes,selected.length)&&<p className="text-sm text-amber-200">Сума розмірів має дорівнювати кількості вибраних гравців; від 2 у кожній групі.</p>}
        </div>}
        <details className="space-y-3 rounded-lg border border-il-border p-3"><summary className="cursor-pointer text-blue-200">Розширені правила · очки та критерії рівності</summary><div className="grid grid-cols-3 gap-2">{([['win','Перемога'],['draw','Нічия'],['loss','Поразка']] as const).map(([k,l])=><label key={k}>{l}<input type="number" min={0} max={100} className={field} value={points[k]} onChange={e=>change(()=>setPoints(p=>({...p,[k]:Number(e.target.value)})))}/></label>)}</div>
        <p>Критерії рівності очок (у порядку вибору)</p>
        {tieOptions.map(([v,l])=><label className="block" key={v}><input type="checkbox" checked={breaks.includes(v)} onChange={()=>change(()=>setBreaks(a=>a.includes(v)?a.filter(x=>x!==v):[...a,v]))}/> {breaks.includes(v)?breaks.indexOf(v)+1+'. ':''}{l}</label>)}
        </details>
      </div>}
      </fieldset>
    </section>}

    {step===4&&<section className={panel}><h2 className="text-lg font-semibold">Жеребкування та календар</h2>
      <p className="text-sm text-il-secondary">Сформуйте {format==='league'?'календар':'розподіл'} за порядком обраних гравців або випадково. Після цього можна перевірити й скоригувати розподіл.</p>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||attempted} onClick={()=>makePreview()}>Сформувати за списком</button><button className={button} disabled={busy||attempted} onClick={()=>makePreview(true)}>Випадкове жеребкування</button></div>
    </section>}
    {step===4&&preview&&<section className={panel}>
      <h2 className="text-lg font-semibold">Попередній перегляд календаря</h2>
      <p>{preview.counts.participants} учасників · {preview.configuration.rules.format==='single_elimination'?<>{preview.counts.slots} позицій протистоянь · {preview.counts.byes} проходів без гри · {preview.counts.games} початкових матчів</>:<>{preview.counts.games} матчів календаря</>}</p>
      {preview.configuration.draw&&<fieldset disabled={busy||attempted} className="grid min-w-0 gap-2 lg:grid-cols-2"><legend className="mb-2 font-medium text-il-secondary">Пари першого раунду · змінюйте позиції у списках</legend>{Array.from({length:preview.configuration.draw.length/2},(_,pair)=><div className="min-w-0 rounded-lg border border-il-border bg-il-background p-2.5" key={pair}><p className="mb-1 text-xs font-medium text-blue-200">Пара {pair+1}</p><div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">{[pair*2,pair*2+1].map((i,side)=><div key={i} className="contents">{side===1&&<span className="text-xs font-bold text-il-secondary" aria-hidden="true">VS</span>}<select aria-label={`Пара ${pair+1}, позиція ${i+1}`} className="min-h-10 w-full min-w-0 rounded-lg border border-slate-600 bg-il-surface px-2 py-2 text-sm text-il-text focus-visible:border-blue-400 focus-visible:outline-none" value={i} onChange={e=>swapDraw(i,Number(e.target.value))}>{preview.configuration.draw!.map((p,j)=><option key={j} value={j}>{j+1}. {p===null?'BYE':names.get(p)}</option>)}</select></div>)}</div></div>)}</fieldset>}
      {preview.configuration.rules.format==='single_elimination'&&<details className="rounded-lg border border-il-border p-3"><summary className="cursor-pointer text-blue-200">Додаткові правила окремих раундів</summary><fieldset disabled={busy||attempted} className="mt-3 min-w-0 space-y-2">

        {Array.from({length:Math.log2(preview.configuration.draw!.length)-1},(_,i)=>String(i+1)).map(round=><label key={round} className="block">Раунд {round}<select className={field} value={preview.configuration.roundSeries?.[round]??'default'} onChange={e=>updateSeries(round,e.target.value as SeriesFormat|'default')}><option value="default">Як у налаштуваннях</option>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>)}
        {preview.configuration.rules.thirdPlace&&<label>Третє місце<select className={field} value={preview.configuration.bronzeSeries??'default'} onChange={e=>updateSeries('bronze',e.target.value as SeriesFormat|'default')}><option value="default">Як у налаштуваннях</option>{seriesOptions.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
      </fieldset></details>}
      {preview.configuration.groups&&<fieldset disabled={busy||attempted} className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-il-secondary">Склад груп — можна міняти гравців місцями</legend>{preview.configuration.groups.map((g,i)=><div key={i} className="rounded-lg border border-il-border p-3"><p className="font-semibold">Група {i+1}</p>{g.map((id,j)=><label className="block" key={j}><span className="sr-only">Група {i+1}, позиція {j+1}</span><select className={field} value={id} onChange={e=>swapGroup(i,j,e.target.value)}>{preview.configuration.groups!.flat().map(p=><option key={p} value={p}>{names.get(p)}</option>)}</select></label>)}</div>)}</fieldset>}
      <div className="max-h-96 overflow-auto rounded-lg border border-il-border bg-il-background px-3">{preview.stage.nodes.slice(0,limit).map(n=><div key={n.key} className="border-b border-slate-700 py-2">Раунд {n.round}{n.groupNo? ' · Група '+n.groupNo:''}{n.kind==='bronze'?' · Третє місце':n.kind==='final'?' · Фінал':''}: {label(n.entryA,n.status==='bye')} — {label(n.entryB,n.status==='bye')} {n.status==='bye'?' (прохід без гри)':n.status==='waiting'?' (очікується)':''}</div>)}</div>
      {limit<preview.stage.nodes.length&&<button className={button} onClick={()=>setLimit(v=>v+80)}>Показати ще ({preview.stage.nodes.length-limit})</button>}
    </section>}
    {step===5&&preview&&<section className={panel}><h2 className="text-lg font-semibold">Перевірка перед публікацією</h2>
      <div className="rounded-xl border border-il-border bg-il-background p-4"><h3 className="break-words text-xl font-bold">{preview.configuration.title}</h3><p className="mt-1 text-il-secondary">{preview.configuration.name} · {formatLabels[preview.configuration.rules.format]}</p><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"><p>Учасники <strong className="block text-xl">{preview.counts.participants}</strong></p><p>{format==='single_elimination'?'Початкові матчі':'Матчі календаря'} <strong className="block text-xl">{preview.counts.games}</strong></p>{format==='single_elimination'&&<p>Проходи без гри <strong className="block text-xl">{preview.counts.byes}</strong></p>}</div></div>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-il-border p-3"><h3 className="font-semibold">Правила</h3>{preview.configuration.rules.format==='single_elimination'?<div className="mt-2 space-y-1 text-sm"><p>Раунди: {seriesOptions.find(([v])=>v===series)?.[1]}</p><p>Фінал: {seriesOptions.find(([v])=>v===finalSeries)?.[1]}</p><p>Матч за третє місце: {bronze?'Так':'Ні'}</p><p>Відкриття пар: {autoOpen?'Автоматично':'Вручну'}</p>{Object.entries(preview.configuration.roundSeries??{}).map(([r,v])=><p key={r}>Раунд {r}: {seriesOptions.find(([k])=>k===v)?.[1]}</p>)}{preview.configuration.bronzeSeries&&<p>Третє місце: {seriesOptions.find(([k])=>k===preview.configuration.bronzeSeries)?.[1]}</p>}</div>:<div className="mt-2 space-y-1 text-sm"><p>Кількість кіл: {circles}</p><p>Очки: {points.win} / {points.draw} / {points.loss}</p><p>Рівність очок: {breaks.map(v=>tieOptions.find(([k])=>k===v)?.[1]).join(' → ')||'Не задано'}</p>{format==='groups'&&<p>Групи: {groupSizes.join(' / ')}</p>}</div>}</div>
      <div className="rounded-lg border border-il-border p-3"><h3 className="font-semibold">Учасники</h3><ol className="mt-2 max-h-56 list-decimal space-y-1 overflow-auto pl-5 text-sm">{preview.configuration.playerIds.map(id=><li key={id}>{names.get(id)}</li>)}</ol></div></div>
      {preview.configuration.draw&&<details className="rounded-lg border border-il-border p-3"><summary className="cursor-pointer text-blue-200">Пари першого раунду</summary><ol className="mt-3 grid gap-2 sm:grid-cols-2">{Array.from({length:preview.configuration.draw.length/2},(_,i)=>{const a=preview.configuration.draw![i*2],b=preview.configuration.draw![i*2+1];return <li className="rounded bg-il-background p-2 text-sm" key={i}>{i+1}. {a===null?'BYE':names.get(a)} — {b===null?'BYE':names.get(b)}</li>;})}</ol></details>}
      {preview.configuration.groups&&<details className="rounded-lg border border-il-border p-3"><summary className="cursor-pointer text-blue-200">Склад груп</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">{preview.configuration.groups.map((g,i)=><div className="rounded bg-il-background p-2 text-sm" key={i}><strong>Група {i+1}</strong><ul className="mt-1 space-y-1">{g.map(id=><li key={id}>{names.get(id)}</li>)}</ul></div>)}</div></details>}
      {(preview.configuration.technical||scope?.append?.technical)&&<p className="text-sm text-amber-200">Технічний режим: результати не ввійдуть до спортивної історії.</p>}
      {!live&&<p className="text-amber-200 text-sm">Перевірку завершено. Публікація в локальному перегляді недоступна.</p>}
      {live&&!published&&<div className="space-y-2">{!scope&&<label>Пароль адміністратора<input className={field} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>}<button className={button} disabled={busy||(!scope&&!password)} onClick={publish}>{attempted?'Повторити той самий запит':preview.configuration.technical||scope?.append?.technical?'Підтвердити технічний турнір / етап':'Підтвердити та опублікувати'}</button></div>}
      {published&&<p role="status" className="text-green-300">Опубліковано. Ідентифікатор: {preview.configuration.requestId}</p>}
    </section>}
    {error&&<p role="alert" className="rounded bg-red-950 p-3 text-red-200">{error}</p>}
    {!attempted&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-il-border bg-il-surface p-3"><button type="button" className="min-h-10 rounded-lg border border-slate-600 px-4 py-2 disabled:opacity-40" disabled={step===1||busy} onClick={()=>go(step-1)}>Назад</button><span className="text-sm text-il-secondary">Крок {step} з {steps.length}</span>{step<5?<button type="button" className={button} disabled={busy||(step===4&&(!preview||!!error))} onClick={next}>{step===4?'До підтвердження':'Далі'}</button>:<span/>}</div>}

    </div>
  </main>;
}
