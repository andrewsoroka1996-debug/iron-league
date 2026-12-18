import type {ReactNode} from 'react';
import Link from 'next/link';
import SiteHeader from './public/SiteHeader';
import SiteFooter from './public/SiteFooter';
import PlayerEmblem from './PlayerEmblem';
import type {Organization,Tournament,PublicStage,PlayerName,SportsTotals,PlayerHistory} from '../lib/universal-catalog.mjs';
import type {StageNode} from '../lib/universal-stage-engine.mjs';

export const card='rounded-2xl border border-slate-700/70 bg-[#0b1523] p-4 sm:p-6';
const status:Record<string,string>={published:'Триває',completed:'Завершено',active:'Активна',suspended:'Призупинена',archived:'Архів',waiting:'Очікуються учасники',bye:'Прохід без гри',ready:'Очікує відкриття',open:'Відкрито',complete:'Завершено',scheduled:'Заплановано',played:'Зіграно',technical_score:'Технічний результат',closed_unplayed:'Закрито без гри',cancelled:'Скасовано'};
const decider:Record<string,string>={penalties:'пенальті',golden_goal:'золотий гол',organizer_rule:'рішення організатора'};
export const statusName=(v:string)=>status[v]??v;
export const orgUrl=(slug:string)=>'/organizations/'+encodeURIComponent(slug);
export const tournamentUrl=(o:string,t:string)=>orgUrl(o)+'/'+encodeURIComponent(t);
export const playerUrl=(id:string)=>'/players/'+encodeURIComponent(id);
export const playerHistoryUrl=(id:string)=>playerUrl(id)+'/universal';
export function CatalogShell({preview,children}:{preview:boolean;children:ReactNode}){
 return <main className="min-h-screen bg-[#050a13] text-slate-100"><SiteHeader/><div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6">
 {preview&&<p className="rounded-xl border border-amber-700/60 bg-amber-950/30 p-3 text-sm text-amber-200">Закритий перегляд власника платформи. Публічний доступ не увімкнено.</p>}
 {children}</div><SiteFooter/></main>;
}
export function Pages({page,more,href}:{page:number;more:boolean;href:(p:number)=>string}){
 if(!page&&!more)return null;
 return <nav aria-label="Сторінки" className="flex flex-wrap items-center justify-center gap-4 py-3 text-sm">
 {page>0&&<Link className="rounded-lg border border-slate-600 px-3 py-2" href={href(page-1)}>← Попередня</Link>}
 <span>Сторінка {page+1}</span>
 {more&&<Link className="rounded-lg border border-slate-600 px-3 py-2" href={href(page+1)}>Наступна →</Link>}</nav>;
}
export function TournamentCards({organization,tournaments}:{organization:Organization;tournaments:Tournament[]}){
 return <div className="grid gap-3 sm:grid-cols-2">{tournaments.map(t=><Link key={t.slug} href={tournamentUrl(organization.slug,t.slug)} className={card+' block hover:border-blue-500'}>
 <span className="text-xs text-blue-300">{statusName(t.status)}</span><h2 className="mt-1 text-lg font-bold">{t.title}</h2>
 <p className="mt-1 text-xs text-slate-400">{new Date(t.createdAt).toLocaleDateString('uk-UA',{timeZone:'Europe/Kyiv'})}</p>
 </Link>)}</div>;
}
function Stats({stats:s}:{stats:SportsTotals}){
 const values=[['Ігор зіграно',s.realPlayed],['Офіційні рахунки',s.played],['Перемоги',s.wins],['Нічиї',s.draws],['Поразки',s.losses],['Голи',s.goalsFor+':'+s.goalsAgainst]];
 return <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">{values.map(([label,value])=><div key={label} className="rounded-lg bg-slate-800/50 px-2 py-3 text-center"><dt className="text-xs text-slate-400">{label}</dt><dd className="font-bold tabular-nums">{value}</dd></div>)}</dl>;
}
export function HistoryContent({view,compact=false}:{view:PlayerHistory;compact?:boolean}){
 const items=compact?view.items.slice(0,3):view.items;
 return <div className="space-y-4">
 <Stats stats={view.stats}/>
 <div className="space-y-3">{items.map(t=><div key={t.organization.slug+'/'+t.slug} className="rounded-xl border border-slate-700/70 p-3">
 <p className="text-xs text-slate-400">{t.organization.name} · {statusName(t.status)}</p>
 <Link className="font-semibold text-blue-300 hover:text-blue-100" href={tournamentUrl(t.organization.slug,t.slug)}>{t.title}</Link>
 <p className="mt-1 text-sm text-slate-300">{t.stats.realPlayed} зіграно · {t.stats.wins}В / {t.stats.draws}Н / {t.stats.losses}П · {t.stats.goalsFor}:{t.stats.goalsAgainst}</p>
 {t.honours.map((h,i)=><p key={i} className="mt-1 text-sm font-semibold text-amber-300">{h.stage}: {h.rank} місце</p>)}
 </div>)}</div>
 {compact&&<Link className="inline-block rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white" href={playerHistoryUrl(view.playerId)}>Усі турніри ({view.total})</Link>}
 </div>;
}
export function StageContent({stage,names,emblems,href}:{stage:PublicStage;names:PlayerName[];emblems:Record<string,string>;href:(p:number)=>string}){
 const byId=new Map(names.map(n=>[n.id,n]));
 function participant(id:string|null,fallback='Очікується'){
  const p=id?byId.get(id):null;
  return p?<Link href={playerUrl(p.playerId)} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-blue-100 hover:text-blue-300"><PlayerEmblem nickname={p.nickname} initials={p.nickname.slice(0,2).toUpperCase()} src={emblems[p.playerId]}/><span className="min-w-0 break-words">{p.nickname}</span></Link>:<span className="text-sm text-slate-400">{fallback}</span>;
 }
 function match(n:StageNode){
  const a=n.entryA,b=n.entryB;
  return <article key={n.key} className="space-y-2 rounded-xl border border-slate-700 bg-[#070e19] p-3">
  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400"><span>{n.kind==='bronze'?'3-тє місце':n.kind==='final'?'Фінал':(n.groupNo?'Група '+n.groupNo+' · ':'')+'Раунд '+n.round}</span><span>{statusName(n.status)}</span></div>
  <div className={n.winner&&n.winner===a?'rounded-lg bg-emerald-950/50 p-1':'p-1'}>{participant(a,n.status==='bye'?'Без суперника':'Очікується')}</div>
  <div className={n.winner&&n.winner===b?'rounded-lg bg-emerald-950/50 p-1':'p-1'}>{participant(b,n.status==='bye'?'Без суперника':'Очікується')}</div>
  {n.games.map(g=><div key={g.number} className="rounded-lg bg-slate-800/60 px-2 py-2 text-xs">
   <div className="flex justify-between gap-2"><span>Матч {g.number} · {statusName(g.result.status)}</span><strong className="text-sm tabular-nums">{g.result.goalsA!==null&&g.result.goalsB!==null?g.result.goalsA+' : '+g.result.goalsB:'—'}</strong></div>
   {g.result.decider&&<p className="text-amber-200">{decider[g.result.decider]} · {g.result.winnerSide==='A'?byId.get(a??'')?.nickname:byId.get(b??'')?.nickname}</p>}
  </div>)}
  {n.decider&&<p className="text-xs text-amber-200">{decider[n.decider.kind]}</p>}
  {n.outcome==='technical'&&<p className="text-xs text-amber-200">Технічний прохід</p>}
  </article>;
 }
 const rounds=[...new Set(stage.nodes.filter(n=>n.kind!=='bronze').map(n=>n.round))];
 return <div className="space-y-5">
 {stage.placements&&<section className={card}><h2 className="mb-3 text-lg font-bold">Підсумки етапу</h2>
 <div className="grid gap-3 sm:grid-cols-3">{([['1 місце',stage.placements.champion],['2 місце',stage.placements.runnerUp],['3 місце',stage.placements.third]] as const).filter(([,id])=>id).map(([label,id])=><div key={label}><p className="mb-2 text-sm font-bold text-amber-300">{label}</p>{participant(id)}</div>)}</div></section>}
 {stage.standings?.map(g=><section key={g.groupNo??0} className={card}>
 <h2 className="mb-3 text-lg font-bold">{g.groupNo?'Група '+g.groupNo:'Турнірна таблиця'}</h2>
 <div className="overflow-x-auto"><table className="w-full min-w-[580px] text-left text-sm tabular-nums">
 <thead className="text-xs text-slate-400"><tr>{['#','Гравець','І','В','Н','П','ГЗ','ГП','РГ','О'].map(x=><th scope="col" key={x} className="p-2">{x}</th>)}</tr></thead>
 <tbody>{g.rows.map(r=><tr key={r.entryId} className="border-t border-slate-700/60"><td className="p-2">{r.rank}{r.tied?'*':''}</td><td className="p-2">{participant(r.entryId)}</td>
 {[r.played,r.wins,r.draws,r.losses,r.goalsFor,r.goalsAgainst,r.goalDifference,r.points].map((v,i)=><td key={i} className={'p-2 '+(i===7?'font-bold text-blue-200':'')}>{v}</td>)}</tr>)}</tbody></table></div>
 {g.unresolved.length>0&&<p className="mt-2 text-xs text-slate-400">* Однакові показники; остаточний порядок ще не визначено.</p>}
 </section>)}
 <section className={card}>
 <h2 className="mb-3 text-lg font-bold">{stage.format==='single_elimination'?'Турнірна сітка':'Календар і результати'}</h2>
 {stage.format==='single_elimination'?<>
  <div className="flex snap-x gap-4 overflow-x-auto pb-4">{rounds.map(round=><section className="w-[260px] shrink-0 snap-start space-y-3 sm:w-[285px]" key={round}><h3 className="font-semibold text-slate-300">{round===rounds.at(-1)?'Фінал':'Раунд '+round}</h3>{stage.nodes.filter(n=>n.round===round&&n.kind!=='bronze').map(match)}</section>)}</div>
  {stage.nodes.filter(n=>n.kind==='bronze').map(match)}
 </>:<><div className="grid gap-3 md:grid-cols-2">{stage.nodes.map(match)}</div><Pages page={stage.page} more={stage.page+1<stage.pages} href={href}/></>}
 </section>
 </div>;
}
