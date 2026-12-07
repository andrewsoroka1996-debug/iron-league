'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { AdminView } from '../../../lib/interseason-admin-view.mjs';
import type { ReplacementRequest, ReplacementSummary } from '../../../lib/interseason-replacement-plan.mjs';
export type ReplacementApply=(body:ReplacementRequest,password:string)=>Promise<void>;
type Candidate={id:string;nickname:string};
const field='w-full rounded-lg border border-white/15 bg-[#0b1729] p-2 text-sm text-white';
const button='rounded-lg border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-sm font-bold text-blue-200 disabled:opacity-40';
export default function InterseasonReplacementControl({view,busy,onApply}:{view:AdminView;busy:boolean;onApply:ReplacementApply}){
  const [open,setOpen]=useState(false),[directory,setDirectory]=useState<Candidate[]>([]),[old,setOld]=useState(''),[next,setNext]=useState(''),[query,setQuery]=useState(''),[reason,setReason]=useState(''),[password,setPassword]=useState('');
  const [preview,setPreview]=useState<{hash:string;plan:ReplacementSummary}|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const lock=useRef(false);
  if(view.status!=='active'||view.revision>=2147483647)return null;
  const played=new Set(view.nodes.flatMap(n=>n.matches.filter(g=>g.status==='approved').flatMap(g=>[g.player_a_id,g.player_b_id])));
  const outgoing=Object.entries(view.names).filter(([id])=>!played.has(id)).sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  const candidates=directory.filter(p=>!Object.hasOwn(view.names,p.id));
  const filtered=candidates.filter(p=>p.id===next||`${p.nickname} ${p.id}`.toLocaleLowerCase('uk').includes(query.trim().toLocaleLowerCase('uk')));
  const valid=outgoing.some(([id])=>id===old)&&candidates.some(p=>p.id===next)&&reason.trim().length>=3&&reason.trim().length<=500&&!/[\x00-\x1f\x7f]/.test(reason.trim());
  const request:ReplacementRequest={mode:'preview',slug:view.slug,expectedRevision:view.revision,command:{kind:'replace-player',outgoingId:old,incomingId:next},reason:reason.trim(),previewHash:null};
  function invalidate(){setPreview(null);setPassword('');setError('');}
  async function toggle(){
    if(busy||lock.current)return;
    invalidate();if(open){setOpen(false);return;}
    setOpen(true);setDirectory([]);setNext('');lock.current=true;setLoading(true);
    try{const response=await fetch('/api/admin/interseason-replace',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!response.ok||!Array.isArray(data.players))throw new Error(typeof data.error==='string'?data.error:'Каталог недоступний');setDirectory(data.players);}
    catch(e){setError(e instanceof Error?e.message:'Каталог недоступний');}finally{lock.current=false;setLoading(false);}
  }
  async function inspect(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||lock.current||!valid)return;lock.current=true;setLoading(true);invalidate();
    try{const response=await fetch('/api/admin/interseason-replace',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});const result=await response.json();if(!response.ok||result.success!==true||typeof result.previewHash!=='string'||!result.plan)throw new Error(typeof result.error==='string'?result.error:'Не вдалося перевірити заміну');setPreview({hash:result.previewHash,plan:result.plan});}
    catch(e){setError(e instanceof Error?e.message:'Не вдалося перевірити заміну');}finally{lock.current=false;setLoading(false);}
  }
  async function apply(){
    if(busy||lock.current||!valid||!preview||!password)return;
    if(!window.confirm(`Замінити ${view.names[old]} на ${preview.plan.newParticipant.display_name_snapshot}?`))return;
    lock.current=true;setLoading(true);const secret=password,hash=preview.hash;setPassword('');setPreview(null);
    try{await onApply({...request,mode:'apply',previewHash:hash},secret);}finally{lock.current=false;setLoading(false);}
  }
  const name=(id:string|null)=>id===next?preview?.plan.newParticipant.display_name_snapshot??id:id?view.names[id]??id:'—';
  return <section className="space-y-3 rounded-xl border border-blue-400/20 bg-[#0b1729] p-4">
    <button type="button" className={button} disabled={busy||loading} onClick={()=>void toggle()}>{open?'Закрити заміну':'Замінити учасника'}</button>
    {open&&<><p className="text-xs text-slate-300">Заміна лише до першого зіграного матчу. Автопрохід BYE не є зіграним матчем. Остаточну перевірку виконує сервер.</p>
      <form onSubmit={inspect} className="space-y-3"><fieldset disabled={busy||loading} className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs">Вибуває<select className={field} value={old} required onChange={e=>{setOld(e.target.value);invalidate();}}><option value="">Оберіть учасника</option>{outgoing.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>
        <label className="text-xs">Пошук нового гравця<input className={field} value={query} maxLength={128} onChange={e=>setQuery(e.target.value)} placeholder="Нік або ID"/></label>
        <label className="text-xs">Приєднується<select className={field} value={next} required onChange={e=>{setNext(e.target.value);invalidate();}}><option value="">Оберіть гравця поза турніром</option>{filtered.map(p=><option key={p.id} value={p.id}>{p.nickname}</option>)}</select></label>
        <label className="text-xs">Причина заміни<input className={field} value={reason} required minLength={3} maxLength={500} onChange={e=>{setReason(e.target.value);invalidate();}}/></label>
        <button type="submit" className={button} disabled={!valid||busy||loading}>Перевірити наслідки</button>
      </fieldset></form>
      {loading&&<p role="status" className="text-xs">Обробка запиту…</p>}{error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
      {preview&&<div className="space-y-2 text-sm"><p className="font-bold text-emerald-300">Заміна дозволена за версією {view.revision}. Інші підтверджені результати не змінюються.</p><p>{preview.plan.previousParticipant.display_name_snapshot} → {preview.plan.newParticipant.display_name_snapshot}. Позиція {preview.plan.seed.tieKey}, сторона {preview.plan.seed.side.toUpperCase()} зберігається.</p>
        <p>Незаповнені рахунки: {preview.plan.changedGames.length} матчів з новим учасником.</p><ul className="max-h-40 overflow-y-auto text-xs">{preview.plan.changedGames.map(g=><li key={`${g.before.tie_key}:${g.before.leg_number}`}>{g.before.tie_key}, матч {g.before.leg_number}: {name(g.before.player_a_id)} — {name(g.before.player_b_id)} → {name(g.after.player_a_id)} — {name(g.after.player_b_id)}</li>)}</ul>
        <p>Залежні протистояння: {preview.plan.changedTies.length}.</p><ul className="max-h-40 overflow-y-auto text-xs">{preview.plan.changedTies.map(t=><li key={t.tieKey}>{t.tieKey}: {name(t.beforePlayerA)} — {name(t.beforePlayerB)} → {name(t.afterPlayerA)} — {name(t.afterPlayerB)}</li>)}</ul>
        <label className="block text-xs">Пароль адміністратора<input className={field} type="password" autoComplete="off" maxLength={512} disabled={busy||loading} value={password} onChange={e=>setPassword(e.target.value)}/></label><button type="button" className={button} disabled={busy||loading||!password} onClick={()=>void apply()}>Підтвердити заміну</button>
      </div>}
    </>}
  </section>;
}
