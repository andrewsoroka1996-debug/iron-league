import Link from 'next/link';
import SiteHeader from './public/SiteHeader';
import SiteFooter from './public/SiteFooter';
import PlayerTableEmblem from './PlayerTableEmblem';
import { getPlayerEmblemUrls } from '../lib/player-emblem-urls';
import type { HistoricalEvent, HistoricalGame, HistoricalPair } from '../lib/interseason-history.mjs';
import { historicalStatsEvents } from '../lib/interseason-history.mjs';
import { summarizeInterseason } from '../lib/player-interseason-stats.mjs';

type Names=Record<string,string>;
type TableRow = {
  id: string; rank?: number; played: number; wins: number; draws: number; losses: number;
  goalsFor: number; goalsAgainst: number; difference: number; points?: number;
};
const signed = (n: number) => n > 0 ? `+${n}` : n;
const differenceColor = (n: number) => n > 0 ? 'text-green-400' : n < 0 ? 'text-red-400' : 'text-white/50';

// Match seasonal group tables: compact expandable rows on mobile, full columns on desktop.
// All values are projected from the immutable archive; no new ranking or calculation.
function ArchiveTable({rows,names,emblems,group}: {rows: TableRow[]; names: Names; emblems: Names; group: boolean}) {
  const columns = group ? 'grid-cols-[28px_minmax(0,1fr)_26px_34px_14px]' : 'grid-cols-[minmax(0,1fr)_26px_34px_14px]';
  return <>
    <div className="lg:hidden">
      <div className={`grid ${columns} items-center gap-1.5 border-b border-white/10 bg-white/[0.035] px-2 py-1.5 text-[10px] font-bold uppercase text-white/80`}>
        {group && <span className="text-center">#</span>}<span>Гравець</span><span className="text-center" title="Ігри">І</span><span className="text-center" title={group?'Очки':'Перемоги'}>{group?'О':'В'}</span><span/>
      </div>
      {rows.map(row => <details key={row.id} className="group border-b border-white/5 last:border-b-0">
        <summary className={`grid ${columns} cursor-pointer list-none items-center gap-1.5 px-2 py-2.5 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-blue-400 [&::-webkit-details-marker]:hidden`}>
          {group && <span className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black ${row.rank!==undefined&&row.rank<=4?'bg-blue-500/15 text-blue-300':'bg-white/[0.05] text-white/55'}`}>{row.rank}</span>}
          <span className="flex min-w-0 items-center gap-1.5"><PlayerTableEmblem src={emblems[row.id]}/><span className="min-w-0 flex-1 truncate text-xs font-bold text-white" title={names[row.id]??row.id}>{names[row.id]??row.id}</span></span>
          <span className="text-center text-xs tabular-nums text-white/60">{row.played}</span>
          <span className="text-center text-base font-black tabular-nums text-white">{group?row.points:row.wins}</span>
          <span aria-hidden="true" className="text-center text-xs text-blue-300/70 group-open:rotate-180">⌄</span>
        </summary>
        <div className="border-t border-white/5 bg-[#0a1526] p-2">
          <dl className="grid grid-cols-3 gap-1.5">
            {[['Перемоги',row.wins],['Нічиї',row.draws],['Поразки',row.losses],['Забиті',row.goalsFor],['Пропущені',row.goalsAgainst],['Різниця',signed(row.difference)]].map(([label,value]) => <div key={label} className="min-w-0 rounded-md border border-white/5 bg-white/[0.025] px-2 py-1.5"><dt className="text-[10px] text-white/55">{label}</dt><dd className="mt-0.5 text-sm font-black tabular-nums">{value}</dd></div>)}
          </dl>
          <Link href={`/players/${row.id}`} className="mt-3 inline-block text-xs font-bold text-sky-300 hover:underline">Профіль гравця →</Link>
        </div>
      </details>)}
    </div>
    <div className="hidden min-w-0 overflow-x-auto lg:block">
      <table className="w-full min-w-[590px] tabular-nums">
        <thead className="border-b border-white/10 bg-white/[0.025] text-[11px] font-bold uppercase text-white/55"><tr>
          {group && <th scope="col" className="px-2 py-2 text-center">#</th>}<th scope="col" className="px-2 py-2 text-left">Гравець</th>
          {['І','В','Н','П','ЗМ','ПМ','РМ',...(group?['О']:[])].map(label=><th key={label} scope="col" className="px-2 py-2 text-center">{label}</th>)}
        </tr></thead>
        <tbody>{rows.map(row=><tr key={row.id} className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.035]">
          {group && <td className="px-2 py-3 text-center"><span className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-sm font-black ${row.rank!==undefined&&row.rank<=4?'bg-blue-500/15 text-blue-300':'bg-white/[0.05] text-white/50'}`}>{row.rank}</span></td>}
          <td className="px-2 py-3"><Link href={`/players/${row.id}`} className="flex min-w-0 items-center gap-2 text-sm font-bold hover:text-blue-300"><PlayerTableEmblem src={emblems[row.id]}/><span className="min-w-0 break-words">{names[row.id]??row.id}</span></Link></td>
          {[row.played,row.wins,row.draws,row.losses,row.goalsFor,row.goalsAgainst].map((value,i)=><td key={i} className="px-2 py-3 text-center text-sm text-white/60">{value}</td>)}
          <td className={`px-2 py-3 text-center text-sm font-semibold ${differenceColor(row.difference)}`}>{signed(row.difference)}</td>
          {group && <td className="px-3 py-3 text-center text-lg font-black">{row.points}</td>}
        </tr>)}</tbody>
      </table>
    </div>
  </>;
}
function PlayerLink({id,names}:{id:string;names:Names}){return <Link className="min-w-0 break-words text-sky-200 hover:underline" href={`/players/${id}`}>{names[id]??id}</Link>}
function Game({game,names}:{game:HistoricalGame;names:Names}){return <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg bg-white/[0.035] p-2 text-sm"><PlayerLink id={game.homeId} names={names}/><strong className="whitespace-nowrap tabular-nums">{game.homeGoals} : {game.awayGoals}</strong><div className="text-right"><PlayerLink id={game.awayId} names={names}/></div></div>}
function Pair({pair,names,series}:{pair:HistoricalPair;names:Names;series:boolean}){
  const single=pair.games[0],a=single.homeId===pair.playerA?single.homeGoals:single.awayGoals,b=single.homeId===pair.playerA?single.awayGoals:single.homeGoals;
  return <details className="rounded-xl border border-sky-900/70 bg-[#0a182b] p-3 text-sm"><summary className="cursor-pointer list-none"><div className="mb-2 text-xs text-slate-400">Пара {pair.position} · {series?`${pair.games.length} ігри`:'1 матч'}</div>{[pair.playerA,pair.playerB].map((id,i)=><div key={id} className={`flex justify-between gap-2 py-1 ${pair.winnerId===id?'font-black text-emerald-300':''}`}><span className="break-all">{names[id]??id}</span><span>{series?(i===0?pair.seriesWinsA:pair.seriesWinsB):(i===0?a:b)}</span></div>)}<p className="mt-2 text-xs text-sky-300">{series?'Перемоги в серії · ':''}Деталі ↓</p></summary><div className="mt-3 space-y-2">{pair.games.map(g=><div key={g.id}><p className="mb-1 text-xs text-slate-400">Гра {g.leg}</p><Game game={g} names={names}/></div>)}</div></details>
}
export default async function HistoricalInterseason({event,names}:{event:HistoricalEvent;names:Names}){
  // Reuse the same public emblem reader as seasonal tables; missing emblems stay optional.
  const emblems = await getPlayerEmblemUrls().catch(() => ({} as Names));
  const series=event.format==='groups-and-win-series';
  const ranking=event.participants.map(p=>({id:p.playerId,stats:summarizeInterseason(historicalStatsEvents({schemaVersion:1,newHistoricalProfiles:[],events:[event]},p.playerId)).stats})).sort((a,b)=>b.stats.wins-a.stats.wins||b.stats.goalDifference-a.stats.goalDifference||a.id.localeCompare(b.id));
  return <main className="min-h-screen bg-[#030711] text-slate-50"><SiteHeader/><div className="mx-auto min-w-0 max-w-7xl space-y-4 px-3 py-5 sm:space-y-6 sm:px-6 sm:py-8">
    <Link href="/interseason" className="text-sm font-semibold text-sky-300 hover:underline">← Усі міжсезонні турніри</Link>
    <header className="rounded-xl border border-amber-400/20 bg-gradient-to-br from-[#17243d] to-[#091323] p-3 sm:rounded-2xl sm:p-6">
      <p className="text-[10px] font-black uppercase tracking-widest text-amber-300 sm:text-xs">Iron League · Архів · Завершено</p>
      <h1 className="mt-1 break-words text-2xl font-black leading-tight sm:mt-3 sm:text-3xl">{event.title}</h1>
      <p className="mt-2 text-xs text-slate-300 sm:text-base">{event.participants.length} учасники · {event.groups.length} групи · {event.totals.matches} матчів · {event.totals.goals} голів</p>
      <p className="mt-1 text-xs text-slate-400 sm:mt-2 sm:text-sm">Груповий етап та {series?'серії з 2–3 ігор':'одноматчевий плейоф'}. Точні дати проведення не встановлено.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-3">{[{label:'Чемпіон',id:event.championId,tone:'border-amber-400/30 text-amber-300'},{label:'Фіналіст',id:event.finalistId,tone:'border-slate-400/30 text-slate-200'}].map(x=><div key={x.id} className={`min-w-0 rounded-lg border p-2 sm:p-4 ${x.tone}`}><p className="text-[10px] font-bold uppercase sm:text-xs">{x.label}</p><p className="mt-1 break-words text-sm font-black sm:mt-2 sm:text-xl"><PlayerLink id={x.id} names={names}/></p></div>)}</div>
    </header>
    <nav aria-label="Розділи турніру" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
      {[['groups','Групи'],['calendar','Календар'],['playoff','Плейоф'],['statistics','Статистика']].map(([id,label])=><a key={id} href={`#${id}`} className="rounded-lg border border-white/10 bg-[#07101d] px-2 py-2 text-center text-xs font-bold text-sky-300 hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 sm:text-sm">{label}</a>)}
    </nav>
    <section id="groups" className="min-w-0 scroll-mt-28 space-y-3">
      <h2 className="text-lg font-black sm:text-xl">Груповий етап</h2>
      <div className="grid min-w-0 gap-3 xl:grid-cols-2">{event.groups.map(group=><div key={group.number} className="min-w-0 overflow-hidden rounded-xl border border-white/10 bg-[#07101d] shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-blue-500/15 to-transparent px-3 py-2.5"><h3 className="text-lg font-black"><span className="mr-2 text-xs font-bold uppercase tracking-wider text-blue-400">Група</span>{group.number}</h3><span className="text-[11px] text-white/50">{event.groupGames.filter(g=>g.group===group.number).length} матчів</span></div>
        <ArchiveTable group={true} names={names} emblems={emblems} rows={group.standings.map(s=>({id:s.playerId,rank:s.rank,played:s.matchesPlayed,wins:s.wins,draws:s.draws,losses:s.losses,goalsFor:s.scoreFor,goalsAgainst:s.scoreAgainst,difference:s.scoreDifference,points:s.points}))}/>
      </div>)}</div>
      <p className="text-xs text-white/55 lg:hidden">І — ігри · О — очки. Натисніть на гравця для детальної статистики.</p>
      <p className="hidden text-xs text-white/55 lg:block">І — ігри · В — перемоги · Н — нічиї · П — поразки · ЗМ — забиті · ПМ — пропущені · РМ — різниця · О — очки</p>
    </section>
    <section id="calendar" className="min-w-0 scroll-mt-28 space-y-2 rounded-xl border border-white/10 bg-[#07101d] p-3 sm:p-4"><h2 className="text-xl font-black">Календар груп</h2>{Array.from({length:7},(_,i)=><details key={i} className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer font-semibold">Тур {i+1} · 16 матчів</summary><div className="mt-3 grid gap-3 md:grid-cols-2">{event.groups.map(group=><div key={group.number} className="space-y-1"><h3 className="text-xs text-slate-400">Група {group.number}</h3>{event.groupGames.filter(g=>g.group===group.number&&g.round===i+1).map(g=><Game key={g.id} game={g} names={names}/>)}</div>)}</div></details>)}</section>
    <section id="playoff" className="min-w-0 scroll-mt-28 space-y-3 rounded-xl border border-white/10 bg-[#07101d] p-3 sm:p-4"><h2 className="text-xl font-black">Сітка плейоф</h2><p className="text-sm text-slate-400">{series?'На картках — перемоги в серії, не сумарні голи.':'На картках — рахунок єдиної гри.'} Натисніть на пару для деталей.</p><div className="overflow-x-auto pb-3"><div className="flex min-w-max gap-3">{['1/8 фіналу','Чвертьфінал','Півфінал','Фінал'].map((label,i)=><div key={label} className="flex w-60 shrink-0 flex-col"><h3 className="mb-3 rounded-lg bg-sky-900/20 p-2 text-sm font-bold text-sky-200">{label}</h3><div className="flex flex-1 flex-col justify-around gap-3">{event.playoffPairs.filter(p=>p.round===i+1).sort((a,b)=>a.position-b.position).map(pair=><Pair key={pair.id} pair={pair} names={names} series={series}/>)}</div></div>)}</div></div><p className="text-sm text-slate-400">Матч за третє місце: <PlayerLink id={event.thirdPlace.playerA} names={names}/> — <PlayerLink id={event.thirdPlace.playerB} names={names}/> · результат відсутній, не враховано.</p></section>
    <section id="statistics" className="min-w-0 scroll-mt-28 overflow-hidden rounded-xl border border-white/10 bg-[#07101d]">
      <div className="border-b border-white/10 px-3 py-3 sm:p-4"><h2 className="text-lg font-black sm:text-xl">Статистика учасників</h2><p className="mt-1 text-xs text-slate-400">Сортування за перемогами, потім різницею голів; це не підсумкові місця.</p></div>
      <ArchiveTable group={false} names={names} emblems={emblems} rows={ranking.map(({id,stats:s})=>({id,played:s.matches,wins:s.wins,draws:s.draws,losses:s.losses,goalsFor:s.goalsFor,goalsAgainst:s.goalsAgainst,difference:s.goalDifference}))}/>
      <p className="px-3 py-2 text-xs text-white/55 lg:hidden">І — ігри · В — перемоги. Деталі — натисканням на рядок.</p>
    </section>
    <p className="text-xs text-slate-400">Джерело: Challenge Place · <a className="text-sky-300 hover:underline" href={event.sources.groups}>групи</a> · <a className="text-sky-300 hover:underline" href={event.sources.playoff}>плейоф</a>. Оригінальні рахунки збережено.</p>
  </div><SiteFooter/></main>
}
