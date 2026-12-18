'use client';
import {useRef,useState} from 'react';
import type {ApprovalPreview,EvidencePolicy,Reason,Submission} from '../../lib/universal-requests.mjs';
import {button,field,panel,Paging,SubmissionText,EvidenceButton,reasons,universalRequest} from '../../components/account-ui/UniversalRequestUI';
type Tournament={id:string;title:string;status:string};
type Page={items:Submission[];more:boolean};
export default function OrganizationRequestsPanel({orgId,tournaments}:{orgId:string;tournaments:Tournament[]}){
 const [tournamentId,setTournamentId]=useState(''),[filter,setFilter]=useState<'pending'|'history'>('pending'),[page,setPage]=useState(0),[data,setData]=useState<Page|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[policy,setPolicy]=useState<EvidencePolicy|null>(null),[preview,setPreview]=useState<{id:string;value:ApprovalPreview}|null>(null),[reject,setReject]=useState(''),[reason,setReason]=useState<Reason>('wrong_score');
 const lock=useRef(false);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Не вдалося підтвердити дію');setPreview(null);setData(null);}finally{setBusy(false);lock.current=false;}}
 async function load(p:number){const r=await universalRequest<Page>({op:'queue',orgId,page:p,tournamentId:tournamentId||null,filter});setData(r);setPage(p);setPreview(null);setReject('');}
 function reset(){setData(null);setPolicy(null);setPreview(null);setReject('');setPage(0);}
 return <section className={panel}><h2 className="text-lg font-bold">Заявки на результати</h2>
 <div className="grid gap-2 sm:grid-cols-2"><label>Турнір<select className={field} disabled={busy} value={tournamentId} onChange={e=>{setTournamentId(e.target.value);reset();}}><option value="">Усі турніри</option>{tournaments.filter(t=>['published','completed'].includes(t.status)).map(t=><option value={t.id} key={t.id}>{t.title}</option>)}</select></label><label>Статус<select className={field} disabled={busy} value={filter} onChange={e=>{setFilter(e.target.value as 'pending'|'history');reset();}}><option value="pending">Очікують перевірки</option><option value="history">Історія</option></select></label></div>
 <div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(()=>load(data?page:0))}>{data?'Оновити':'Показати заявки'}</button>
 {tournamentId&&<button className={button} disabled={busy} onClick={()=>void run(async()=>setPolicy(await universalRequest<EvidencePolicy>({op:'policy_read',orgId,tournamentId})))}>Вимога скріншота</button>}</div>
 {policy&&<div className="rounded-lg border border-white/20 p-3"><p className="text-sm">Скріншот: {policy.required?'обов’язковий':'необов’язковий'}. Зміна діє на нові заявки.</p>
 <button className={button} disabled={busy||policy.status!=='published'} onClick={()=>void run(async()=>{if(!confirm('Змінити вимогу скріншота для нових заявок?'))return;setPolicy(await universalRequest<EvidencePolicy>({op:'policy_set',orgId,tournamentId,revision:policy.revision,required:!policy.required}));setPreview(null);setNotice('Налаштування збережено.');})}>{policy.required?'Зробити необов’язковим':'Зробити обов’язковим'}</button></div>}
 {error&&<p role="alert" className="text-red-300">{error}</p>}{notice&&<p role="status" className="text-green-300">{notice}</p>}
 {data&&data.items.length===0&&<p className="text-slate-300 text-sm">Заявок за цим фільтром немає.</p>}
 {data?.items.map(item=><article key={item.id} className="space-y-2 rounded-lg border border-white/10 p-3"><SubmissionText item={item}/>
 <p className="text-sm text-slate-300">Подав: {item.authorPlayer===item.playerA?item.nameA:item.nameB}</p>
 {item.evidenceAvailable?<EvidenceButton command={{op:'admin_evidence',orgId,id:item.id}}/>:<p className="text-sm text-slate-300">{item.hadEvidence?'Скріншот недоступний':'Без скріншота'}</p>}
 {item.state==='pending'&&<><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(async()=>{setReject('');setPreview({id:item.id,value:await universalRequest<ApprovalPreview>({op:'preview',orgId,id:item.id})});})}>Перевірити та підтвердити</button><button className="min-h-10 rounded-lg border border-red-400/50 px-3 py-2 text-red-200" disabled={busy} onClick={()=>{setReject(item.id);setPreview(null);}}>Відхилити</button></div>
 {preview?.id===item.id&&<div className="space-y-2 rounded-lg border border-amber-400/50 p-3"><p>Після підтвердження рахунок стане офіційним. Змінені протистояння: {preview.value.changes.length}.</p><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(async()=>{const result=await universalRequest<{state:string}>({op:'approve',orgId,id:item.id,revision:preview.value.revision,stageRevision:preview.value.stageRevision});if(result.state!=='approved')throw new Error('Підтвердження не встановлено');await load(page);setNotice('Результат підтверджено.');})}>Підтвердити результат</button><button className={button} disabled={busy} onClick={()=>setPreview(null)}>Скасувати</button></div></div>}
 {reject===item.id&&<div className="space-y-2"><label>Причина<select className={field} value={reason} onChange={e=>setReason(e.target.value as Reason)}>{Object.entries(reasons).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button className={button} disabled={busy} onClick={()=>void run(async()=>{if(!confirm('Відхилити цю версію заявки?'))return;await universalRequest({op:'reject',orgId,id:item.id,reason});await load(page);setNotice('Заявку відхилено.');})}>Відхилити заявку</button></div>}</>}
 </article>)}
 {data&&<Paging page={page} more={data.more} busy={busy} onPage={p=>void run(()=>load(p))}/>}
 </section>;
}
