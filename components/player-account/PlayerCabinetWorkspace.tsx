'use client';

import {createContext,useEffect,useRef,useState,type ReactNode} from 'react';
import Link from 'next/link';
import PlayerEmblem from '../PlayerEmblem';

const sections = [
  {id:'overview',label:'Огляд',short:'Огляд',path:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'},
  {id:'matches',label:'Мої матчі',short:'Матчі',path:'M6 8h12a4 4 0 0 1 4 4l-1 5a2 2 0 0 1-3 1l-4-3h-4l-4 3a2 2 0 0 1-3-1l-1-5a4 4 0 0 1 4-4Z M7 10v5 M4.5 12.5h5 M16 11h.01 M19 14h.01'},
  {id:'tournaments',label:'Мої турніри',short:'Турніри',path:'M8 3h8v6a4 4 0 0 1-8 0z M8 5H4v2a4 4 0 0 0 4 4 M16 5h4v2a4 4 0 0 1-4 4 M12 13v5 M8 21h8 M8 21v-3h8v3'},
  {id:'results',label:'Мої результати',short:'Результати',path:'M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4'},
  {id:'profile',label:'Мій профіль',short:'Профіль',path:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M4 21v-2a8 8 0 0 1 16 0v2'},
  {id:'settings',label:'Налаштування',short:'Налаштування',path:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4'},
] as const;
type Section = typeof sections[number];
type SectionId = Section['id'];
type Panels = Record<SectionId,ReactNode>;
// Presentation only: the child calls this after the server acknowledges completion.
export const AccountErasureCompletedContext = createContext<(() => void) | null>(null);
const moreSections=sections.filter(s=>s.id==='results'||s.id==='settings');
const primarySections=sections.filter(s=>s.id!=='results'&&s.id!=='settings');
const sectionHash=(id:SectionId)=>`#cabinet-section-${id}`;
function sectionFromHash(hash:string):SectionId {
  if(hash==='#cabinet-matches')return 'matches';
  if(hash==='#my-profile')return 'profile';
  return sections.find(s=>sectionHash(s.id)===hash)?.id??'overview';
}
function Glyph({path}:{path:string}){
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>;
}

/** Presentation only. Server-rendered panels stay mounted so in-flight image work and filters survive section switches. */
export default function PlayerCabinetWorkspace({nickname,profileHref,panels,emblemUrl,preview=false}:{nickname:string;profileHref:string;panels:Panels;emblemUrl?:string|null;preview?:boolean}){
  const [active,setActive]=useState<SectionId>('overview');
  const [moreOpen,setMoreOpen]=useState(false);
  const [erasureCompleted,setErasureCompleted]=useState(false);
  const moreButton=useRef<HTMLButtonElement>(null);
  const moreMenu=useRef<HTMLDivElement>(null);
  const focusRequested=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    function sync(){
      const hash=window.location.hash;
      const next=sectionFromHash(hash);
      focusRequested.current=hash==='#cabinet-matches'||hash==='#my-profile'||sections.some(s=>sectionHash(s.id)===hash);
      setActive(next);setMoreOpen(false);
    }
    sync();
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  useEffect(()=>{
    if(focusRequested.current){
      focusRequested.current=false;
      heading.current?.focus({preventScroll:true});
      heading.current?.scrollIntoView({block:'start'});
    }
  },[active]);
  useEffect(()=>{
    if(moreOpen)moreMenu.current?.querySelector<HTMLAnchorElement>('a')?.focus();
  },[moreOpen]);
  useEffect(()=>{
    if(erasureCompleted)heading.current?.focus({preventScroll:true});
  },[erasureCompleted]);
  if(erasureCompleted&&!preview)return <main className="min-h-screen bg-[#030711] px-4 py-10 text-white">
    <section role="status" className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-emerald-400/40 bg-[#0a1a2b] p-6 sm:p-8">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-black focus:outline-none">Акаунт видалено</h1>
      <p>Особистий кабінет видалено. Спортивна історія збережена.</p>
      <a href="/" className="inline-flex min-h-11 items-center rounded-xl border border-blue-300/40 bg-blue-500/20 px-4 py-2 font-semibold text-blue-100">На головну</a>
    </section>
  </main>;
  function navLink(section:Section,mobile=false){
    const selected=active===section.id;
    return <a key={section.id} href={sectionHash(section.id)} aria-current={selected?'location':undefined}
      onClick={()=>{setMoreOpen(false);if(selected){heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:'start'});}}}
      className={`${mobile?'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] leading-tight sm:text-xs':'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold'} ${selected?'bg-blue-500/20 text-blue-200 ring-1 ring-inset ring-blue-400/30':'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
      <Glyph path={section.path}/><span>{mobile?section.short:section.label}</span>
    </a>;
  }
  return <AccountErasureCompletedContext.Provider value={preview?null:()=>setErasureCompleted(true)}><main className="min-h-screen bg-[#030711] px-3 pb-[calc(8rem_+_env(safe-area-inset-bottom))] pt-3 text-white sm:px-5 lg:pb-10 lg:pt-8">
    <div className="mx-auto grid max-w-7xl min-w-0 gap-3 lg:gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
      <aside className="min-w-0 rounded-2xl border border-blue-400/20 bg-[#0a1322] p-3 lg:p-4 lg:sticky lg:top-4">
        <div className="flex min-w-0 items-center gap-3 lg:flex-col lg:items-start">
          <PlayerEmblem nickname={nickname} initials={Array.from(nickname).slice(0,2).join('').toUpperCase()} src={emblemUrl} variant="workspace"/>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300">Особистий кабінет</p>
            <h1 className="break-words text-lg font-black [overflow-wrap:anywhere] lg:mt-1 lg:text-2xl">{nickname}</h1>
            <p className="text-xs font-semibold text-emerald-300 lg:mt-1">{preview?'Локальний перегляд':'Профіль підтверджено'}</p>
            <Link href={profileHref} className="inline-flex min-h-10 items-center text-xs font-semibold text-blue-300 lg:hidden">Мій публічний профіль →</Link>
          </div>
        </div>
        <nav aria-label="Розділи кабінету" className="mt-5 hidden space-y-1 lg:block">{sections.map(s=>navLink(s))}</nav>
        <Link href={profileHref} className="hidden min-h-11 items-center text-sm font-semibold text-blue-300 hover:text-blue-200 lg:mt-5 lg:inline-flex lg:border-t lg:border-white/10 lg:pt-3">Мій публічний профіль →</Link>
      </aside>
      <div className={`min-w-0 space-y-2 ${active==='matches'?'lg:space-y-3':'lg:space-y-4'}`}>
        <header className={`rounded-2xl border border-blue-400/20 bg-gradient-to-br from-[#132942] to-[#0a1a2b] px-3 py-2 ${active==='matches'?'lg:px-5 lg:py-3':'lg:p-5'}`}>
          <p className="hidden text-[10px] font-bold uppercase tracking-widest text-blue-300 lg:block">Iron League · Простір гравця</p>
          <h2 ref={heading} tabIndex={-1} className={`scroll-mt-4 text-xl font-black focus:outline-none lg:text-3xl ${active==='matches'?'lg:mt-1':'lg:mt-2'}`}>{sections.find(s=>s.id===active)?.label}</h2>
        </header>
        {sections.map(s=><div key={s.id} id={sectionHash(s.id).slice(1)} hidden={active!==s.id} className={active===s.id?(s.id==='matches'?'min-w-0 space-y-4 lg:space-y-3':'min-w-0 space-y-4'):'hidden'}>{panels[s.id]}</div>)}
      </div>
      <nav aria-label="Мобільні розділи кабінету" className="fixed inset-x-0 bottom-0 z-40 border-t border-blue-400/20 bg-[#0a1322] px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 lg:hidden"
        onKeyDown={e=>{if(e.key==='Escape'&&moreOpen){setMoreOpen(false);moreButton.current?.focus();}}}>
        <div ref={moreMenu} id="cabinet-more" hidden={!moreOpen} className={moreOpen?'absolute inset-x-2 bottom-full mb-2 max-h-[50vh] space-y-1 overflow-y-auto rounded-xl border border-blue-400/30 bg-[#0a1322] p-2 shadow-xl':'hidden'}>{moreSections.map(s=>navLink(s))}</div>
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
          {primarySections.map(s=>navLink(s,true))}
          <button ref={moreButton} type="button" aria-expanded={moreOpen} aria-controls="cabinet-more" onClick={()=>setMoreOpen(v=>!v)} className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] leading-tight sm:text-xs ${moreOpen||moreSections.some(s=>s.id===active)?'bg-blue-500/20 text-blue-200':'text-slate-300 hover:bg-white/5'}`}><Glyph path="M5 12h.01 M12 12h.01 M19 12h.01"/><span>Ще</span></button>
        </div>
      </nav>
    </div>
  </main></AccountErasureCompletedContext.Provider>;
}
