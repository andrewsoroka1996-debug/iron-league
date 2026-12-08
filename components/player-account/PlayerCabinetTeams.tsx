import Link from 'next/link';
import { calendarProgress } from '../../lib/player-cabinet-progress.mjs';
import PlayerCabinetProgress from './PlayerCabinetProgress';
import type { CabinetTeams, CoopGame } from '../../lib/player-cabinet-teams.mjs';
const statusLabels: Record<CoopGame['status'],string>={scheduled:'Заплановано',finished:'Підтверджено',closed_unplayed:'Закрито без гри',other:'Інший статус'};
export default function PlayerCabinetTeams({teams,season}:{teams:CabinetTeams;season:number}) {
  const {coop,association}=teams;
  return <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
    <h2 className="text-xl font-bold">Мої командні змагання · Сезон {season}</h2>
    <article className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-4">
      <h3 className="font-bold">Iron Co-op Cup</h3>
      {coop.kind==='not-ready'&&<p className="text-sm text-white/70">Джерело ще не підключено.</p>}
      {coop.kind==='unavailable'&&<p role="status" className="text-sm text-amber-200">Не вдалося перевірити склад і матчі Co-op.</p>}
      {coop.kind==='ready'&&(coop.membership===null?<p className="text-sm text-white/70">Підтвердженої поточної команди немає.</p>:<>
        <p className="text-lg font-bold text-blue-200">{coop.membership.teamName}</p>
        <p className="text-sm">Напарник: {coop.membership.partnerName??'Ще не призначено'}</p>
        {!coop.membership.partnerId&&<p className="text-sm text-amber-200">Склад команди неповний.</p>}
        <p className="text-xs text-white/70">Матчі поточної команди, а не підтвердження особистої участі. Результати попереднього складу не зараховуються автоматично до персональних показників.</p>
        <p className="text-sm font-semibold">Прогрес поточної команди (не особистий)</p>
        <PlayerCabinetProgress progress={calendarProgress(coop.games)} />
        <p className="text-xs text-white/70">Лише сформовані матчі команди, не прогрес усього турніру.</p>
        {coop.games.length>0&&<div className="space-y-2">
          {[...coop.games].sort((a,b)=>Number(b.status==='scheduled')-Number(a.status==='scheduled')||a.key.localeCompare(b.key)).map(g=><div key={g.key} className="rounded-lg bg-[#14243a] p-3 text-sm">
            <p className="font-semibold">{g.opponentName}</p>
            <p className="text-xs text-white/70">{[g.stage,g.round!==null?`Пара ${g.round}`:null,g.isTiebreak?'Вирішальна гра':g.leg!==null?`Матч ${g.leg}`:null,g.home?'Вдома':'На виїзді'].filter(Boolean).join(' · ')}</p>
            <p>{statusLabels[g.status]}{g.status==='finished'?` · ${g.goalsFor} : ${g.goalsAgainst}`:''}</p>
          </div>)}
        </div>}
      </>)}
      <Link href={`/tournaments/coop-cup?season=${season}`} className="inline-flex text-sm font-semibold text-blue-300">Переглянути турнір →</Link>
    </article>
    <article className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-4">
      <h3 className="font-bold">Асоціації</h3>
      {association.kind==='not-ready'&&<p className="text-sm text-white/70">Джерело ще не підключено.</p>}
      {association.kind==='unavailable'&&<p role="status" className="text-sm text-amber-200">Не вдалося перевірити членство в асоціації.</p>}
      {association.kind==='ready'&&(association.membership===null?<p className="text-sm text-white/70">Зафіксованого рангу поки немає.</p>:<>
        <p className="text-sm">Зафіксований ранг: R{association.membership.rank}</p>
        {association.membership.associationName===null?<p className="text-sm text-white/70">Асоціацію ще не призначено.</p>:<>
          <p className="text-lg font-bold text-blue-200">{association.membership.associationName}</p>
          <p className="text-sm">Ліга асоціацій — поточний склад.</p>
          <p className="text-sm">Кубок асоціацій — належність до складу; фактичні особисті пари дивіться у «Мої матчі».</p>
        </>}
      </>)}
      <Link href={`/tournaments/associations?season=${season}`} className="inline-flex text-sm font-semibold text-blue-300">Переглянути змагання →</Link>
    </article>
  </section>;
}
