'use client';

import PublicNavigationLink from "./public/PublicNavigationLink";
import { useEffect, useId, useRef, useState } from 'react';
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
const SLOT = 96, CARD = 84, GUTTER = 28, COL = 210;
const statusLabels: Record<string,string> = {disqualified:'Дискваліфіковано',complete:'Завершено',ready:'Матч доступний',bye:'Автопрохід',empty:'Без матчу','in-progress':'В процесі','tie-break-required':'Рахунок потребує виправлення',conditional:'За потреби','not-needed':'Не проводиться',waiting:'Очікує суперників'};
function roundLabel(b:Bracket,r:number){
  if(b==='G')return r===1?'Гранд-фінал':'Bracket Reset';
  return `${b}${r} · ${r===ROUND_COUNTS[b]?'Фінал':`Раунд ${r}`}`;
}
function sourceLabel(source:PublishedNode['sourceA']){
  if(source.vacant)return 'Без учасника · '+source.tieId;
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
const control=(active:boolean)=>`rounded-lg border px-2.5 py-2 lg:rounded-md lg:px-2 lg:py-1.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-sky-400 ${active?'border-sky-500/60 bg-sky-900/30 text-sky-200':'border-white/10 bg-white/[0.025] text-slate-400'}`;
function TieCard({node,names,emblems,highlight,open,desktop=false}:{node:PublishedNode;names:Names;emblems:Names;highlight:boolean;open:(id:string)=>void;desktop?:boolean}){
  const noGame=['bye','empty','conditional','not-needed'].includes(node.status);
  const status=statusLabels[node.status]??node.status;
  const compactStatus=node.status==='tie-break-required'?'Потрібна правка':node.status==='disqualified'?'Дискваліф.':node.status==='waiting'?'Очікує':status;
  const statusColor=node.status==='complete'?'text-emerald-300':node.status==='in-progress'?'text-amber-300':'text-slate-400';
  return <button type="button" data-tie={node.id} aria-label={`Деталі ${node.id}: ${playerLabel(node,'A',names)} — ${playerLabel(node,'B',names)}${desktop?' · '+status:''}`} onClick={()=>open(node.id)}
    className={`block w-full min-w-0 rounded-lg border px-2.5 text-left hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 ${desktop?'h-full py-1':'min-h-[108px] py-1.5'} ${highlight?'border-amber-400 ring-1 ring-amber-400/60 bg-[#17243d]':noGame?'border-dashed border-slate-600/50 bg-white/[0.02]':'border-sky-900/70 bg-[#0a182b]'}`}>
    <span className="flex items-center justify-between gap-1 text-[10px] leading-3 text-slate-400"><span className={`font-bold text-sky-300 ${desktop?'shrink-0 whitespace-nowrap':''}`}>{node.id} · {noGame?'—':node.legs===1?'1 матч':'2 матчі'}</span>{desktop?<span data-compact-status title={status} className={`min-w-0 truncate text-right ${statusColor}`}>{compactStatus}</span>:<span className="text-sky-300">Деталі ↗</span>}</span>
    {(['A','B'] as const).map((side,i)=>{const id=side==='A'?node.playerA:node.playerB;const score=side==='A'?node.aggregateA:node.aggregateB;const source=side==='A'?node.sourceA:node.sourceB;
      return <span key={side} className={`flex min-w-0 items-center gap-1.5 py-0.5 ${i===0?'border-b border-white/10':''} ${id&&node.winnerId===id?'font-black text-emerald-300':id?'font-medium text-slate-200':'text-slate-400'}`}>
        {id&&<PlayerTableEmblem size="compact" src={emblems[id]}/>}
        <span className={`min-w-0 flex-1 text-xs leading-4 ${desktop?'truncate':'break-words'}`} title={`${playerLabel(node,side,names)} · ${sourceLabel(source)}`}>{playerLabel(node,side,names)}</span><span className="shrink-0 text-sm font-bold tabular-nums">{score??'—'}</span>
      </span>;
    })}
    {!desktop&&<span className={`block truncate pt-1 text-[10px] leading-3 ${statusColor}`}>{status}</span>}
  </button>;
}
function DesktopBracket({bracket,nodes,names,emblems,matches,open,expanded}:{bracket:Bracket;nodes:PublishedNode[];names:Names;emblems:Names;matches:Set<string>;open:(id:string)=>void;expanded:boolean}){
  const rounds=getRounds(nodes,bracket),height=rounds[0].length*SLOT;
  const gridTemplateColumns=`repeat(${rounds.length},minmax(${COL}px,1fr))`;
  return <section className={expanded?"flex min-h-0 min-w-0 flex-1 flex-col gap-1.5":"min-w-0 space-y-1.5"} data-desktop-bracket={bracket}>
    <h3 className="text-base font-black">{HEADINGS[bracket]}</h3>
    {bracket==='L'&&<p className="text-xs text-slate-400">Програвші з верхньої сітки входять у пари за номерами U. Джерело кожного місця — у деталях.</p>}
    <div data-bracket-scroll={bracket} className={`${expanded?'min-h-0 flex-1':'max-h-[min(66dvh,760px)]'} min-w-0 overflow-auto scroll-pt-12 rounded-xl border border-white/10 bg-[#07101d] p-2`} tabIndex={0} aria-label={`${HEADINGS[bracket]} — прокручування сітки`}>
      <div className="grid" style={{gridTemplateColumns,columnGap:GUTTER,minWidth:rounds.length*COL+(rounds.length-1)*GUTTER}}>
        <div className="sticky top-0 z-10 col-span-full grid bg-[#07101d] pb-2" style={{gridTemplateColumns,columnGap:GUTTER}} data-round-headings>
          {rounds.map((_,i)=><h4 key={i} className="rounded-md bg-[#102638] px-2 py-2 text-center text-xs font-bold text-sky-200">{roundLabel(bracket,i+1)}</h4>)}
        </div>
        {rounds.map((list,i)=><div key={i} className="min-w-0">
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
type Half = 'all'|'left'|'right';
type PanoramaSettings = {half:Half;mirror:boolean;zoom:number|null};
const defaultView:PanoramaSettings={half:'all',mirror:true,zoom:1};
const halfLabel:Record<Half,string>={all:'Уся сітка',left:'Ліва частина',right:'Права частина'};
function nodeHalf(n:PublishedNode,rounds:PublishedNode[][]):Half{
  if(n.bracket==='G'||n.round>=(n.bracket==='U'?6:9))return 'all';
  return n.index<=rounds[n.round-1].length/2?'left':'right';
}
function PanoramicBracket({bracket,nodes,names,emblems,matches,open,expanded,half,mirror,zoom,onView,onZoom,jump,onJump}: {
  bracket:'U'|'L';nodes:PublishedNode[];names:Names;emblems:Names;matches:Set<string>;open:(id:string)=>void;expanded:boolean;half:Half;mirror:boolean;zoom:number|null;onView:(patch:Partial<PanoramaSettings>)=>void;onZoom:(z:number|null)=>void;jump:string|null;onJump:(id:string)=>void;
}){
  const rounds=getRounds(nodes,bracket),mid=bracket==='U'?5:8,first=mirror&&half==='right'?mid:0,last=mirror?(half==='left'?mid:2*mid):rounds.length-1;
  const width=(last-first+1)*COL+(last-first)*GUTTER;
  const height=rounds[0].length*SLOT/(mirror?2:1);
  const positions=new Map<string,{node:PublishedNode;x:number;y:number}>();
  for(const list of rounds)for(const node of list){
    const side=nodeHalf(node,rounds),central=side==='all';
    const col=!mirror?node.round-1:central?mid:side==='left'?node.round-1:2*mid-(node.round-1);
    if(col<first||col>last)continue;
    const count=list.length/(mirror?2:1);
    const y=!mirror?center(node,rounds):central?height/2+(bracket==='L'?(node.round===9?-SLOT/2:SLOT/2):0):((node.index-1)%count+.5)*height/count;
    positions.set(node.id,{node,x:(col-first)*(COL+GUTTER),y:y-CARD/2});
  }
  const vp=useRef<HTMLDivElement>(null),drag=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null);
  const [size,setSize]=useState({w:0,h:0});
  const [offset,setOffset]=useState({x:0,y:0});
  const scale=zoom??Math.max(.2,Math.min(1,(size.w||width)/width));
  const clamp=(z:number)=>Math.max(.2,Math.min(1.65,z));
  useEffect(()=>{
    const el=vp.current;if(!el||typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(()=>{if(el.clientWidth>0&&el.clientHeight>0)setSize({w:Math.max(1,el.clientWidth-16),h:Math.max(1,el.clientHeight-16)});});observer.observe(el);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=vp.current;if(!el)return;
    const wheel=(e:WheelEvent)=>{
      if(e.ctrlKey){e.preventDefault();if(e.deltaY!==0)onZoom(clamp(scale*(e.deltaY<0?1.12:1/1.12)));return;}
      const unit=e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1;
      const dx=(e.shiftKey?(e.deltaX||e.deltaY):e.deltaX)*unit;
      const dy=(e.shiftKey?0:e.deltaY)*unit;
      const beforeX=el.scrollLeft,beforeY=el.scrollTop;
      el.scrollLeft+=dx;el.scrollTop+=dy;
      if(el.scrollLeft!==beforeX||el.scrollTop!==beforeY)e.preventDefault();
    };
    el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
  },[scale,onZoom]);
  useEffect(()=>{
    const canvas=vp.current;if(!jump||!positions.has(jump)||!canvas||!canvas.clientWidth||!canvas.clientHeight)return;
    const el=Array.from(canvas.querySelectorAll<HTMLButtonElement>('button[data-tie]')).find(b=>b.dataset.tie===jump);
    if(el&&el.getClientRects().length){
      const outer=canvas.getBoundingClientRect(),card=el.getBoundingClientRect();
      canvas.scrollLeft+=card.left+card.width/2-outer.left-canvas.clientWidth/2;
      canvas.scrollTop+=card.top+card.height/2-outer.top-canvas.clientHeight/2;
      canvas.scrollIntoView({block:'nearest',inline:'nearest'});
      el.focus({preventScroll:true});
    }
  },[jump,half,mirror,scale,expanded]);
  const mapWidth=width, mapHeight=height+36;
  const contentWidth=Math.max(size.w,width*scale),contentHeight=Math.max(size.h,mapHeight*scale);
  const mapX=Math.min(1,Math.max(0,offset.x/Math.max(1,contentWidth)));
  const mapY=Math.min(1,Math.max(0,offset.y/Math.max(1,contentHeight)));
  const mapW=Math.min(1,(size.w||width)/Math.max(1,contentWidth));
  const mapH=Math.min(1,(size.h||mapHeight)/Math.max(1,contentHeight));
  const heading=(col:number)=>mirror&&col===mid&&bracket==='L'?'L9 → L10 · Фінал':roundLabel(bracket,mirror&&col>mid?2*mid-col+1:col+1);
  return <section data-desktop-bracket={bracket} className={expanded?"flex min-h-0 min-w-0 flex-1 flex-col gap-1.5":"min-w-0 space-y-1.5"}>
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5" data-bracket-toolbar={bracket}>
      <h3 className="mr-auto text-base font-black">{HEADINGS[bracket]}</h3>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Частини сітки">
        {mirror&&(['left','all','right'] as const).map(h=><button key={h} type="button" data-bracket-half={h} aria-pressed={half===h} onClick={()=>onView({half:h,zoom:1})} className={control(half===h)}>{halfLabel[h]}</button>)}
        <button type="button" data-bracket-layout aria-pressed={mirror} onClick={()=>onView({mirror:!mirror,half:'all',zoom:1})} className={control(false)}>{mirror?'Звичайний вигляд':'Дзеркальний вигляд'}</button>
      </div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Масштаб і переміщення">
        <><button type="button" aria-label="Зменшити масштаб" onClick={()=>onZoom(clamp(scale/1.15))} className={control(false)}>−</button><button type="button" aria-label="Масштаб 100%" onClick={()=>onZoom(1)} className="min-w-[58px] rounded-md border border-sky-500/70 bg-sky-900/50 px-2.5 py-1.5 text-sm font-bold tabular-nums text-sky-100 hover:bg-sky-800/60 focus-visible:outline-2 focus-visible:outline-sky-400">{Math.round(scale*100)}%</button><button type="button" aria-label="Збільшити масштаб" onClick={()=>onZoom(clamp(scale*1.15))} className={control(false)}>+</button><button type="button" onClick={()=>onZoom(null)} className={control(false)}>За шириною</button><button type="button" onClick={()=>onZoom(clamp(Math.min(1,(size.w||width)/width,(size.h||height)/height)))} className={control(false)}>Вмістити</button></>
        <button type="button" className={control(false)} onClick={()=>onJump(`${bracket}${ROUND_COUNTS[bracket]}-1`)}>До фіналу</button>
      </div>
    </div>
    {bracket==='L'&&<p className="text-xs text-slate-400">Вхід за номерами U; L9 та L10 — спільні для обох частин.</p>}
    <div ref={vp} data-bracket-scroll={bracket} data-panorama-viewport data-scroll-only="false" tabIndex={0} role="region" aria-label={`${HEADINGS[bracket]} — інтерактивне полотно`}
      className={`${expanded?'min-h-0 flex-1':'h-[min(66dvh,760px)]'} min-w-0 cursor-grab overflow-hidden rounded-xl border border-white/10 bg-[#07101d] p-2 focus-visible:outline-2 focus-visible:outline-sky-400`}
      style={{overflow:'hidden',scrollbarWidth:'none'}}
      onScroll={e=>setOffset({x:e.currentTarget.scrollLeft,y:e.currentTarget.scrollTop})}
      onKeyDown={e=>{if(e.target!==e.currentTarget||e.ctrlKey||e.altKey||e.metaKey)return;const step=e.shiftKey?320:80;const el=e.currentTarget;switch(e.key){case 'ArrowLeft':el.scrollLeft-=step;break;case 'ArrowRight':el.scrollLeft+=step;break;case 'ArrowUp':el.scrollTop-=step;break;case 'ArrowDown':el.scrollTop+=step;break;default:return;}e.preventDefault();}}
      onPointerDown={e=>{if(e.button!==0||e.pointerType!=='mouse'||(e.target as Element).closest('button,a,input,select')||e.clientX>=e.currentTarget.getBoundingClientRect().left+e.currentTarget.clientWidth||e.clientY>=e.currentTarget.getBoundingClientRect().top+e.currentTarget.clientHeight)return;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:e.currentTarget.scrollLeft,top:e.currentTarget.scrollTop};e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.focus({preventScroll:true});e.preventDefault();}}
      onPointerMove={e=>{const d=drag.current;if(d?.id!==e.pointerId)return;e.currentTarget.scrollLeft=d.left+d.x-e.clientX;e.currentTarget.scrollTop=d.top+d.y-e.clientY;}}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
      <div data-panorama style={{width,zoom:scale,marginInline:'auto'}}>
        <div data-round-headings className="sticky top-0 z-10 grid bg-[#07101d] pb-2" style={{gridTemplateColumns:`repeat(${last-first+1},${COL}px)`,columnGap:GUTTER}}>{Array.from({length:last-first+1},(_,i)=><h4 key={i} className="rounded-md bg-[#102638] px-2 py-2 text-center text-xs font-bold text-sky-200">{heading(first+i)}</h4>)}</div>
        <div className="relative" style={{width,height}}>
          <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none" stroke="#45627c" strokeWidth="1.5">
            {Array.from(positions.values()).flatMap(to=>Array.from(new Set([to.node.sourceA.tieId,to.node.sourceB.tieId])).flatMap(id=>{const from=id?positions.get(id):undefined;if(!from)return [];const right=from.x<to.x,fx=from.x+(right?COL:0),tx=to.x+(right?0:COL),fy=from.y+CARD/2,ty=to.y+CARD/2,m=(fx+tx)/2;return <path key={`${from.node.id}-${to.node.id}`} data-from={from.node.id} data-to={to.node.id} d={from.x===to.x?`M${from.x+COL/2} ${from.y+CARD} V${to.y}`:`M${fx} ${fy} H${m} V${ty} H${tx}`}/>;}))}
          </svg>
          {Array.from(positions.values()).map(({node,x,y})=><div key={node.id} data-panorama-card={node.id} className="absolute" style={{left:x,top:y,width:COL,height:CARD}}><TieCard {...{node,names,emblems,open}} highlight={matches.has(node.id)} desktop/></div>)}
        </div>
      </div>
    </div>
    <div className="flex shrink-0 items-center justify-between gap-3">
      <p className="text-xs text-slate-400">Коліщатко — рух вгору/вниз · Shift+коліщатко — вбік · Ctrl+коліщатко — масштаб · перетягуйте фон.</p>
      <button type="button" data-bracket-minimap={bracket} aria-label="Мінікарта: перейти до ділянки сітки" className="relative h-16 w-40 shrink-0 overflow-hidden rounded-md border border-sky-800/70 bg-[#0a182b] focus-visible:outline-2 focus-visible:outline-sky-400"
        onClick={e=>{const el=vp.current;if(!el)return;const r=e.currentTarget.getBoundingClientRect();const x=e.detail===0?.5:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));const y=e.detail===0?.5:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));el.scrollLeft=x*el.scrollWidth-el.clientWidth/2;el.scrollTop=y*el.scrollHeight-el.clientHeight/2;setOffset({x:el.scrollLeft,y:el.scrollTop});el.focus({preventScroll:true});}}>
        <svg aria-hidden="true" className="pointer-events-none h-full w-full" viewBox={`0 0 ${mapWidth} ${mapHeight}`} preserveAspectRatio="none">
          {Array.from(positions.values()).map(({node,x,y})=><rect key={node.id} x={x} y={y+36} width={COL} height={CARD} rx={8} fill={matches.has(node.id)?'#fbbf24':node.status==='complete'?'#3e907d':'#34566f'}/>)}
          <rect x={Math.min(mapX,1-mapW)*mapWidth} y={Math.min(mapY,1-mapH)*mapHeight} width={mapW*mapWidth} height={mapH*mapHeight} fill="#38bdf8" fillOpacity=".12" stroke="#7dd3fc" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
        </svg>
      </button>
    </div>
  </section>;
}
export default function InterseasonDoubleEliminationBracket({nodes,names,emblems,games,evidenceByTie,preview=false}:Props){
  const panorama=nodes.filter(n=>n.bracket==='U'&&n.round===1&&n.sourceA.kind==='seed'&&n.sourceB.kind==='seed').length===32;
  const [views,setViews]=useState<Record<'U'|'L',PanoramaSettings>>({U:{...defaultView},L:{...defaultView}});
  const [mobile,setMobile]=useState<Bracket>('U');
  const [desktop,setDesktop]=useState<Bracket>('U');
  const [round,setRound]=useState(1);
  const [expanded,setExpanded]=useState(false),[fullError,setFullError]=useState(''),[fullBusy,setFullBusy]=useState(false);
  const [query,setQuery]=useState(''),[selectedId,setSelectedId]=useState<string|null>(null),[jump,setJump]=useState<string|null>(null);
  const dialog=useRef<HTMLDialogElement>(null),root=useRef<HTMLDivElement>(null),titleId=useId(),searchId=useId();
  const fullButton=useRef<HTMLButtonElement>(null),returnPosition=useRef<{x:number;y:number}|null>(null);
  function updateView(b:'U'|'L',patch:Partial<PanoramaSettings>){setViews(previous=>({...previous,[b]:{...previous[b],...patch}}));}
  const selected=nodes.find(n=>n.id===selectedId),mobileRounds=getRounds(nodes,mobile);
  const term=query.trim().normalize('NFC').toLocaleLowerCase();
  const hits=term?nodes.filter(n=>[n.playerA,n.playerB].some(id=>id&&(id.toLocaleLowerCase().includes(term)||(names[id]??id).normalize('NFC').toLocaleLowerCase().includes(term)))):[];
  const matches=new Set(hits.map(n=>n.id));
  const selectedGames=selected?games.filter(g=>g.tie_key===selected.id).sort((a,b)=>a.leg_number-b.leg_number):[];
  function open(id:string){if(!dialog.current||dialog.current.open)return;setSelectedId(id);dialog.current.showModal();}
  function locate(n:PublishedNode){
    setMobile(n.bracket);setDesktop(n.bracket);setRound(n.round);setJump(n.id);
    if(panorama&&n.bracket!=='G'){
      const {mirror,zoom}=views[n.bracket],half=mirror?nodeHalf(n,getRounds(nodes,n.bracket)):'all';
      updateView(n.bracket,{half,zoom:Math.max(1,zoom??1)});
    }
  }
  // Keep the existing bracket and evidence dialogs in the browser's fullscreen subtree.
  useEffect(()=>{
    const sync=()=>setExpanded(Boolean(root.current&&document.fullscreenElement===root.current));
    document.addEventListener('fullscreenchange',sync);
    sync();
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  useEffect(()=>{
    if(expanded||!returnPosition.current)return;
    const position=returnPosition.current;
    returnPosition.current=null;
    window.scrollTo(position.x,position.y);
    if(!dialog.current?.open)fullButton.current?.focus({preventScroll:true});
  },[expanded]);
  async function toggleFullscreen(){
    const element=root.current;
    if(!element||fullBusy)return;
    setFullError('');
    setFullBusy(true);
    try{
      if(document.fullscreenElement===element){await document.exitFullscreen();}
      else{
        if(!document.fullscreenEnabled||typeof element.requestFullscreen!=='function'||document.fullscreenElement)throw new Error('fullscreen unavailable');
        returnPosition.current={x:window.scrollX,y:window.scrollY};
        await element.requestFullscreen();
      }
    }catch{
      if(document.fullscreenElement!==element)returnPosition.current=null;
      setFullError('Не вдалося перемкнути повноекранний режим. Сітка залишається доступною.');
    }finally{setFullBusy(false);}
  }
  useEffect(()=>{if(!jump)return;const target=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('button[data-tie]')??[]).find(el=>el.dataset.tie===jump&&el.getClientRects().length>0);if(target&&!target.closest('[data-panorama-viewport]')){target.scrollIntoView({block:'nearest',inline:'center'});target.focus({preventScroll:true});}setJump(null);},[jump]);
  return <div ref={root} data-bracket-fullscreen={expanded?'active':'inactive'} className={`${expanded?'flex h-[100dvh] w-full flex-col gap-2 overflow-x-hidden overflow-y-auto scroll-pt-12 p-2 text-slate-50':'space-y-4 lg:space-y-2 rounded-xl border border-white/10 p-3 sm:p-5 lg:p-4'} min-w-0 bg-[#07101d]`}>
    <div className={`flex flex-wrap items-center gap-2 ${expanded?'sticky top-0 z-20 shrink-0 bg-[#07101d] py-1':''}`} data-bracket-header>
      <h2 className="mr-auto text-xl font-black">Турнірна сітка</h2>
      {!expanded&&<p className="w-full text-xs text-slate-400 lg:hidden">На картках — сума підтверджених голів. Відкрийте пару для рахунків окремих матчів. Автопрохід не є зіграним матчем.</p>}
      <div className={expanded?"flex w-full min-w-0 gap-1 sm:w-72":"flex w-full min-w-0 flex-wrap gap-2 lg:w-72 lg:flex-nowrap lg:gap-1"} data-bracket-search>
        <label htmlFor={searchId} className={expanded?"sr-only":"block w-full text-xs font-bold text-slate-300 lg:sr-only"}>Знайти гравця в сітці</label>
        <input id={searchId} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Нікнейм або ID" className={expanded?"min-w-0 flex-1 rounded-md border border-white/15 bg-[#0a182b] px-2.5 py-1.5 text-sm text-white":"min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0a182b] px-3 py-2 text-sm text-white lg:rounded-md lg:px-2.5 lg:py-1.5"}/>
        {query&&<button type="button" onClick={()=>setQuery('')} className={control(false)}>Очистити</button>}
      </div>
      <button ref={fullButton} type="button" data-fullscreen-toggle aria-pressed={expanded} disabled={fullBusy} onClick={()=>void toggleFullscreen()} className={`${expanded?'inline-flex':'hidden lg:inline-flex'} shrink-0 items-center gap-1.5 rounded-md border border-sky-500/70 bg-sky-900/40 px-2.5 py-1.5 text-xs font-bold text-sky-100 hover:border-sky-300 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:opacity-50`}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={expanded?'M9 3v6H3 M15 3v6h6 M3 15h6v6 M21 15h-6v6':'M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6'}/></svg>
        {expanded?'Вийти (Esc)':'Розгорнути сітку'}
      </button>
    </div>
    {fullError&&<p role="status" className="text-xs text-amber-200">{fullError}</p>}
    <p className={expanded?"text-xs text-slate-400":"hidden text-xs text-slate-400 lg:block"}>Сума підтверджених голів · натисніть пару для деталей · BYE — автопрохід, не зіграний матч.</p>
    {term&&<div className="space-y-1" aria-live="polite"><p className="text-xs text-slate-400">Знайдено пар: {hits.length}</p><div className={expanded?"flex max-h-24 flex-wrap gap-1 overflow-y-auto overscroll-contain":"flex max-h-32 flex-wrap gap-1.5 overflow-y-auto overscroll-contain lg:max-h-24 lg:gap-1"}>{hits.map(n=><button key={n.id} type="button" data-search-tie={n.id} onClick={()=>locate(n)} className={control(false)}>{n.id} · {playerLabel(n,'A',names)} — {playerLabel(n,'B',names)}</button>)}</div></div>}
    <div className={expanded?"flex min-h-0 min-w-0 flex-1 flex-col gap-2":"hidden min-w-0 space-y-2 lg:block"} data-desktop-stack>
      <div className="grid shrink-0 grid-cols-3 gap-1.5" role="group" aria-label="Вигляд сітки на ПК">{BRACKETS.map(b=><button key={b} type="button" data-desktop-tab={b} aria-pressed={desktop===b} onClick={()=>setDesktop(b)} className={control(desktop===b)}>{HEADINGS[b]}</button>)}</div>
      {BRACKETS.map(b=>{
        const active=desktop===b;
        const panelClass=active?(expanded?"flex min-h-0 min-w-0 flex-1 flex-col":"min-w-0"):"hidden";
        if(panorama&&b!=='G'){
          const {half,mirror,zoom}=views[b];
          return <div key={b} data-desktop-panel={b} className={panelClass}><PanoramicBracket key={`${b}:${half}:${mirror}`} bracket={b} {...{nodes,names,emblems,matches,open,expanded,half,mirror,zoom}} onView={patch=>updateView(b,patch)} onZoom={z=>updateView(b,{zoom:z})} jump={jump} onJump={id=>{setDesktop(b);updateView(b,{zoom:Math.max(1,zoom??1)});setJump(id);}}/></div>;
        }
        return <div key={b} data-desktop-panel={b} className={panelClass}><DesktopBracket bracket={b} {...{nodes,names,emblems,matches,open,expanded}}/></div>;
      })}
    </div>
    <div className={expanded?"hidden":"min-w-0 space-y-3 lg:hidden"} data-mobile-bracket={mobile}>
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
          {(['A','B'] as const).map(side=>{const id=side==='A'?selected.playerA:selected.playerB,source=side==='A'?selected.sourceA:selected.sourceB,score=side==='A'?selected.aggregateA:selected.aggregateB;return <div key={side} className="py-1"><div className={`flex items-center gap-2 ${id&&id===selected.winnerId?'font-black text-emerald-300':'text-slate-200'}`}>{id&&<PlayerTableEmblem size="compact" src={emblems[id]}/>}<div className="min-w-0 flex-1 break-words text-sm">{id&&!preview?<PublicNavigationLink href={`/players/${id}`} className="hover:underline">{playerLabel(selected,side,names)}</PublicNavigationLink>:playerLabel(selected,side,names)}</div><strong className="tabular-nums">{score??'—'}</strong></div><p className="text-[11px] text-slate-400">{sourceLabel(source)}</p></div>;})}
        </div>
        {selectedGames.map(g=>{const proof=(evidenceByTie[selected.id]??[]).find(e=>g.status==='approved'&&e.card.a===g.player_a_id&&e.card.b===g.player_b_id&&e.card.goalsA===g.goals_a&&e.card.goalsB===g.goals_b&&e.label===`Матч ${g.leg_number}`);return <div key={g.leg_number} data-game={`${g.tie_key}:${g.leg_number}`} className="space-y-2 rounded-lg border border-white/10 bg-white/[0.025] p-2.5"><p className="text-xs text-slate-400">Матч {g.leg_number} · {g.status==='approved'?'Завершено':'Заплановано'}</p><div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-xs sm:text-sm"><span className="break-words text-sky-200">{names[g.player_a_id]??g.player_a_id}</span><strong className="whitespace-nowrap tabular-nums">{g.status==='approved'?`${g.goals_a} : ${g.goals_b}`:'—'}</strong><span className="break-words text-right text-sky-200">{names[g.player_b_id]??g.player_b_id}</span></div>{proof&&!preview&&<PublicMatchEvidence {...proof}><span className="block rounded-lg border border-sky-900/70 px-2 py-2 text-xs font-semibold text-sky-300">Переглянути скриншот (за наявності) ↗</span></PublicMatchEvidence>}</div>;})}
        {selected.status==='disqualified'&&<p className="text-xs text-red-200">Обох учасників дискваліфіковано. Затверджені результати збережено.</p>}
        {selected.status!=='disqualified'&&!selectedGames.length&&<p className="text-xs text-slate-400">{['bye','empty','not-needed'].includes(selected.status)?'Матчі не проводяться.':selected.status==='conditional'?'Повторний фінал лише в разі перемоги учасника нижньої сітки у першому гранд-фіналі.':selected.status==='ready'?'Результати ще не внесені.':'Ігри з’являться після визначення учасників.'}</p>}
      </div>}
    </dialog>
  </div>;
}
