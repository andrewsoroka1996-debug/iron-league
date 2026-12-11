'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import PlayerTableEmblem from './PlayerTableEmblem';
import PublicMatchEvidence, { type MatchEvidenceEntry } from './PublicMatchEvidence';
import type { PublishedNode } from '../lib/interseason-public-bracket.mjs';
import type { PublicGame } from '../lib/interseason-public-data';

type Bracket = PublishedNode['bracket'];
type Names = Record<string,string>;
type Props = { nodes: PublishedNode[]; names: Names; emblems: Names; games: PublicGame[]; evidenceByTie: Record<string,MatchEvidenceEntry[]>; preview?: boolean };
const BRACKETS: Bracket[] = ['U','L','G'];
const HEADINGS: Record<Bracket,string> = {U:'Верхня сітка',L:'Нижня сітка',G:'Гранд-фінал'};
const ROUND_COUNTS = {U:6,L:10,G:2};
const SLOT = 124, CARD = 108, GUTTER = 28, COL = 210;
const statusLabels: Record<string,string> = {complete:'Завершено',ready:'Матч доступний',bye:'Автопрохід',empty:'Без матчу','in-progress':'В процесі','tie-break-required':'Рахунок потребує виправлення',conditional:'За потреби','not-needed':'Не проводиться',waiting:'Очікує суперників'};
function roundLabel(b:Bracket,r:number){
  if(b==='G')return r===1?'Гранд-фінал':'Bracket Reset';
  return `${b}${r} · ${r===ROUND_COUNTS[b]?'Фінал':`Раунд ${r}`}`;
}
function sourceLabel(source:PublishedNode['sourceA']){
  if(source.kind==='seed')return 'Жеребкування';
  if(source.kind==='empty')return 'BYE';
  return `${source.kind==='loser'?'Програв':'Переможець'} ${source.tieId??'—'}`;
}
function playerLabel(n:PublishedNode,side:'A'|'B',names:Names){
  const id=side==='A'?n.playerA:n.playerB,source=side==='A'?n.sourceA:n.sourceB;
  if(id)return names[id]??id;
  if(n.status==='conditional'||n.status==='not-needed')return '—';
  if(n.status==='bye'||n.status==='empty')return 'BYE';
  if(source.kind==='seed')return names[source.playerId??'']??source.playerId??'—';
  return sourceLabel(source);
}
function getRounds(nodes:PublishedNode[],bracket:Bracket){
  return Array.from({length:ROUND_COUNTS[bracket]},(_,i)=>nodes.filter(n=>n.bracket===bracket&&n.round===i+1).sort((a,b)=>a.index-b.index));
}
const center=(n:PublishedNode,rounds:PublishedNode[][])=>(n.index-.5)*SLOT*rounds[0].length/rounds[n.round-1].length;
const control=(active:boolean)=>`rounded-lg border px-2.5 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-sky-400 ${active?'border-sky-500/60 bg-sky-900/30 text-sky-200':'border-white/10 bg-white/[0.025] text-slate-400'}`;
function TieCard({node,names,emblems,highlight,open,desktop=false}:{node:PublishedNode;names:Names;emblems:Names;highlight:boolean;open:(id:string)=>void;desktop?:boolean}){
  const noGame=['bye','empty','conditional','not-needed'].includes(node.status);
  return <button type="button" data-tie={node.id} aria-label={`Деталі ${node.id}: ${playerLabel(node,'A',names)} — ${playerLabel(node,'B',names)}`} onClick={()=>open(node.id)}
    className={`block w-full min-w-0 rounded-lg border px-2.5 py-1.5 text-left hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 ${desktop?'h-full':'min-h-[108px]'} ${highlight?'border-amber-400 ring-1 ring-amber-400/60 bg-[#17243d]':noGame?'border-dashed border-slate-600/50 bg-white/[0.02]':'border-sky-900/70 bg-[#0a182b]'}`}>
    <span className="flex items-center justify-between gap-1 text-[10px] leading-3 text-slate-400"><span className="font-bold text-sky-300">{node.id} · {noGame?'—':node.legs===1?'1 матч':'2 матчі'}</span><span className="text-sky-300">Деталі ↗</span></span>
    {(['A','B'] as const).map((side,i)=>{const id=side==='A'?node.playerA:node.playerB;const score=side==='A'?node.aggregateA:node.aggregateB;const source=side==='A'?node.sourceA:node.sourceB;
      return <span key={side} className={`flex min-w-0 items-center gap-1.5 py-0.5 ${i===0?'border-b border-white/10':''} ${id&&node.winnerId===id?'font-black text-emerald-300':id?'font-medium text-slate-200':'text-slate-400'}`}>
        {id&&<PlayerTableEmblem size="compact" src={emblems[id]}/>}
        <span className={`min-w-0 flex-1 text-xs leading-4 ${desktop?'truncate':'break-words'}`} title={`${playerLabel(node,side,names)} · ${sourceLabel(source)}`}>{playerLabel(node,side,names)}</span><span className="shrink-0 text-sm font-bold tabular-nums">{score??'—'}</span>
      </span>;
    })}
    <span className={`block truncate pt-1 text-[10px] leading-3 ${node.status==='complete'?'text-emerald-300':node.status==='in-progress'?'text-amber-300':'text-slate-400'}`}>{statusLabels[node.status]??node.status}</span>
  </button>;
}
function DesktopBracket({bracket,nodes,names,emblems,matches,open}:{bracket:Bracket;nodes:PublishedNode[];names:Names;emblems:Names;matches:Set<string>;open:(id:string)=>void}){
  const rounds=getRounds(nodes,bracket),height=rounds[0].length*SLOT;
  return <section className="min-w-0 space-y-2" data-desktop-bracket={bracket}>
    <h3 className="text-lg font-black">{HEADINGS[bracket]}</h3>
    {bracket==='L'&&<p className="text-xs text-slate-400">Програвші з верхньої сітки входять у пари за номерами U. Джерело кожного місця — у деталях.</p>}
    <div className="max-h-[min(72dvh,760px)] min-w-0 overflow-auto rounded-xl border border-white/10 bg-[#07101d] p-2" tabIndex={0} aria-label={`${HEADINGS[bracket]} — прокручування сітки`}>
      <div className="grid" style={{gridTemplateColumns:`repeat(${rounds.length},minmax(${COL}px,1fr))`,gap:GUTTER,minWidth:rounds.length*COL+(rounds.length-1)*GUTTER}}>
        {rounds.map((list,i)=><div key={i} className="min-w-0">
          <h4 className="sticky top-0 z-10 mb-2 rounded-md bg-[#102638] px-2 py-2 text-center text-xs font-bold text-sky-200">{roundLabel(bracket,i+1)}</h4>
          <div className="relative" style={{height}}>
            {i+1<rounds.length&&<svg aria-hidden="true" className="pointer-events-none absolute top-0 left-full" width={GUTTER} height={height} viewBox={`0 0 ${GUTTER} ${height}`} fill="none" stroke="#45627c" strokeWidth="1.5">
              {rounds[i+1].flatMap(to=>list.filter(from=>[to.sourceA,to.sourceB].some(s=>s.tieId===from.id)).map(from=><path key={`${from.id}-${to.id}`} data-from={from.id} data-to={to.id} d={`M0 ${center(from,rounds)} H${GUTTER/2} V${center(to,rounds)} H${GUTTER}`} strokeDasharray={to.status==='conditional'||to.status==='not-needed'?'4 3':undefined}/>))}
            </svg>}
            {list.map(node=><div key={node.id} className="absolute inset-x-0" style={{top:center(node,rounds)-CARD/2,height:CARD}}><TieCard {...{node,names,emblems,open}} highlight={matches.has(node.id)} desktop/></div>)}
          </div>
        </div>)}
      </div>
    </div>
  </section>;
}
export default function InterseasonDoubleEliminationBracket({nodes,names,emblems,games,evidenceByTie,preview=false}:Props){
  const [desktop,setDesktop]=useState<'all'|Bracket>('all');
  const [mobile,setMobile]=useState<Bracket>('U');
  const [round,setRound]=useState(1),[query,setQuery]=useState(''),[selectedId,setSelectedId]=useState<string|null>(null),[jump,setJump]=useState<string|null>(null);
  const dialog=useRef<HTMLDialogElement>(null),root=useRef<HTMLDivElement>(null),titleId=useId(),searchId=useId();
  const selected=nodes.find(n=>n.id===selectedId),mobileRounds=getRounds(nodes,mobile);
  const term=query.trim().normalize('NFC').toLocaleLowerCase();
  const hits=term?nodes.filter(n=>[n.playerA,n.playerB].some(id=>id&&(id.toLocaleLowerCase().includes(term)||(names[id]??id).normalize('NFC').toLocaleLowerCase().includes(term)))):[];
  const matches=new Set(hits.map(n=>n.id));
  const selectedGames=selected?games.filter(g=>g.tie_key===selected.id).sort((a,b)=>a.leg_number-b.leg_number):[];
  function open(id:string){if(!dialog.current||dialog.current.open)return;setSelectedId(id);dialog.current.showModal();}
  function locate(n:PublishedNode){setDesktop(n.bracket);setMobile(n.bracket);setRound(n.round);setJump(n.id);}
  useEffect(()=>{if(!jump)return;const target=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('button[data-tie]')??[]).find(el=>el.dataset.tie===jump&&el.getClientRects().length>0);if(target){target.scrollIntoView({block:'nearest',inline:'center'});target.focus({preventScroll:true});}setJump(null);},[jump]);
  return <div ref={root} className="min-w-0 space-y-4 rounded-xl border border-white/10 bg-[#07101d] p-3 sm:p-5">
    <h2 className="text-xl font-black">Турнірна сітка</h2>
    <p className="text-xs text-slate-400">На картках — сума підтверджених голів. Відкрийте пару для рахунків окремих матчів. Автопрохід не є зіграним матчем.</p>
    <div className="space-y-2">
      <label htmlFor={searchId} className="block text-xs font-bold text-slate-300">Знайти гравця в сітці</label>
      <div className="flex gap-2"><input id={searchId} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Нікнейм або ID" className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0a182b] px-3 py-2 text-sm text-white"/>{query&&<button type="button" onClick={()=>setQuery('')} className={control(false)}>Очистити</button>}</div>
      {term&&<div className="space-y-1" aria-live="polite"><p className="text-xs text-slate-400">Знайдено пар: {hits.length}</p><div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">{hits.map(n=><button key={n.id} type="button" data-search-tie={n.id} onClick={()=>locate(n)} className={control(false)}>{n.id} · {playerLabel(n,'A',names)} — {playerLabel(n,'B',names)}</button>)}</div></div>}
    </div>
    <div className="hidden space-y-4 lg:block">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Вигляд сітки на ПК">{(['all',...BRACKETS] as const).map(b=><button key={b} type="button" aria-pressed={desktop===b} onClick={()=>setDesktop(b)} className={control(desktop===b)}>{b==='all'?'Обидві сітки':HEADINGS[b]}</button>)}</div>
      {BRACKETS.filter(b=>desktop==='all'||desktop===b).map(b=><DesktopBracket key={b} bracket={b} {...{nodes,names,emblems,matches,open}}/>)}
    </div>
    <div className="min-w-0 space-y-3 lg:hidden" data-mobile-bracket={mobile}>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Вибір сітки">{BRACKETS.map(b=><button key={b} type="button" data-mobile-tab={b} aria-pressed={mobile===b} onClick={()=>{setMobile(b);setRound(1)}} className={`${control(mobile===b)} ${b==='G'?'col-span-2':''}`}>{HEADINGS[b]}</button>)}</div>
      <div className="flex items-center gap-2"><button type="button" aria-label="Попередній раунд" disabled={round===1} onClick={()=>setRound(round-1)} className={`${control(false)} disabled:opacity-30`}>‹</button><select aria-label="Раунд" value={round} onChange={e=>setRound(Number(e.target.value))} className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0a182b] p-2 text-xs font-bold text-sky-200">{mobileRounds.map((_,i)=><option key={i} value={i+1}>{roundLabel(mobile,i+1)}</option>)}</select><button type="button" aria-label="Наступний раунд" disabled={round===mobileRounds.length} onClick={()=>setRound(round+1)} className={`${control(false)} disabled:opacity-30`}>›</button></div>
      <p className="text-xs text-slate-400">Пар: {mobileRounds[round-1].length}</p>
      <div className="grid gap-2">{mobileRounds[round-1].map(node=><TieCard key={node.id} {...{node,names,emblems,open}} highlight={matches.has(node.id)}/>)}</div>
    </div>
    <dialog ref={dialog} aria-labelledby={titleId} onClose={()=>setSelectedId(null)} className="m-auto max-h-[90dvh] w-[calc(100%_-_1.5rem)] max-w-lg overflow-y-auto rounded-xl border border-sky-800/70 bg-[#0a182b] p-3 text-slate-50 shadow-2xl backdrop:bg-black/75 sm:p-5">
      <div className="flex items-center justify-between gap-2"><h3 id={titleId} className="text-lg font-black">Деталі протистояння</h3><button type="button" onClick={()=>dialog.current?.close()} className={control(false)}>Закрити</button></div>
      {selected&&<div className="mt-3 space-y-3">
        <p className="text-xs text-slate-400">{HEADINGS[selected.bracket]} · {selected.id} · {statusLabels[selected.status]??selected.status}</p>
        <div className="rounded-lg border border-white/10 p-3"><p className="mb-2 text-xs text-slate-400">{selected.legs===1?'Рахунок матчу':selected.status==='in-progress'?'Проміжний сумарний рахунок':'Сумарний рахунок'}</p>
          {(['A','B'] as const).map(side=>{const id=side==='A'?selected.playerA:selected.playerB,source=side==='A'?selected.sourceA:selected.sourceB,score=side==='A'?selected.aggregateA:selected.aggregateB;return <div key={side} className="py-1"><div className={`flex items-center gap-2 ${id&&id===selected.winnerId?'font-black text-emerald-300':'text-slate-200'}`}>{id&&<PlayerTableEmblem size="compact" src={emblems[id]}/>}<div className="min-w-0 flex-1 break-words text-sm">{id&&!preview?<Link href={`/players/${id}`} className="hover:underline">{playerLabel(selected,side,names)}</Link>:playerLabel(selected,side,names)}</div><strong className="tabular-nums">{score??'—'}</strong></div><p className="text-[11px] text-slate-400">{sourceLabel(source)}</p></div>;})}
        </div>
        {selectedGames.map(g=>{const proof=(evidenceByTie[selected.id]??[]).find(e=>g.status==='approved'&&e.card.a===g.player_a_id&&e.card.b===g.player_b_id&&e.card.goalsA===g.goals_a&&e.card.goalsB===g.goals_b&&e.label===`Матч ${g.leg_number}`);return <div key={g.leg_number} data-game={`${g.tie_key}:${g.leg_number}`} className="space-y-2 rounded-lg border border-white/10 bg-white/[0.025] p-2.5"><p className="text-xs text-slate-400">Матч {g.leg_number} · {g.status==='approved'?'Завершено':'Заплановано'}</p><div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs sm:text-sm"><span className="break-words text-sky-200">{names[g.player_a_id]??g.player_a_id}</span><strong className="whitespace-nowrap tabular-nums">{g.status==='approved'?`${g.goals_a} : ${g.goals_b}`:'—'}</strong><span className="break-words text-right text-sky-200">{names[g.player_b_id]??g.player_b_id}</span></div>{proof&&!preview&&<PublicMatchEvidence {...proof}><span className="block rounded-lg border border-sky-900/70 px-2 py-2 text-xs font-semibold text-sky-300">Переглянути скриншот (за наявності) ↗</span></PublicMatchEvidence>}</div>;})}
        {!selectedGames.length&&<p className="text-xs text-slate-400">{['bye','empty','not-needed'].includes(selected.status)?'Матчі не проводяться.':selected.status==='conditional'?'Повторний фінал лише в разі перемоги учасника нижньої сітки у першому гранд-фіналі.':selected.status==='ready'?'Результати ще не внесені.':'Ігри з’являться після визначення учасників.'}</p>}
      </div>}
    </dialog>
  </div>;
}
