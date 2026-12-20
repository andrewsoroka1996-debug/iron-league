'use client';
import { useState } from 'react';
import type { CabinetGame } from '../../lib/player-cabinet-season.mjs';
import { calendarProgress, competitionProgress, opponentMatchGroups } from '../../lib/player-cabinet-progress.mjs';
import PlayerCabinetProgress from './PlayerCabinetProgress';
import PlayerResultV2 from './PlayerResultV2';
import PlayerEmblem from '../PlayerEmblem';

const labels: Record<CabinetGame['status'],string> = {
  scheduled:'Заплановано', finished:'Підтверджено', closed_unplayed:'Закрито без гри', other:'Інший статус',
};
const stageLabels = new Map([['round-of-16','1/8 фіналу'],['quarterfinal','Чвертьфінал'],['semifinal','Півфінал'],['final','Фінал'],['third-place','Матч за третє місце']]);
export default function PlayerCabinetMatches({games,partial,resultsOnly=false,resultPlayerId,ownerPlayerId,nickname,interseasonSubmissionEnabled=false,resultEmblems}: {games:CabinetGame[];partial:boolean;resultsOnly?:boolean;resultPlayerId?:string;ownerPlayerId?:string;nickname?:string;interseasonSubmissionEnabled?:boolean;resultEmblems?:Readonly<Record<string,string>>}) {
  const [status,setStatus] = useState('scheduled');
  const [competition,setCompetition] = useState('all');
  const [opponent,setOpponent] = useState('');
  const [limit,setLimit] = useState(30);
  const [filtersOpen,setFiltersOpen] = useState(false);
  const filterId=resultsOnly?'cabinet-results-filters':'cabinet-matches-filters';
  const statusLabel=resultsOnly?'Зіграні':status==='all'?'Усі матчі':status==='scheduled'?'До гри / перевірити статус':status==='finished'?'Зіграні':status==='closed_unplayed'?'Закриті без гри':'Інший статус';
  const customFilters=Number(!resultsOnly&&status!=='scheduled')+Number(competition!=='all')+Number(opponent.trim()!=='');
  const competitions = [...new Map(games.map(g=>[g.competitionKey,`${g.season===null?'':`Сезон ${g.season} · `}${g.competitionLabel}`])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  const groups = opponentMatchGroups(games,{status:resultsOnly?'finished':status,competition,opponent});
  // Each card is an actual game or a trusted two-leg group, never a synthetic series.
  const cards = groups.flatMap(bucket=>bucket.groups.map(group=>({bucket,group}))).sort((a,b)=>
    Number(b.group.games.some(g=>g.status==='scheduled'))-Number(a.group.games.some(g=>g.status==='scheduled')));
  const ownId=ownerPlayerId??resultPlayerId;
  const emblem=(id:string|undefined)=>id&&resultEmblems&&Object.hasOwn(resultEmblems,id)?resultEmblems[id]:undefined;
  const progress = calendarProgress(games);
  const byCompetition = competitionProgress(games);
  return <section id={resultsOnly?"cabinet-results":"cabinet-matches"} className="min-w-0 space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-3 sm:p-4 lg:space-y-2 lg:p-3">
    <h3 className={resultsOnly?"text-xl font-bold":"sr-only"}>{resultsOnly?'Підтверджені результати':'Мої матчі'}</h3>
    {partial&&<p role="status" className="text-sm text-amber-200">Частина джерел недоступна або ще не підключена. Показано лише завантажені матчі.</p>}
    {!resultsOnly&&<><PlayerCabinetProgress progress={progress} compact />
    <details className="rounded-lg border border-white/10 px-2 py-1.5 text-xs">
      <summary className="cursor-pointer font-semibold text-blue-200">Прогрес за змаганнями</summary>
      <div className="mt-2 space-y-2">
        <PlayerCabinetProgress progress={progress} />
        <p className="text-xs text-white/70">Лише сформовані особисті матчі. Відсоток не означає завершення турніру. Командні матчі Co-op показано окремо.</p>
        {byCompetition.map(c=><div key={c.key} className="rounded-lg bg-[#14243a] p-3">
          <h3 className="mb-2 text-sm font-semibold">{c.season!==null?`Сезон ${c.season} · `:''}{c.label}</h3>
          <PlayerCabinetProgress progress={c.progress} />
        </div>)}
      </div>
    </details></>}
    <button type="button" aria-expanded={filtersOpen} aria-controls={filterId} onClick={()=>setFiltersOpen(v=>!v)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-blue-400/25 px-3 text-left text-sm font-semibold text-blue-200 sm:hidden">
      <span>Фільтри та пошук{customFilters>0?` (${customFilters})`:''}<span className="block text-xs font-normal text-slate-300">{statusLabel}</span></span><span aria-hidden="true">{filtersOpen?'−':'+'}</span>
    </button>
    <div id={filterId} className={`${filtersOpen?'grid':'hidden sm:grid'} gap-2 ${resultsOnly?'sm:grid-cols-2':'sm:grid-cols-3'}`}>
      {!resultsOnly&&<label className="text-sm">Статус<select value={status} onChange={e=>{setStatus(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white lg:py-1.5">
        <option value="scheduled">До гри / перевірити статус</option><option value="finished">Зіграні</option><option value="closed_unplayed">Закриті без гри</option><option value="other">Інший статус</option><option value="all">Усі матчі</option>
      </select></label>}
      <label className="text-sm">Змагання<select value={competition} onChange={e=>{setCompetition(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white lg:py-1.5">
        <option value="all">Усі змагання</option>{competitions.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="text-sm">Суперник<input value={opponent} onChange={e=>{setOpponent(e.target.value);setLimit(30);}} placeholder="Нікнейм або ID" className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white lg:py-1.5" /></label>
    </div>
    {cards.length===0 && <p role="status" className="text-sm text-white/70">У завантажених джерелах немає матчів за вибраними фільтрами.</p>}
    {cards.length>0&&<p className="text-xs text-slate-300">Показано {Math.min(limit,cards.length)} з {cards.length} карток. {resultsOnly?'':'Статус заявки перевіряється при відкритті подання.'}</p>}
    <div className={`grid min-w-0 grid-cols-1 items-start gap-3 ${cards.length>1?'xl:grid-cols-2':''}`}>
      {cards.slice(0,limit).map(({bucket,group})=>{
        const first=group.games[0];
        const hasScheduled=group.games.some(g=>g.status==='scheduled');
        const single=group.games.length===1&&first.status==='finished'&&first.goalsFor!==null&&first.goalsAgainst!==null;
        const displayScore=group.aggregate??(single?{goalsFor:first.goalsFor!,goalsAgainst:first.goalsAgainst!}:null);
        const outcome=displayScore?(displayScore.goalsFor>displayScore.goalsAgainst?'win':displayScore.goalsFor<displayScore.goalsAgainst?'loss':'draw'):null;
        const outcomeColor=outcome==='win'?'text-emerald-300':outcome==='loss'?'text-red-300':'text-amber-200';
        const context=[first.tieLabel,first.stage===null?null:stageLabels.get(first.stage)??first.stage,first.groupName?`Група ${first.groupName}`:null,first.source==='season'&&first.round!==null?`${first.competitionKey.split(':')[2]==='division'||first.stage==='group'?'Тур':'Пара №'} ${first.round}`:null,first.isTiebreak?'Вирішальна гра':null].filter(Boolean).join(' · ');
        return <article key={group.key} className="min-w-0 space-y-3 rounded-xl border border-blue-400/20 bg-[#101e30] p-3 sm:p-4 lg:space-y-2 lg:p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="min-w-0 break-words text-xs font-semibold text-blue-200">{bucket.season!==null?`Сезон ${bucket.season} · `:''}{bucket.competitionLabel}</p>
            {hasScheduled&&<span className="rounded-md border border-blue-400/25 px-2 py-1 text-xs text-blue-200">Є заплановані матчі</span>}
          </div>
          {context&&<p className="text-xs text-slate-300">{context}</p>}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-[#0a1525] p-2 text-center lg:py-1.5">
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <PlayerEmblem nickname={nickname??'Ви'} initials={Array.from(nickname??'Ви').slice(0,2).join('').toUpperCase()} src={emblem(ownId)}/>
              <span className="w-full break-words text-xs font-bold [overflow-wrap:anywhere] sm:text-sm">{nickname??'Ви'}</span>
            </div>
            <div className="min-w-0 text-center">
              {displayScore?<><p className={`whitespace-nowrap text-lg font-black tabular-nums sm:text-2xl ${outcomeColor}`}>{displayScore.goalsFor} : {displayScore.goalsAgainst}</p><p className="text-[10px] text-slate-300">{group.aggregate?'Сумарний рахунок':'Рахунок'}</p></>:<span className="text-lg font-black text-slate-400">VS</span>}
            </div>
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <PlayerEmblem nickname={bucket.opponentName} initials={Array.from(bucket.opponentName).slice(0,2).join('').toUpperCase()} src={emblem(bucket.opponentId)}/>
              <span className="w-full break-words text-xs font-bold [overflow-wrap:anywhere] sm:text-sm">{bucket.opponentName}</span>
            </div>
          </div>
          <div className="space-y-1.5">{group.games.map(game=>{
            const played=game.status==='finished'&&game.goalsFor!==null&&game.goalsAgainst!==null;
            const outcome=played?(game.goalsFor!>game.goalsAgainst!?'win':game.goalsFor!<game.goalsAgainst!?'loss':'draw'):null;
            const outcomeColor=outcome==='win'?'text-emerald-300':outcome==='loss'?'text-red-300':'text-amber-200';
            return <div key={game.key} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg bg-[#14243a] px-2 py-2 text-xs sm:text-sm lg:py-1.5">
              <span className="text-slate-200">{game.twoLeg&&game.leg!==null?`Матч ${game.leg}`:game.source==='season'?(game.home?'Вдома':'На виїзді'):(game.home?'Сторона A':'Сторона B')}</span>
              {played?<strong className={outcomeColor}>{game.goalsFor} : {game.goalsAgainst} <span className="text-xs">{outcome==='win'?'Перемога':outcome==='loss'?'Поразка':'Нічия'}</span></strong>:<span className={game.status==='scheduled'?'text-blue-200':'text-white/70'}>{labels[game.status]}</span>}
            </div>;
          })}</div>
          {group.games.every(g=>g.status==='finished')&&<p className="text-center text-xs font-semibold text-emerald-300">Підтверджено</p>}
          {hasScheduled&&!resultsOnly&&resultPlayerId&&nickname&&<PlayerResultV2 games={group.games.filter(g=>g.source==='season'||interseasonSubmissionEnabled)} playerId={resultPlayerId} nickname={nickname} emblems={resultEmblems}/>}
          <details className="rounded-md border-t border-white/10 pt-2 text-xs text-slate-300 lg:pt-1">
            <summary className="cursor-pointer py-1 text-center font-semibold text-blue-200">Деталі матчів</summary>
            <div className="space-y-1 pt-2">{group.games.map(game=><p key={game.key}>{[game.twoLeg&&game.leg!==null?`Матч ${game.leg}`:null,game.source==='season'?(game.home?'Вдома':'На виїзді'):(game.home?'Сторона A':'Сторона B'),game.source==='season'&&game.round!==null?`${game.competitionKey.split(':')[2]==='division'||game.stage==='group'?'Тур':'Пара №'} ${game.round}`:null,game.isTiebreak?'Вирішальна гра':null,labels[game.status]].filter(Boolean).join(' · ')}</p>)}</div>
          </details>
        </article>;
      })}
    </div>
    {cards.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+30)} className="min-h-11 rounded-md border border-blue-400/40 px-4 py-2 text-sm text-blue-200">Показати ще ({cards.length-limit})</button>}
    {resultsOnly?<p className="text-xs text-white/60">Лише офіційно підтверджені особисті матчі.</p>:<details className="text-xs text-white/70"><summary className="cursor-pointer py-1 text-blue-200">Як читати картки матчів</summary><p className="mt-1">Картка показує окремий матч або справжнє протистояння. Рахунок відображено з вашої позиції. Фільтр зберігає повне двоматчеве протистояння, якщо хоча б одна його гра відповідає умовам. Прогрес не залежить від фільтрів.</p></details>}
  </section>;
}
