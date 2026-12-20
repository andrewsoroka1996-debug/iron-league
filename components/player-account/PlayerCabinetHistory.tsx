'use client';
import {useState,type ReactNode} from 'react';
import Link from 'next/link';
import {summarizeHistoricalGames,type CabinetHistory,type HistoricalCabinetGame} from '../../lib/player-cabinet-history.mjs';
import type {CabinetGame} from '../../lib/player-cabinet-season.mjs';
const card='min-w-0 space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5';
const field='mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-blue-400/20 bg-[#14243a] px-3 py-2 text-sm text-white';
const muted='text-sm text-slate-300';
const statusLabels={finished:'Зіграно',unplayed:'Не зіграно',closed_unplayed:'Закрито без гри'};
const stageLabels:Record<string,string>={'group':'Груповий етап','round-of-16':'1/8 фіналу','quarterfinal':'Чвертьфінал','semifinal':'Півфінал','final':'Фінал','third-place':'Матч за третє місце','league':'Ліга','playoff':'Плей-оф','qualification':'Кваліфікація'};
type HistoryListGame=Omit<HistoricalCabinetGame,'source'>&{source:HistoricalCabinetGame['source']|'interseason'};
// Read-only list projection: current official games only, one row per actual game.
const rowsOf=(history:CabinetHistory,current:readonly CabinetGame[]=[]):HistoryListGame[]=>{
  const rows=new Map<string,HistoryListGame>();
  for(const source of [history.personal,history.archive,history.coop])if(source.kind==='ready')for(const game of source.games)rows.set(game.key,game);
  for(const g of current){
    if(g.status!=='finished')continue;
    const key=`history:${g.key}`;
    rows.set(key,{key,source:g.source,season:g.season,competitionKey:g.competitionKey,competitionLabel:g.competitionLabel,
      opponentId:g.opponentId,opponentName:g.opponentName,home:g.home,stage:g.tieLabel??g.stage,groupName:g.groupName,
      round:g.round,leg:g.leg,playedAt:g.playedAt??null,status:'finished',goalsFor:g.goalsFor,goalsAgainst:g.goalsAgainst,
      isTiebreak:g.isTiebreak,href:rows.get(key)?.href??null,teamName:null,partnerName:null});
  }
  return [...rows.values()];
};
const complete=(history:CabinetHistory)=>[history.personal,history.archive,history.coop].every(s=>s.kind==='ready');
const label=(g:HistoryListGame)=>g.season===null?'Міжсезоння':`Сезон ${g.season}`;
const outcome=(g:HistoryListGame)=>g.status!=='finished'?'unplayed':g.goalsFor!>g.goalsAgainst!?'win':g.goalsFor!<g.goalsAgainst!?'loss':'draw';
const tones={win:'text-emerald-300 border-emerald-400/25 bg-emerald-500/10',loss:'text-red-300 border-red-400/25 bg-red-500/10',draw:'text-amber-200 border-amber-400/25 bg-amber-500/10',unplayed:'text-slate-300 border-white/10 bg-white/5'};
const outcomeLabels={win:'Перемога',loss:'Поразка',draw:'Нічия',unplayed:'Не зіграно'};
function SourceNotice({history}:{history:CabinetHistory}){
  if(complete(history))return null;
  const absent=[history.personal.kind!=='ready'?'Сезони 1–3':null,history.coop.kind!=='ready'?'Co-op':null,history.archive.kind!=='ready'?'Архівні міжсезонні':null].filter(Boolean);
  return <p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">Частина історії недоступна: {absent.join(', ')}. Показано лише завантажені дані.</p>;
}
function compareGames(a:HistoryListGame,b:HistoryListGame){
  // Official interseason results do not currently carry a playedAt date. Keep them visible
  // on the first pages of the combined history without inventing a match date.
  const undatedOfficial=(g:HistoryListGame)=>g.source==='interseason'&&g.playedAt===null;
  return Number(undatedOfficial(b))-Number(undatedOfficial(a))||Number(b.playedAt!==null)-Number(a.playedAt!==null)||((b.playedAt?Date.parse(b.playedAt):0)-(a.playedAt?Date.parse(a.playedAt):0))||
    (b.season??0)-(a.season??0)||a.competitionLabel.localeCompare(b.competitionLabel,'uk')||(b.round??0)-(a.round??0)||(b.leg??0)-(a.leg??0)||a.key.localeCompare(b.key);
}
export function HistoricalOverview({history,current,partial,profileHref}:{history:CabinetHistory;current:CabinetGame[];partial:boolean;profileHref:string}){
  const historical=[history.personal,history.archive].flatMap(s=>s.kind==='ready'?s.games:[]);
  const currentFinished=current.filter(g=>g.status==='finished').map(g=>({key:g.key,status:'finished' as const,goalsFor:g.goalsFor,goalsAgainst:g.goalsAgainst}));
  const stats=summarizeHistoricalGames([...historical,...currentFinished]);
  const available=history.personal.kind==='ready'||history.archive.kind==='ready'||!partial||currentFinished.length>0;
  const incomplete=history.personal.kind!=='ready'||history.archive.kind!=='ready'||partial;
  const values=[['Матчі',stats.matches,'text-white'],['Перемоги',stats.wins,'text-emerald-300'],['Нічиї',stats.draws,'text-amber-200'],['Поразки',stats.losses,'text-red-300'],['Голи',`${stats.goalsFor}:${stats.goalsAgainst}`,'text-blue-200'],['Перемог',stats.matches?`${(stats.wins/stats.matches*100).toLocaleString('uk-UA',{maximumFractionDigits:1})}%`:'—','text-blue-200']];
  return <section className={card}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">Iron League · Кар'єра</p><h3 className="mt-1 text-xl font-black">Моя статистика</h3><p className="mt-1 text-xs text-slate-300">Особисті зіграні матчі всіх доступних сезонів і міжсезоння</p></div><Link href={`${profileHref}#player-honours`} className="min-h-10 text-sm font-semibold text-blue-300 hover:text-blue-200">Трофеї та місця →</Link></div>
    {incomplete&&<p role="status" className="text-xs text-amber-200">Не всі джерела доступні. Показники не є повною статистикою кар'єри.</p>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{values.map(([name,value,tone])=><div key={name} className="min-w-0 rounded-xl border border-white/10 bg-[#13243b] p-3"><p className="text-xs text-slate-300">{name}</p><p className={`mt-1 break-words text-xl font-black tabular-nums ${tone}`}>{available?value:'—'}</p></div>)}</div>
    {history.coop.kind==='ready'&&history.coop.stats.matches>0&&<div className="rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-sm font-bold">Командні матчі Co-op</p><p className="mt-1 text-xs text-slate-300">{history.coop.stats.matches} матчів · {history.coop.stats.wins} В / {history.coop.stats.draws} Н / {history.coop.stats.losses} П · голи команди {history.coop.stats.goalsFor}:{history.coop.stats.goalsAgainst}</p><p className="mt-1 text-[11px] text-slate-400">За історичними складами команд; не включені до особистої статистики вище.</p></div>}
    <a href="#cabinet-section-matches" className="inline-flex min-h-10 items-center text-sm font-semibold text-blue-300">Переглянути мої матчі →</a>
  </section>;
}
export function HistoricalMatchList({history,current=[],currentPartial=false}:{history:CabinetHistory;current?:readonly CabinetGame[];currentPartial?:boolean}){
  const [scope,setScope]=useState('all'),[competition,setCompetition]=useState('all'),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[limit,setLimit]=useState(24);
  const all=rowsOf(history,current);
  const seasons=[...new Set([1,2,3,...all.flatMap(g=>g.season===null?[]:[g.season])])].sort((a,b)=>a-b);
  const scopes=[['all','Уся історія'],...seasons.map(n=>[String(n),`Сезон ${n}`]),['archive','Міжсезонні'],['coop','Командні Co-op']];
  const scoped=all.filter(g=>scope==='all'||(scope==='archive'?(g.source==='archive'||g.source==='interseason'):scope==='coop'?g.source==='coop':String(g.season)===scope));
  const competitions=[...new Map(scoped.map(g=>[g.competitionKey,`${label(g)} · ${g.competitionLabel}`])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  const query=search.normalize('NFC').trim().toLowerCase();
  const filtered=scoped.filter(g=>(competition==='all'||g.competitionKey===competition)&&(filter==='all'||outcome(g)===filter)&&(!query||[g.opponentName,g.opponentId,g.teamName,g.partnerName].some(s=>s?.normalize('NFC').toLowerCase().includes(query)))).sort(compareGames);
  return <section className={card}>
    <div><h3 className="text-xl font-black">Історія матчів</h3><p className="mt-1 text-xs text-slate-300">Поточні та архівні результати доступні лише для перегляду. Рахунок наведено з вашого боку; у Co-op — з боку команди.</p></div>
    <SourceNotice history={history}/>
    {currentPartial&&<p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">Частина поточних результатів недоступна. Показано лише завантажені дані.</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <label className="min-w-0 text-xs font-semibold text-slate-300">Період<select className={field} value={scope} onChange={e=>{setScope(e.target.value);setCompetition('all');setLimit(24);}}>{scopes.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold text-slate-300">Змагання<select className={field} value={competition} onChange={e=>{setCompetition(e.target.value);setLimit(24);}}><option value="all">Усі змагання</option>{competitions.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold text-slate-300">Результат<select className={field} value={filter} onChange={e=>{setFilter(e.target.value);setLimit(24);}}><option value="all">Усі результати</option><option value="win">Перемоги</option><option value="draw">Нічиї</option><option value="loss">Поразки</option><option value="unplayed">Не зіграні</option></select></label>
      <label className="min-w-0 text-xs font-semibold text-slate-300">Суперник<input className={field} value={search} onChange={e=>{setSearch(e.target.value);setLimit(24);}} placeholder="Нікнейм або ID" maxLength={128}/></label>
    </div>
    <p className="text-xs text-slate-400" role="status">Знайдено: {filtered.length} · Показано: {Math.min(limit,filtered.length)}</p>
    {!filtered.length&&<div className="rounded-xl border border-dashed border-blue-400/25 bg-[#111e31] p-6 text-center"><h4 className="font-bold">{all.length?'За цими фільтрами матчів немає':complete(history)&&!currentPartial?'Історія ще порожня':'Немає доступних історичних матчів'}</h4><p className="mt-2 text-sm text-slate-300">{all.length?'Змініть період або фільтри.':complete(history)&&!currentPartial?'Ваші перші результати з’являться після участі у змаганнях Iron League.':'Спробуйте оновити сторінку пізніше.'}</p></div>}
    <div className="space-y-2">{filtered.slice(0,limit).map(g=>{
      const result=outcome(g),detail=[g.stage?stageLabels[g.stage]??g.stage:null,g.groupName?g.groupName:null,g.round!==null&&g.source!=='interseason'?`Раунд / тур ${g.round}`:null,g.leg!==null?`Матч ${g.leg}`:null,g.isTiebreak?'Вирішальна гра':null,g.playedAt?new Date(g.playedAt).toLocaleDateString('uk-UA',{timeZone:'Europe/Kyiv'}):null].filter(Boolean).join(' · ');
      return <article key={g.key} className="grid min-w-0 gap-2 rounded-xl border border-white/10 bg-[#13243b] p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="min-w-0"><p className="break-words text-[11px] font-semibold text-blue-300">{label(g)} · {g.href?<Link href={g.href} className="hover:underline">{g.competitionLabel}</Link>:g.competitionLabel}</p><p className="mt-1 break-words text-sm font-bold">{g.source==='coop'?g.opponentName:<Link href={`/players/${encodeURIComponent(g.opponentId)}`} className="hover:text-blue-200">{g.opponentName}</Link>}</p>{g.teamName&&<p className="mt-1 break-words text-xs text-slate-300">Команда: {g.teamName}{g.partnerName?` · ${g.partnerName}`:''}</p>}{detail&&<p className="mt-1 break-words text-[11px] text-slate-400">{detail}</p>}</div><div className={`flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 sm:min-w-28 sm:flex-col ${tones[result]}`}><strong className="whitespace-nowrap text-lg font-black tabular-nums">{g.status==='finished'?`${g.goalsFor} : ${g.goalsAgainst}`:'—'}</strong><span className="text-right text-xs font-semibold">{g.status==='finished'?outcomeLabels[result]:statusLabels[g.status]}</span></div></article>;
    })}</div>
    {filtered.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+24)} className="min-h-11 w-full rounded-lg border border-blue-400/30 bg-blue-500/10 px-4 text-sm font-semibold text-blue-200 hover:bg-blue-500/20">Показати ще ({filtered.length-limit})</button>}
  </section>;
}
export function HistoryTabs({history,children,preferHistory=false,current=[],currentPartial=false}:{history:CabinetHistory;children:ReactNode;preferHistory?:boolean;current?:readonly CabinetGame[];currentPartial?:boolean}){
  const [showHistory,setShowHistory]=useState(preferHistory&&rowsOf(history,current).length>0);
  const btn=(active:boolean)=>`min-h-11 min-w-0 flex-1 rounded-lg px-3 py-2 text-sm font-bold lg:min-h-9 lg:py-1.5 ${active?'bg-blue-500/25 text-blue-100 ring-1 ring-inset ring-blue-400/40':'text-slate-300 hover:bg-white/5'}`;
  return <div className="min-w-0 space-y-3 lg:space-y-2"><div role="group" aria-label="Період матчів" className="flex gap-2 rounded-xl border border-blue-400/20 bg-[#0a1322] p-1.5 lg:p-1"><button type="button" aria-pressed={!showHistory} className={btn(!showHistory)} onClick={()=>setShowHistory(false)}>Поточні матчі</button><button type="button" aria-pressed={showHistory} className={btn(showHistory)} onClick={()=>setShowHistory(true)}>Історія матчів</button></div><div hidden={showHistory} className={showHistory?'hidden':'min-w-0 space-y-4'}>{children}</div><div hidden={!showHistory} className={showHistory?'min-w-0':'hidden'}><HistoricalMatchList history={history} current={current} currentPartial={currentPartial}/></div></div>;
}
export function HistoricalTournaments({history}:{history:CabinetHistory}){
  const seasonal=[history.personal,history.coop].flatMap(s=>s.kind==='ready'?s.games:[]);
  const groups=new Map<string,HistoricalCabinetGame[]>();for(const g of seasonal){const group=groups.get(g.competitionKey)??[];group.push(g);groups.set(g.competitionKey,group);}
  const entries=[...groups.values()].sort((a,b)=>(b[0].season??0)-(a[0].season??0)||a[0].competitionLabel.localeCompare(b[0].competitionLabel,'uk'));
  const archive=history.archive.kind==='ready'?history.archive.tournaments:[];
  return <section className={card}><div><h3 className="text-xl font-black">Завершені змагання</h3><p className="mt-1 text-xs text-slate-300">Сезони 1–3 та історичні міжсезонні турніри</p></div><SourceNotice history={history}/>{entries.length===0&&archive.length===0&&<p className={muted}>{complete(history)?'Участі в попередніх змаганнях ще немає.':'Історичні змагання недоступні.'}</p>}<div className="grid gap-2 sm:grid-cols-2">{archive.map(t=><Link key={t.key} href={t.href} className="min-w-0 rounded-xl border border-blue-400/20 bg-[#13243b] p-3 hover:border-blue-300/40"><p className="text-xs text-blue-300">Міжсезоння · Завершено</p><h4 className="mt-1 break-words font-bold">{t.title}</h4><p className="mt-1 text-xs text-slate-300">Зіграно: {t.matches}</p>{t.award&&<p className="mt-2 text-sm font-semibold text-amber-200">{t.award==='champion'?'Переможець':'Фіналіст'}</p>}</Link>)}{entries.map(group=>{const g=group[0],s=summarizeHistoricalGames(group);const content=<><p className="text-xs text-blue-300">{label(g)} · {g.source==='coop'?'Командні':'Архів'}</p><h4 className="mt-1 break-words font-bold">{g.competitionLabel}</h4><p className="mt-1 text-xs text-slate-300">Зіграно: {s.matches} · {s.wins} В / {s.draws} Н / {s.losses} П</p></>;const href=g.href&&group.every(match=>match.href===g.href)?g.href:null;return href?<Link key={g.competitionKey} href={href} className="min-w-0 rounded-xl border border-blue-400/20 bg-[#13243b] p-3 hover:border-blue-300/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300">{content}<p className="mt-2 text-xs font-semibold text-blue-300">Відкрити змагання →</p></Link>:<article key={g.competitionKey} className="min-w-0 rounded-xl border border-white/10 bg-[#13243b] p-3">{content}</article>;})}</div></section>;
}
