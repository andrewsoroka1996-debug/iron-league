'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { AdminView } from '../../../lib/interseason-admin-view.mjs';
import type { InterseasonGame } from '../../../lib/interseason-result-plan.mjs';
import type { RevertPlan, RevertRequest } from '../../../lib/interseason-revert-plan.mjs';
export type RevertApply = (body:RevertRequest,password:string)=>Promise<void>;
const control='w-full rounded-lg border border-white/15 bg-[#0b1729] p-2 text-sm text-white';
const button='rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm font-bold text-red-200 disabled:opacity-40';
export default function InterseasonRevertControl({view,game,busy,onApply}:{view:AdminView;game:InterseasonGame;busy:boolean;onApply:RevertApply}) {
  const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[password,setPassword]=useState('');
  const [preview,setPreview]=useState<{hash:string;plan:RevertPlan}|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const lock=useRef(false);
  if(view.status!=='active'||view.revision>=2147483647||game.status!=='approved'||game.goals_a===null||game.goals_b===null)return null;
  const request:RevertRequest={mode:'preview',slug:view.slug,expectedRevision:view.revision,reason:reason.trim(),previewHash:null,command:{kind:'revert-game',tieKey:game.tie_key,legNumber:game.leg_number,playerA:game.player_a_id,playerB:game.player_b_id,goalsA:game.goals_a,goalsB:game.goals_b}};
  const valid=reason.trim().length>=3&&reason.trim().length<=500&&!/[\x00-\x1f\x7f]/.test(reason.trim());
  async function inspect(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||lock.current||!valid)return;
    lock.current=true;setLoading(true);setPreview(null);setError('');setPassword('');
    try{
      const response=await fetch('/api/admin/interseason-revert',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
      const result=await response.json();
      if(!response.ok||result.success!==true||typeof result.previewHash!=='string'||!result.plan)throw new Error(typeof result.error==='string'?result.error:'Не вдалося перевірити скасування');
      setPreview({hash:result.previewHash,plan:result.plan});
    }catch(e){setError(e instanceof Error?e.message:'Не вдалося перевірити скасування');}
    finally{lock.current=false;setLoading(false);}
  }
  async function apply(){
    if(busy||lock.current||!preview||!password||!valid)return;
    if(!window.confirm(`Скасувати підтверджений результат ${game.tie_key}, матч ${game.leg_number}?`))return;
    lock.current=true;setLoading(true);const secret=password;setPassword('');const hash=preview.hash;setPreview(null);
    try{await onApply({...request,mode:'apply',previewHash:hash},secret);}
    finally{lock.current=false;setLoading(false);}
  }
  const name=(id:string|null)=>id?view.names[id]??id:'—';
  const status:Record<string,string>={ready:'доступне','in-progress':'частково зіграно',complete:'завершено',waiting:'очікує суперників',bye:'автопрохід',empty:'без матчу','tie-break-required':'потрібне рішення',conditional:'за потреби','not-needed':'не проводиться'};
  return <div className="space-y-2 border-t border-white/10 pt-2">
    <button type="button" disabled={busy||loading} className={button} onClick={()=>{setOpen(!open);setPreview(null);setPassword('');setError('');}}> {open?'Закрити скасування':'Скасувати результат'}</button>
    {open&&<div className="space-y-3 rounded-lg border border-red-400/20 p-3">
      <form onSubmit={inspect} className="space-y-2"><label className="block text-xs text-slate-300">Причина скасування<input className={control} required minLength={3} maxLength={500} disabled={busy||loading} value={reason} onChange={e=>{setReason(e.target.value);setPreview(null);setPassword('');setError('');}}/></label><button className={button} disabled={busy||loading||!valid} type="submit">Перевірити наслідки</button></form>
      {loading&&<p role="status" className="text-xs">Обробка запиту…</p>}{error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
      {preview&&<div className="space-y-2 text-xs text-slate-200"><p className="font-bold text-emerald-300">Скасування дозволено за поточним станом (версія {view.revision}).</p><p>Рахунок {game.goals_a}:{game.goals_b} буде очищено. Інші підтверджені результати залишаться без змін.</p>
        {preview.plan.previousTieBreakWinner&&<p>Попереднє рішення за регламентом буде скинуто: {name(preview.plan.previousTieBreakWinner)}.</p>}
        <p>Залежні незіграні матчі, які буде прибрано: {preview.plan.removedGames.length}.</p>
        {preview.plan.removedGames.length>0&&<ul className="max-h-40 list-disc overflow-y-auto pl-4">{preview.plan.removedGames.map(g=><li key={`${g.tie_key}:${g.leg_number}`}>{g.tie_key}, матч {g.leg_number}: {name(g.player_a_id)} — {name(g.player_b_id)}</li>)}</ul>}
        <p className="font-bold">Зміни протистоянь ({preview.plan.changedTies.length})</p><ul className="max-h-60 space-y-2 overflow-y-auto">{preview.plan.changedTies.map(t=><li className="border-b border-white/10 pb-1" key={t.tieKey}><b>{t.tieKey}</b>: {status[t.beforeStatus]??t.beforeStatus} → {status[t.afterStatus]??t.afterStatus}<br/>{name(t.beforePlayerA)} — {name(t.beforePlayerB)} → {name(t.afterPlayerA)} — {name(t.afterPlayerB)}<br/>Сумарно: {t.beforeAggregate.map(v=>v??'–').join(':')} → {t.afterAggregate.map(v=>v??'–').join(':')}{t.beforeWinner!==t.afterWinner&&<><br/>Переможець: {name(t.beforeWinner)} → {name(t.afterWinner)}</>}</li>)}</ul>
        <label className="block">Пароль адміністратора<input className={control} type="password" autoComplete="off" maxLength={512} disabled={busy||loading} value={password} onChange={e=>setPassword(e.target.value)}/></label><button type="button" className={button} disabled={busy||loading||!password} onClick={()=>void apply()}>Підтвердити скасування</button>
      </div>}
    </div>}
  </div>;
}
