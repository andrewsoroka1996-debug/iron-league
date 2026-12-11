'use client';
import {useRef,useState} from 'react';
import {EvidenceDetails,evidenceDialogClass,type EvidenceView,type MatchEvidenceEntry} from './PublicMatchEvidence';
const fixtures:MatchEvidenceEntry[]=[
 {card:{key:'demo-1',participantType:'player',a:'demo-a',b:'demo-b',goalsA:3,goalsB:1},nameA:'Демо-гравець 1',nameB:'Демо-гравець 2',label:'Матч 1'},
 {card:{key:'demo-2',participantType:'player',a:'demo-b',b:'demo-a',goalsA:2,goalsB:2},nameA:'Демо-гравець 2',nameB:'Демо-гравець 1',label:'Матч 2'},
];
const scenarios=[['one','Один матч зі скриншотом'],['none','Один матч без скриншота'],['two','Два матчі — два скриншоти'],['mixed','Два матчі — один скриншот'],['empty','Два матчі — без скриншотів'],['error','Помилка завантаження']] as const;
type Scenario=typeof scenarios[number][0];
// Synthetic local graphic, explicitly not an eFootball screenshot. Never a signed URL or a DB record.
function sample(entry:MatchEvidenceEntry){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#101e30"/><rect x="45" y="45" width="1190" height="630" rx="20" fill="none" stroke="#5486ad" stroke-width="4"/><g fill="#e2e8f0" text-anchor="middle" font-family="sans-serif"><text x="640" y="150" font-size="32">ЛОКАЛЬНИЙ МАКЕТ · НЕ РЕАЛЬНИЙ СКРИНШОТ</text><text x="640" y="250" font-size="36">${entry.label}</text><text x="640" y="385" font-size="110" font-weight="bold">${entry.card.goalsA} : ${entry.card.goalsB}</text><text x="640" y="475" font-size="28">${entry.nameA} — ${entry.nameB}</text><text x="640" y="610" font-size="26">Демонстрація пропорцій 16:9</text></g></svg>`);}
export default function ResultEvidencePreview(){
 const [scenario,setScenario]=useState<Scenario>('one'),[view,setView]=useState<EvidenceView|null>(null),[expanded,setExpanded]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const entries=['two','mixed','empty'].includes(scenario)?fixtures:fixtures.slice(0,1);
 function simulate(s:Scenario,entry:MatchEvidenceEntry){setExpanded(false);const has=s==='one'||s==='two'||s==='mixed'&&entry.card.key==='demo-1';setView(has?{identity:s,key:entry.card.key,status:'ready',url:sample(entry)}:{identity:s,key:entry.card.key,status:s==='error'?'error':'unavailable'});}
 function open(s:Scenario){setScenario(s);setView(null);setExpanded(false);dialog.current?.showModal();if(!['two','mixed','empty'].includes(s))simulate(s,fixtures[0]);}
 return <main className="min-h-screen bg-[#030711] p-3 text-white sm:p-8"><div className="mx-auto max-w-xl space-y-3"><div className="rounded-xl border border-amber-400/40 bg-[#17243d] p-4"><p className="text-xs font-black text-amber-300">ЛОКАЛЬНИЙ МАКЕТ · ВИГАДАНІ ДАНІ</p><h1 className="text-xl font-black">Деталі матчів і скриншоти</h1><p className="text-xs text-slate-300">Демонстрація спільного інтерфейсу. Без запитів до API результатів і без записів до Supabase.</p></div>
 {scenarios.map(([id,label])=><button key={id} type="button" onClick={()=>open(id)} className="block w-full rounded-lg border border-sky-900/70 bg-[#0a182b] p-3 text-left text-sm font-bold text-sky-200 hover:border-sky-400">{label} ↗</button>)}
 <dialog ref={dialog} aria-label="Демонстрація деталей матчу" onClose={()=>{setView(null);setExpanded(false)}} className={evidenceDialogClass(expanded&&view?.status==='ready')}><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">{entries.length===1?'Деталі матчу':'Деталі протистояння'}</h2><button type="button" className="rounded-lg border border-white/20 px-3 py-2 text-xs font-bold" onClick={()=>dialog.current?.close()}>Закрити</button></div><EvidenceDetails {...{entries,view,expanded}} onLoad={entry=>simulate(scenario,entry)} onToggle={()=>setExpanded(v=>!v)} onImageError={()=>setView(v=>v?{identity:v.identity,key:v.key,status:'error'}:null)}/></dialog>
 </div></main>;
}
