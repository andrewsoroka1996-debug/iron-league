import type { CabinetEventDigest } from '../../lib/player-cabinet-events.mjs';
const date = new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
/** No unread state, fake timestamps, browser polling or independent event storage. */
export default function PlayerCabinetEvents({digest,partial}:{digest:CabinetEventDigest;partial:boolean}) {
  if (!digest.current.length && !digest.recent.length) return null;
  return <section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4" aria-label="Центр подій">
    <h2 className="font-bold">Центр подій</h2>
    {partial&&<p className="text-xs text-amber-200">Показано лише доступні джерела.</p>}
    {digest.current.length>0&&<div className="space-y-2">
      <h3 className="text-sm font-semibold text-blue-200">Доступні кубкові пари</h3>
      {digest.current.map(item=><div key={item.key} className="rounded-lg border border-white/10 p-2 text-sm">
        <strong>{item.opponent}</strong><p className="text-xs text-white/70">{item.label}{item.stage?` · ${item.stage}`:''} · Залишилося матчів: {item.remaining}</p>
      </div>)}
      {digest.currentTotal>digest.current.length&&<p className="text-xs text-white/70">Ще пар: {digest.currentTotal-digest.current.length}</p>}
    </div>}
    {digest.recent.length>0&&<div className="space-y-2">
      <h3 className="text-sm font-semibold text-emerald-200">Останні результати · 7 днів</h3>
      {digest.recent.map(item=><div key={item.key} className="flex flex-wrap items-start justify-between gap-2 text-sm">
        <span>{item.label} · Підтверджено: {item.count}</span><time className="text-xs text-white/70" dateTime={new Date(item.at).toISOString()}>{date.format(item.at)}</time>
      </div>)}
      {digest.recentTotal>digest.recent.length&&<p className="text-xs text-white/70">Інші змагання: {digest.recentTotal-digest.recent.length}</p>}
      <p className="text-xs text-white/60">За збереженим часом внесення офіційного результату.</p>
    </div>}
    <a href="#cabinet-section-matches" className="inline-flex text-sm font-semibold text-blue-300">Мої матчі →</a>
  </section>;
}
