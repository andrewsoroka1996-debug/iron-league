import PublicNavigationLink from "./public/PublicNavigationLink";
import type { InterseasonStats } from '../lib/player-interseason-stats.mjs';

export default function PlayerInterseasonStats({data}:{data:InterseasonStats}) {
  if (data.kind === 'not-ready' || (data.kind === 'ready' && data.tournaments === 0)) return null;
  const stats = data.kind === 'ready' ? data.stats : null;
  return <section id="player-interseason-stats" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-4 sm:px-6 sm:py-8">
    <div className="rounded-2xl border border-blue-400/20 bg-[#07101d] p-4 sm:p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-blue-300">Кар'єра Iron League</p>
      <h2 className="mt-2 text-xl font-black text-white sm:text-2xl">Міжсезонні турніри</h2>
      {data.kind !== 'ready' || !stats ? <p className="mt-3 text-sm text-white/60">Міжсезонна статистика тимчасово недоступна.</p> : <>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {([{label:'Чемпіон',value:data.champions,tone:'text-amber-300'},{label:'Фіналіст',value:data.finalists,tone:'text-slate-200'}]).map(a=><div key={a.label} className="rounded-xl border border-white/10 bg-white/[0.035] p-3"><p className="text-sm text-white/60">{a.label}</p><p className={`mt-1 text-2xl font-black ${a.tone}`}>{a.value}</p></div>)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ['Турнірів',data.tournaments],['Матчів',stats.matches],['Перемог',stats.wins],['Нічиїх',stats.draws],['Поразок',stats.losses],
            ['Перемог, %',stats.matches ? `${Math.round(stats.wins/stats.matches*100)}%` : '—'],['Забито',stats.goalsFor],['Пропущено',stats.goalsAgainst],['Різниця',stats.goalDifference>0?`+${stats.goalDifference}`:stats.goalDifference],
          ].map(([label,value])=><div key={label} className="min-w-0 rounded-xl border border-white/10 bg-[#111e2e] p-3"><p className="text-xs text-white/55">{label}</p><p className="mt-1 text-xl font-black tabular-nums text-white">{value}</p></div>)}
        </div>
        {stats.matches>0 && <div className="mt-4 flex h-2 overflow-hidden rounded-full" role="img" aria-label={`${stats.wins} перемог, ${stats.draws} нічиїх, ${stats.losses} поразок`}>
          <div className="bg-emerald-500" style={{width:`${stats.wins/stats.matches*100}%`}}/><div className="bg-slate-400" style={{width:`${stats.draws/stats.matches*100}%`}}/><div className="bg-rose-500" style={{width:`${stats.losses/stats.matches*100}%`}}/>
        </div>}
        {data.awards.length>0 && <ul className="mt-4 space-y-2">{data.awards.map(a=><li key={a.slug} className="rounded-lg border border-white/10 p-3 text-sm"><PublicNavigationLink prefetch={false} className="break-words font-bold text-blue-200 hover:underline" href={`/interseason/${a.slug}`}>{a.title}</PublicNavigationLink><span className={a.award==='champion'?'ml-2 text-amber-300':'ml-2 text-slate-200'}>{a.award==='champion'?'Чемпіон':'Фіналіст'}</span></li>)}</ul>}
        <p className="mt-3 text-xs text-white/50">Лише офіційно підтверджені ігри. Кожна гра серії враховується окремо; BYE не є матчем.</p>
      </>}
    </div>
  </section>;
}
