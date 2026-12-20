'use client';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import type {GameResult} from '../../lib/universal-tournament-contract.mjs';
import type {Match,Submission,SubmitRequest,CabinetOrganization,CabinetMatchStatus,CabinetMatchPage,CabinetMatchGroup} from '../../lib/universal-requests.mjs';
import {button,field,panel,Paging,SubmissionText,EvidenceButton,universalRequest} from '../account-ui/UniversalRequestUI';
import PlayerEmblem from '../PlayerEmblem';
import {PreparedEvidence} from './PlayerResultV2';
import {prepareResultEvidenceFile,readResultEvidencePaste} from '../../lib/result-evidence-browser';
type Page<T>={items:T[];more:boolean};
const statuses:Record<Match['status'],string>={scheduled:'Очікується результат',played:'Підтверджено',technical_score:'Технічний результат',closed_unplayed:'Закрито без гри',cancelled:'Не проводиться'};
function SubmitForm({game,playerId,onSaved,onClose,emblems,preview=false}:{game:Match;playerId:string;onSaved:()=>Promise<void>;onClose:()=>void;emblems:Record<string,string>;preview?:boolean}){
 const [a,setA]=useState(''),[b,setB]=useState(''),[side,setSide]=useState<'A'|'B'>('A'),[decider,setDecider]=useState<NonNullable<GameResult['decider']>>('penalties');
 const [file,setFile]=useState<File>(),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [preparing,setPreparing]=useState(false);
 const evidenceLock=useRef(false),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dialog.current;d?.showModal();return()=>{d?.close();};},[]);
 async function prepare(f:File){if(evidenceLock.current||lock.current)return; evidenceLock.current=true;setPreparing(true);setFile(undefined);retry.current=null;setError('');
  try{setFile(await prepareResultEvidenceFile(f));}catch(e){setError(e instanceof Error?e.message:'Не вдалося підготувати скріншот.');}finally{evidenceLock.current=false;setPreparing(false);}
 }
 const lock=useRef(false),retry=useRef<{key:string;id:string}|null>(null);
 const needs=game.kind!=='table'&&game.series!=='aggregate_two'&&a!==''&&b!==''&&Number(a)===Number(b);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(lock.current||evidenceLock.current||preview)return;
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
 return <dialog ref={dialog} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-auto rounded-2xl border border-blue-400/35 bg-[#0a1a2b] p-4 text-white shadow-2xl backdrop:bg-black/75" onCancel={e=>{e.preventDefault();if(!busy&&!preparing)onClose();}}>
 <div className="mb-4 flex items-center justify-between gap-2"><h3 className="text-lg font-bold">Подання результату · Матч {game.number}</h3><button type="button" className={button} disabled={busy||preparing} onClick={onClose}>Закрити</button></div>
 <form className="space-y-3" onSubmit={submit} onPaste={e=>{const pasted=readResultEvidencePaste(e.clipboardData);if(pasted.kind==='none')return;e.preventDefault();if(pasted.kind==='image')void prepare(pasted.file);else setError('Вставте один скріншот.');}}>
  <p className="text-xs text-blue-200">{game.tournament} · {game.stage}</p>
  <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#07121f] p-3 text-center">{([{name:game.nameA,id:game.playerA,value:a,set:setA},{name:game.nameB,id:game.playerB,value:b,set:setB}]).map(p=><label key={p.id} className="flex min-w-0 flex-col items-center gap-2 break-words text-sm font-bold"><PlayerEmblem nickname={p.name} initials={Array.from(p.name).slice(0,2).join('').toUpperCase()} src={emblems[p.id]}/><span className="w-full [overflow-wrap:anywhere]">{p.name}</span><input className="h-12 w-16 rounded-lg border border-blue-400/35 bg-[#0a1a2b] text-center text-2xl font-black tabular-nums" aria-label={'Голи: '+p.name} value={p.value} onChange={e=>p.set(e.target.value)} inputMode="numeric" maxLength={2} disabled={busy} required/></label>)}</div>
  {needs&&<div className="grid gap-2 sm:grid-cols-2"><label>Тай-брейк<select className={field} disabled={busy} value={decider} onChange={e=>setDecider(e.target.value as NonNullable<GameResult['decider']>)}><option value="penalties">Пенальті</option><option value="golden_goal">Золотий гол</option><option value="organizer_rule">За регламентом</option></select></label><label>Переможець<select className={field} disabled={busy} value={side} onChange={e=>setSide(e.target.value as 'A'|'B')}><option value="A">{game.nameA}</option><option value="B">{game.nameB}</option></select></label></div>}
  <div className="space-y-2 rounded-xl border border-blue-400/20 p-3"><label className="block text-sm">Скріншот {game.requiredEvidence?'(обов’язково)':'(необов’язково)'}<input className={field} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||preparing} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void prepare(f);}}/></label><p className="text-xs text-slate-300">Або вставте зображення Ctrl+V.</p>{preparing&&<p role="status">Підготовка скріншота…</p>}{file&&<><PreparedEvidence file={file}/><button type="button" className={button} disabled={busy||preparing} onClick={()=>{retry.current=null;setFile(undefined);}}>Прибрати</button></>}</div>
  <label className="block text-sm">Коментар (необов’язково)<textarea className={field} maxLength={1000} rows={2} disabled={busy} value={comment} onChange={e=>setComment(e.target.value)}/></label>
  <button className={button} disabled={busy||preparing||preview} type="submit">{busy?'Надсилання…':game.pendingId?'Подати нову версію':'Подати результат'}</button>
  {error&&<p className="text-red-300" role="alert">{error}</p>}{notice&&<p role="status" className="text-green-300">{notice}</p>}
 {preview&&<p className="text-xs text-amber-200">Локальний перегляд. Надсилання вимкнено.</p>}
 </form></dialog>;
}
const cardClass='min-w-0 space-y-3 rounded-xl border border-blue-400/20 bg-[#101e30] p-3 sm:p-4 lg:space-y-2 lg:p-3';
const filterClass='mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white lg:py-1.5 xl:min-w-0';
function Identity({name,id,emblems}:{name:string;id:string;emblems:Record<string,string>}){
 return <div className="flex min-w-0 flex-col items-center gap-1.5"><PlayerEmblem nickname={name} initials={Array.from(name).slice(0,2).join('').toUpperCase()} src={Object.hasOwn(emblems,id)?emblems[id]:undefined}/><span className="w-full break-words text-xs font-bold [overflow-wrap:anywhere] sm:text-sm">{name}</span></div>;
}
function MatchCard({group,playerId,emblems,onOpen}:{group:CabinetMatchGroup;playerId:string;emblems:Record<string,string>;onOpen:(game:Match)=>void}){
 const first=group.games[0],ownA=first.playerA===playerId;
 const score=(g:Match)=>g.playerA===playerId?[g.goalsA,g.goalsB]:[g.goalsB,g.goalsA];
 const scored=(g:Match)=>['played','technical_score'].includes(g.status)&&g.goalsA!==null&&g.goalsB!==null;
 const aggregate=first.series==='aggregate_two'&&group.games.length===2&&group.games.every(scored);
 const totals=aggregate?group.games.reduce<[number,number]>((n,g)=>{const [a,b]=score(g);return [n[0]+a!,n[1]+b!];},[0,0]):group.games.length===1&&scored(first)?score(first):null;
 const color=(a:number|null,b:number|null)=>a===null||b===null?'text-slate-300':a>b?'text-emerald-300':a<b?'text-red-300':'text-amber-200';
 return <article className={cardClass}>
 <p className="text-xs font-semibold text-blue-200">{first.tournament}</p>
 <p className="text-xs text-slate-300">{first.stage} · Раунд {first.round}</p>
 <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-[#0a1525] p-2 text-center lg:py-1.5">
 <Identity name={ownA?first.nameA:first.nameB} id={ownA?first.playerA:first.playerB} emblems={emblems}/>
 <div>{totals?<><p className={'whitespace-nowrap text-lg font-black tabular-nums sm:text-2xl '+color(totals[0],totals[1])}>{totals[0]} : {totals[1]}</p><p className="text-[10px] text-slate-300">{aggregate?'Сумарний рахунок':'Рахунок'}</p></>:<strong className="text-lg text-slate-400">VS</strong>}</div>
 <Identity name={ownA?first.nameB:first.nameA} id={ownA?first.playerB:first.playerA} emblems={emblems}/>
 </div>
 <div className="space-y-1.5">{group.games.map(g=>{const [a,b]=score(g),mine=g.playerA===playerId;return <div key={g.gameId} className="space-y-2 rounded-lg bg-[#14243a] px-2 py-2 text-xs sm:text-sm lg:space-y-1.5 lg:py-1.5">
 <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-slate-200">Матч {g.number}</span>{scored(g)?<strong className={color(a,b)}>{a} : {b}</strong>:<span className="text-blue-200">{g.status==='scheduled'&&g.slotStatus==='ready'?'Ще не відкрито':statuses[g.status]}</span>}</div>
 {g.status==='technical_score'&&<p className="text-amber-200">Технічний результат</p>}
 {g.decider&&<p className="text-blue-200">{g.decider==='penalties'?'Пенальті':g.decider==='golden_goal'?'Золотий гол':'Тай-брейк за регламентом'} · {g.winnerSide==='A'?g.nameA:g.nameB}</p>}
 {g.pendingId&&g.status==='scheduled'&&<p className="text-amber-200">Заявлено {mine?g.pendingGoalsA:g.pendingGoalsB} : {mine?g.pendingGoalsB:g.pendingGoalsA} · Очікує перевірки</p>}
 {g.status==='scheduled'&&g.slotStatus==='open'&&g.stageStatus==='published'&&g.tournamentStatus==='published'&&<button type="button" className={button+' w-full lg:min-h-9 lg:py-1.5'} onClick={()=>onOpen(g)}>{g.pendingId?'Подати нову версію':'Подати результат'}</button>}
 </div>;})}</div>
 {group.games.every(scored)&&<p className="text-center text-xs font-semibold text-emerald-300">Підтверджено</p>}
 </article>;
}
export type CabinetPreviewData={organizations:CabinetOrganization[];matches:CabinetMatchPage;history:Page<Submission>};
export default function UniversalCabinetRequests({playerId,mode,legacy,previewData}:{playerId:string;mode:'matches'|'history';legacy?:ReactNode;previewData?:CabinetPreviewData}){
 const [orgs,setOrgs]=useState<CabinetOrganization[]|null>(previewData?.organizations??null);
 const [orgId,setOrgId]=useState('iron'),[tournament,setTournament]=useState('all'),[status,setStatus]=useState<CabinetMatchStatus>('scheduled'),[opponent,setOpponent]=useState('');
 const [data,setData]=useState<CabinetMatchPage|Page<Submission>|null>(null),[page,setPage]=useState(0),[busy,setBusy]=useState(false),[discovering,setDiscovering]=useState(false),[error,setError]=useState(''),[orgError,setOrgError]=useState(''),[selected,setSelected]=useState<Match|null>(null);
 const [notice,setNotice]=useState('');
 const lock=useRef(false),discoveryLock=useRef(false),applied=useRef({tournament:'all',status:'scheduled' as CabinetMatchStatus,opponent:''});
 async function discover(){
  if(discoveryLock.current||previewData)return;discoveryLock.current=true;setDiscovering(true);setOrgError('');
  try{const r=await universalRequest<{items:CabinetOrganization[]}>({op:'cabinet_organizations',playerId});setOrgs(r.items);}
  catch(e){setOrgError(e instanceof Error?e.message:'Не вдалося завантажити організації.');}
  finally{discoveryLock.current=false;setDiscovering(false);}
 }
 useEffect(()=>{
  if(previewData)return;
  function activate(){const hash=window.location.hash;if(hash==='#cabinet-section-'+(mode==='matches'?'matches':'results')||(mode==='matches'&&hash==='#cabinet-matches')){if(orgs===null&&!orgError)void discover();}}
  activate();window.addEventListener('hashchange',activate);return()=>window.removeEventListener('hashchange',activate);
  // Only discover when the relevant mounted cabinet section is opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[playerId,mode,orgs,orgError,previewData]);
 async function load(id:string,p:number,filters=applied.current){
  if(lock.current||id==='iron')return;lock.current=true;setBusy(true);setError('');setSelected(null);setData(null);
  try{
   if(previewData){
    if(mode==='matches'){const items=previewData.matches.items.filter(g=>(filters.tournament==='all'||g.tournamentId===filters.tournament)&&g.games.some(x=>(filters.status==='all'||x.status===filters.status)&&(!filters.opponent||(x.playerA===playerId?x.nameB:x.nameA).toLowerCase().includes(filters.opponent.toLowerCase()))));setData({...previewData.matches,items});}
    else setData(previewData.history);
   }else if(mode==='matches')setData(await universalRequest<CabinetMatchPage>({op:'cabinet_matches',playerId,orgId:id,page:p,tournamentId:filters.tournament==='all'?null:filters.tournament,status:filters.status,opponent:filters.opponent}));
   else setData(await universalRequest<Page<Submission>>({op:'cabinet_history',playerId,orgId:id,page:p}));
   setPage(p);
  }catch(e){setError(e instanceof Error?e.message:'Не вдалося завантажити дані.');}
  finally{setBusy(false);lock.current=false;}
 }
 const available=(orgs??[]).filter(o=>mode==='matches'?o.hasMatches:o.hasHistory);
 const org=available.find(o=>o.orgId===orgId);
 const emblems=data&&'emblems' in data?data.emblems:{};
 function switchTo(id:string){
  if(lock.current||id===orgId)return;setOrgId(id);setTournament('all');setStatus('scheduled');setOpponent('');setSelected(null);setData(null);setNotice('');setError('');
  applied.current={tournament:'all',status:'scheduled',opponent:''};if(id!=='iron')void load(id,0);
 }
 return <div className="min-w-0 space-y-3 lg:space-y-2">
 {available.length>0&&<section className="rounded-xl border border-blue-400/35 bg-[#132942] p-3 lg:py-2"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-200 lg:mb-1">Організація</p><div role="group" aria-label="Організація" className="flex flex-wrap gap-2">{[{orgId:'iron',organization:'Iron League'},...available].map(o=><button key={o.orgId} type="button" aria-pressed={orgId===o.orgId} disabled={busy||!!selected} onClick={()=>switchTo(o.orgId)} className={'min-h-11 max-w-full break-words rounded-lg border px-4 py-2 text-sm font-bold lg:min-h-10 lg:py-1.5 '+(orgId===o.orgId?'border-blue-300 bg-blue-600 text-white shadow':'border-blue-400/25 bg-[#0a1a2b] text-blue-100 hover:bg-blue-900')}>{o.organization}</button>)}</div></section>}
 {discovering&&<p role="status" className="text-xs text-slate-300">Завантаження організацій…</p>}
 {orgError&&<p role="alert" className="text-sm text-amber-200">Організації недоступні. <button type="button" className="underline" onClick={()=>void discover()}>Повторити</button></p>}
 <div hidden={orgId!=='iron'}>{legacy}</div>
 {org&&<section className={panel+(mode==='matches'?' lg:space-y-2 lg:p-3':'')}>
 <div className="flex items-center justify-between gap-2"><h3 className="text-lg font-bold">{mode==='matches'?'Мої матчі':'Мої заявки та історія версій'}</h3><button type="button" className={button+' lg:min-h-9 lg:py-1.5'} disabled={busy||!!selected} onClick={()=>void load(orgId,page)}>Оновити</button></div>
 {mode==='matches'&&<form className="grid gap-2 sm:grid-cols-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-end" onSubmit={e=>{e.preventDefault();if(lock.current)return;applied.current={tournament,status,opponent:opponent.trim()};setNotice('');void load(orgId,0);}}>
 <label className="text-sm">Статус<select className={filterClass} disabled={busy} value={status} onChange={e=>setStatus(e.target.value as CabinetMatchStatus)}><option value="scheduled">До гри / перевірити статус</option><option value="played">Зіграні</option><option value="technical_score">Технічні результати</option><option value="closed_unplayed">Закриті без гри</option><option value="cancelled">Не проводяться</option><option value="all">Усі матчі</option></select></label>
 <label className="text-sm">Змагання<select className={filterClass} disabled={busy} value={tournament} onChange={e=>setTournament(e.target.value)}><option value="all">Усі змагання</option>{org.tournaments.filter(t=>t.hasMatches).map(t=><option key={t.tournamentId} value={t.tournamentId}>{t.tournament}</option>)}</select></label>
 <label className="text-sm">Суперник<input className={filterClass} maxLength={100} disabled={busy} placeholder="Нікнейм або ID" value={opponent} onChange={e=>setOpponent(e.target.value)}/></label>
 <button className={button+' sm:col-span-3 xl:col-span-1 xl:min-h-9 xl:py-1.5 xl:whitespace-nowrap'} type="submit" disabled={busy||!!selected}>Застосувати фільтри</button></form>}
 {busy&&<p role="status" className="text-sm text-blue-200">Завантаження…</p>}
 {error&&<p role="alert" className="text-red-300">{error}</p>}{notice&&<p role="status" className="text-emerald-300">{notice}</p>}
 {data&&data.items.length===0&&<p className="text-sm text-slate-300">{mode==='matches'?'Матчів за вибраними фільтрами немає.':'Заявок поки немає.'}</p>}
 {data&&mode==='matches'&&'emblems' in data&&<div className={'grid min-w-0 items-start gap-3 '+(data.items.length>1?'xl:grid-cols-2':'')}>{data.items.map(g=><MatchCard key={g.stageId+g.tieId} group={g} playerId={playerId} emblems={emblems} onOpen={setSelected}/>)}</div>}
 {data&&mode==='history'&&!('emblems' in data)&&data.items.map(r=><article key={r.id} className={cardClass}><SubmissionText item={r}/>{r.evidenceAvailable&&!previewData&&<EvidenceButton command={{op:'player_evidence',playerId,id:r.id}}/>}</article>)}
 {data&&<Paging page={page} more={data.more} busy={busy||!!selected} onPage={p=>void load(orgId,p)}/>}
 {selected&&<SubmitForm game={selected} playerId={playerId} emblems={emblems} preview={!!previewData} onClose={()=>setSelected(null)} onSaved={async()=>{setNotice('Стан заявки оновлено.');await load(orgId,page);}}/>}
 </section>}
 </div>;
}
