"use client";

import PublicNavigationLink from "./public/PublicNavigationLink";
import { useId, useRef, useState } from 'react';
import PlayerTableEmblem from './PlayerTableEmblem';
import type { HistoricalPair } from '../lib/interseason-history.mjs';

type Names = Record<string, string>;
type Props = { pairs: HistoricalPair[]; names: Names; emblems: Names; series: boolean };
const ROUND_LABELS = ['1/8 фіналу', 'Чвертьфінал', 'Півфінал', 'Фінал'];
// The archive validator checks that adjacent winners feed each next pair.
// Geometry is presentation-only: the winner, scores and order come from stored pairs.
const SLOT = 112;
const HEIGHT = 8 * SLOT;
const CARD = 92;
const GUTTER = 28;
const center = (round: number, position: number) => (position - 0.5) * SLOT * 2 ** round;

function scores(pair: HistoricalPair, series: boolean) {
  if (series) return [pair.seriesWinsA, pair.seriesWinsB];
  const g = pair.games[0];
  return g.homeId === pair.playerA ? [g.homeGoals, g.awayGoals] : [g.awayGoals, g.homeGoals];
}
function PairCard({pair,names,emblems,series,onOpen,desktop=false}: Omit<Props,'pairs'> & {
  pair: HistoricalPair; onOpen: (pair: HistoricalPair) => void; desktop?: boolean;
}) {
  const result = scores(pair,series);
  return <button type="button" data-pair={pair.id} onClick={()=>onOpen(pair)}
    aria-label={`Деталі: ${names[pair.playerA]??pair.playerA} — ${names[pair.playerB]??pair.playerB}`}
    className={`block w-full min-w-0 rounded-lg border border-sky-900/70 bg-[#0a182b] px-2.5 py-1.5 text-left transition-colors hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 ${desktop?'h-full':'min-h-[92px]'}`}>
    <span className="flex items-center justify-between gap-1 text-[10px] leading-3 text-slate-400"><span>Пара {pair.position} · {pair.games.length} {pair.games.length===1?'матч':'ігри'}</span><span className="text-sky-300">Деталі ↗</span></span>
    {[pair.playerA,pair.playerB].map((id,i)=><span key={id} className={`flex min-w-0 items-center gap-1.5 py-0.5 ${i===0?'border-b border-white/10':''} ${pair.winnerId===id?'font-black text-emerald-300':'font-medium text-slate-200'}`}>
      <PlayerTableEmblem size="compact" src={emblems[id]}/><span className={`min-w-0 flex-1 text-xs leading-4 ${desktop?'truncate':'break-words'}`} title={names[id]??id}>{names[id]??id}</span><span className="shrink-0 text-sm font-bold tabular-nums">{result[i]}</span>
    </span>)}
  </button>;
}

export default function HistoricalPlayoffBracket({pairs,names,emblems,series}:Props) {
  const [round,setRound]=useState(0);
  const [selected,setSelected]=useState<HistoricalPair|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const rounds=ROUND_LABELS.map((_,i)=>pairs.filter(p=>p.round===i+1).sort((a,b)=>a.position-b.position));
  function open(pair: HistoricalPair) {
    if (!dialog.current || dialog.current.open) return;
    setSelected(pair);
    dialog.current.showModal();
  }
  return <div className="min-w-0 space-y-3">
    <div className="lg:hidden">
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Раунд плейоф">
        {ROUND_LABELS.map((label,i)=><button key={label} type="button" aria-pressed={round===i} onClick={()=>setRound(i)} className={`rounded-lg border px-2 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-sky-400 ${round===i?'border-sky-500/60 bg-sky-900/30 text-sky-200':'border-white/10 bg-white/[0.025] text-slate-400'}`}>{label}</button>)}
      </div>
      <div className="my-2 flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-sky-200">{ROUND_LABELS[round]}</h3><span className="text-xs text-slate-400">Пар: {rounds[round].length}</span></div>
      <div className="grid gap-2">{rounds[round].map(pair=><PairCard key={pair.id} {...{pair,names,emblems,series}} onOpen={open}/>)}</div>
    </div>
    <div className="hidden min-w-0 overflow-x-auto pb-2 lg:block">
      <div className="grid min-w-[860px] grid-cols-4 gap-[28px]">
        {rounds.map((list,i)=><div key={i} className="min-w-0">
          <h3 className="mb-3 rounded-md bg-sky-900/20 px-2 py-2 text-center text-xs font-bold text-sky-200">{ROUND_LABELS[i]}</h3>
          <div className="relative" style={{height:HEIGHT}}>
            {i<3&&<svg aria-hidden="true" className="pointer-events-none absolute top-0 left-full" width={GUTTER} height={HEIGHT} viewBox={`0 0 ${GUTTER} ${HEIGHT}`} fill="none" stroke="#34536c" strokeWidth="1.5">
              {list.map(pair=>{const from=center(i,pair.position),to=center(i+1,Math.ceil(pair.position/2));return <path key={pair.id} data-from={pair.id} data-to={rounds[i+1][Math.floor((pair.position-1)/2)].id} d={`M0 ${from} H${GUTTER/2} V${to} H${GUTTER}`}/>})}
            </svg>}
            {list.map(pair=><div key={pair.id} className="absolute inset-x-0" style={{top:center(i,pair.position)-CARD/2,height:CARD}}><PairCard {...{pair,names,emblems,series}} onOpen={open} desktop/></div>)}
          </div>
        </div>)}
      </div>
    </div>
    <dialog ref={dialog} aria-labelledby={titleId} onClose={()=>setSelected(null)} className="m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-xl border border-sky-800/70 bg-[#0a182b] p-3 text-slate-50 shadow-2xl backdrop:bg-black/75 sm:p-5">
      <div className="flex items-center justify-between gap-2"><h3 id={titleId} className="text-lg font-black">Деталі протистояння</h3><button type="button" onClick={()=>dialog.current?.close()} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-sky-400">Закрити</button></div>
      {selected&&<div className="mt-3 space-y-3">
        <p className="text-xs text-slate-400">{ROUND_LABELS[selected.round-1]} · Пара {selected.position}</p>
        <div className="rounded-lg border border-white/10 p-3">
          <p className="mb-2 text-xs text-slate-400">{series?'Перемоги в серії':'Рахунок матчу'}</p>
          {[selected.playerA,selected.playerB].map((id,i)=><div key={id} className={`flex items-center gap-2 py-1 ${selected.winnerId===id?'font-black text-emerald-300':'text-slate-200'}`}><PlayerTableEmblem size="compact" src={emblems[id]}/><PublicNavigationLink href={`/players/${id}`} className="min-w-0 flex-1 break-words text-sm hover:underline">{names[id]??id}</PublicNavigationLink><strong className="tabular-nums">{scores(selected,series)[i]}</strong></div>)}
        </div>
        {selected.games.map(g=><div key={g.id} data-game={g.id} className="rounded-lg border border-white/10 bg-white/[0.025] p-2.5"><p className="mb-2 text-xs text-slate-400">Гра {g.leg}</p><div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs sm:text-sm"><PublicNavigationLink href={`/players/${g.homeId}`} className="break-words text-sky-200 hover:underline">{names[g.homeId]??g.homeId}</PublicNavigationLink><strong className="whitespace-nowrap tabular-nums">{g.homeGoals} : {g.awayGoals}</strong><PublicNavigationLink href={`/players/${g.awayId}`} className="break-words text-right text-sky-200 hover:underline">{names[g.awayId]??g.awayId}</PublicNavigationLink></div></div>)}
      </div>}
    </dialog>
  </div>;
}
