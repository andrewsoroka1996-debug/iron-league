'use client';
import { useState } from 'react';
import type { CabinetGame } from '../../lib/player-cabinet-season.mjs';
import { calendarProgress, competitionProgress, opponentMatchGroups } from '../../lib/player-cabinet-progress.mjs';
import PlayerCabinetProgress from './PlayerCabinetProgress';
import PlayerResultV2 from './PlayerResultV2';

const labels: Record<CabinetGame['status'],string> = {
  scheduled:'Заплановано', finished:'Підтверджено', closed_unplayed:'Закрито без гри', other:'Інший статус',
};
const stageLabels = new Map([['round-of-16','1/8 фіналу'],['quarterfinal','Чвертьфінал'],['semifinal','Півфінал'],['final','Фінал'],['third-place','Матч за третє місце']]);
export default function PlayerCabinetMatches({games,partial,resultsOnly=false,resultPlayerId,nickname,interseasonSubmissionEnabled=false,resultEmblems}: {games:CabinetGame[];partial:boolean;resultsOnly?:boolean;resultPlayerId?:string;nickname?:string;interseasonSubmissionEnabled?:boolean;resultEmblems?:Readonly<Record<string,string>>}) {
  const [status,setStatus] = useState('scheduled');
  const [competition,setCompetition] = useState('all');
  const [opponent,setOpponent] = useState('');
  const [limit,setLimit] = useState(30);
  const competitions = [...new Map(games.map(g=>[g.competitionKey,`${g.season===null?'':`Сезон ${g.season} · `}${g.competitionLabel}`])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  const groups = opponentMatchGroups(games,{status:resultsOnly?'finished':status,competition,opponent});
  const progress = calendarProgress(games);
  const byCompetition = competitionProgress(games);
  return <section id={resultsOnly?"cabinet-results":"cabinet-matches"} className="min-w-0 space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-3 sm:p-5">
    <h3 className="text-xl font-bold">{resultsOnly?'Підтверджені результати':'Календар матчів'}</h3>
    {partial&&<p role="status" className="text-sm text-amber-200">Частина джерел недоступна або ще не підключена. Показано лише завантажені матчі.</p>}
    {!resultsOnly&&<><PlayerCabinetProgress progress={progress} />
    <p className="text-xs text-white/70">Лише сформовані особисті матчі. Відсоток не означає завершення турніру. Командні матчі Co-op показано окремо.</p>
    {byCompetition.length>0&&<details className="rounded-lg border border-white/10 p-3" open>
      <summary className="cursor-pointer font-semibold">Прогрес за змаганнями</summary>
      <div className="mt-3 space-y-3">{byCompetition.map(c=><div key={c.key} className="rounded-lg bg-[#14243a] p-3">
        <h3 className="mb-2 text-sm font-semibold">{c.season!==null?`Сезон ${c.season} · `:''}{c.label}</h3>
        <PlayerCabinetProgress progress={c.progress} />
      </div>)}</div>
    </details>}</>}
    <div className={`grid gap-3 ${resultsOnly?'sm:grid-cols-2':'sm:grid-cols-3'}`}>
      {!resultsOnly&&<label className="text-sm">Статус<select value={status} onChange={e=>{setStatus(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white">
        <option value="scheduled">Заплановані</option><option value="finished">Підтверджені</option><option value="closed_unplayed">Закриті без гри</option><option value="other">Інший статус</option><option value="all">Усі матчі</option>
      </select></label>}
      <label className="text-sm">Змагання<select value={competition} onChange={e=>{setCompetition(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white">
        <option value="all">Усі змагання</option>{competitions.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="text-sm">Суперник<input value={opponent} onChange={e=>{setOpponent(e.target.value);setLimit(30);}} placeholder="Нікнейм або ID" className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white" /></label>
    </div>
    {groups.length===0 && <p role="status" className="text-sm text-white/70">У завантажених джерелах немає матчів за вибраними фільтрами.</p>}
    <div className="space-y-3">
      {groups.slice(0,limit).map(bucket=><article key={bucket.key} className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-2 sm:p-4">
        <p className="text-xs text-blue-200">{bucket.season!==null?`Сезон ${bucket.season} · `:''}{bucket.competitionLabel}</p>
        <h3 className="mt-2 font-bold">{bucket.opponentName}</h3>
        <div className="mt-3 space-y-3">{bucket.groups.map(group=>{
          const first=group.games[0];
          return <div key={group.key} className="min-w-0 space-y-2 rounded-lg border border-white/10 p-2">
            <p className="text-xs text-white/70">{[first.tieLabel,first.stage===null?null:stageLabels.get(first.stage)??first.stage,first.groupName?`Група ${first.groupName}`:null,first.source==='season'&&first.round!==null?`${first.competitionKey.split(':')[2]==='division'||first.stage==='group'?'Тур':'Пара №'} ${first.round}`:null,first.isTiebreak?'Вирішальна гра':null].filter(Boolean).join(' · ')}</p>
            {group.aggregate && <p className="text-sm text-blue-200">Сумарний рахунок: {group.aggregate.goalsFor} : {group.aggregate.goalsAgainst}</p>}
            {group.games.map(game=>{
              const played=game.status==='finished'&&game.goalsFor!==null&&game.goalsAgainst!==null;
              const outcome=played?(game.goalsFor!>game.goalsAgainst!?'win':game.goalsFor!<game.goalsAgainst!?'loss':'draw'):null;
              const outcomeColor=outcome==='win'?'text-emerald-300':outcome==='loss'?'text-red-300':'text-amber-200';
              return <div key={game.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#14243a] p-3 text-sm">
              <span>{game.twoLeg&&game.leg!==null?`Матч ${game.leg} · `:''}{game.source==='season'?(game.home?'Вдома':'На виїзді'):(game.home?'Сторона A':'Сторона B')}</span>
              <span className={game.status==='finished'?'text-emerald-300':game.status==='scheduled'?'text-blue-200':'text-white/70'}>{labels[game.status]}</span>
              {played&&<strong className={outcomeColor}>{game.goalsFor} : {game.goalsAgainst} <span className="ml-1 text-xs">{outcome==='win'?'Перемога':outcome==='loss'?'Поразка':'Нічия'}</span></strong>}
            </div>})}
            {!resultsOnly&&resultPlayerId&&nickname&&<PlayerResultV2 games={group.games.filter(g=>g.source==='season'||interseasonSubmissionEnabled)} playerId={resultPlayerId} nickname={nickname} emblems={resultEmblems}/>}
          </div>;
        })}</div>
      </article>)}
    </div>
    {groups.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+30)} className="rounded-md border border-blue-400/40 px-4 py-2 text-sm text-blue-200">Показати ще ({groups.length-limit})</button>}
    {resultsOnly?<p className="text-xs text-white/60">Лише офіційно підтверджені особисті матчі.</p>:<p className="text-xs text-white/60">Матчі згруповано за змаганням і суперником. Фільтр зберігає повне двоматчеве протистояння, якщо хоча б одна його гра відповідає умовам. Прогрес не залежить від фільтрів.</p>}
  </section>;
}
