'use client';
import { useState } from 'react';
import { groupCabinetGames, type CabinetGame } from '../../lib/player-cabinet-season.mjs';

const labels: Record<CabinetGame['status'],string> = {
  scheduled:'Заплановано', finished:'Підтверджено', closed_unplayed:'Закрито без гри', other:'Інший статус',
};
export default function PlayerCabinetMatches({games}: {games:CabinetGame[]}) {
  const [status,setStatus] = useState('scheduled');
  const [competition,setCompetition] = useState('all');
  const [opponent,setOpponent] = useState('');
  const [limit,setLimit] = useState(30);
  const competitions = [...new Map(games.map(g=>[g.competitionKey,`${g.season===null?'':`Сезон ${g.season} · `}${g.competitionLabel}`])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  const query = opponent.trim().toLocaleLowerCase('uk');
  const groups = groupCabinetGames(games).filter(group=>group.games.some(g=>
    (status==='all'||g.status===status) && (competition==='all'||g.competitionKey===competition) &&
    (!query||g.opponentName.toLocaleLowerCase('uk').includes(query)||g.opponentId.toLowerCase().includes(query))));
  const counts = {scheduled:games.filter(g=>g.status==='scheduled').length,finished:games.filter(g=>g.status==='finished').length,closed:games.filter(g=>g.status==='closed_unplayed').length};
  return <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
    <h2 className="text-xl font-bold">Мої матчі</h2>
    <p className="text-xs text-white/70">За підключеними джерелами: заплановано {counts.scheduled} · підтверджено {counts.finished} · закрито без гри {counts.closed}. Тижні ще не призначено. Матчі Co-op показано окремо в командних змаганнях.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm">Статус<select value={status} onChange={e=>{setStatus(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white">
        <option value="scheduled">Заплановані</option><option value="finished">Підтверджені</option><option value="closed_unplayed">Закриті без гри</option><option value="other">Інший статус</option><option value="all">Усі матчі</option>
      </select></label>
      <label className="text-sm">Змагання<select value={competition} onChange={e=>{setCompetition(e.target.value);setLimit(30);}} className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white">
        <option value="all">Усі змагання</option>{competitions.map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="text-sm">Суперник<input value={opponent} onChange={e=>{setOpponent(e.target.value);setLimit(30);}} placeholder="Нікнейм або ID" className="mt-1 block w-full rounded-md bg-[#14243a] p-2 text-white" /></label>
    </div>
    {groups.length===0 && <p role="status" className="text-sm text-white/70">У завантажених джерелах немає матчів за вибраними фільтрами.</p>}
    <div className="space-y-3">
      {groups.slice(0,limit).map(group=>{
        const first=group.games[0];
        return <article key={group.key} className="rounded-xl border border-white/10 bg-white/5 p-4">
          <p className="text-xs text-blue-200">{first.season!==null?`Сезон ${first.season} · `:''}{first.competitionLabel}</p>
          <p className="mt-1 text-xs text-white/70">{[first.tieLabel,first.stage,first.groupName?`Група ${first.groupName}`:null,first.source==='season'&&first.round!==null?`Тур / номер пари ${first.round}`:null,first.isTiebreak?'Вирішальна гра':null].filter(Boolean).join(' · ')}</p>
          <h3 className="mt-2 font-bold">{first.opponentName}</h3>
          {group.aggregate && <p className="mt-1 text-sm text-blue-200">Сумарний рахунок: {group.aggregate.goalsFor} : {group.aggregate.goalsAgainst}</p>}
          <div className="mt-3 space-y-2">{group.games.map(game=><div key={game.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#14243a] p-3 text-sm">
            <span>{game.twoLeg&&game.leg!==null?`Матч ${game.leg} · `:''}{game.source==='season'?(game.home?'Вдома':'На виїзді'):(game.home?'Сторона A':'Сторона B')}</span>
            <span className={game.status==='finished'?'text-emerald-300':game.status==='scheduled'?'text-blue-200':'text-white/70'}>{labels[game.status]}</span>
            {game.status==='finished'&&<strong>{game.goalsFor} : {game.goalsAgainst}</strong>}
          </div>)}</div>
        </article>;
      })}
    </div>
    {groups.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+30)} className="rounded-md border border-blue-400/40 px-4 py-2 text-sm text-blue-200">Показати ще ({groups.length-limit})</button>}
    <p className="text-xs text-white/60">Фільтр показує повне протистояння, якщо хоча б одна його гра відповідає умовам. Подання результатів буде підключено окремо.</p>
  </section>;
}
