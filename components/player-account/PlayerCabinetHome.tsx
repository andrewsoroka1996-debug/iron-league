import Link from 'next/link';
import PublicDiscordSignOut from './PublicDiscordSignOut';
import PlayerCabinetMatches from './PlayerCabinetMatches';
import PlayerCabinetTeams from './PlayerCabinetTeams';
import PlayerCabinetEvents from './PlayerCabinetEvents';
import PlayerCabinetImages from './PlayerCabinetImages';
import type { CabinetImages } from '../../lib/player-cabinet-images.mjs';
import { cabinetEventDigest } from '../../lib/player-cabinet-events.mjs';
import type { CabinetTeams } from '../../lib/player-cabinet-teams.mjs';
import { combineCabinetGames, type CabinetSeason } from '../../lib/player-cabinet-season.mjs';
import type { CabinetInterseason, CabinetEvent } from '../../lib/player-cabinet-interseason.mjs';

function tieLabel(tie: CabinetEvent['currentTies'][number]): string {
  if (tie.bracket === 'G') return tie.round === 2 ? 'Повторний гранд-фінал' : 'Гранд-фінал';
  if (tie.bracket === 'U' && tie.round === 6) return 'Фінал верхньої сітки';
  if (tie.bracket === 'L' && tie.round === 10) return 'Фінал нижньої сітки';
  return `${tie.bracket === 'U' ? 'Верхня' : 'Нижня'} сітка · Раунд ${tie.round}`;
}

const stateLabels: Record<CabinetEvent['state'], string> = {
  champion: 'Переможець', finalist: 'Фіналіст', eliminated: 'Участь завершено',
  playing: 'Є заплановані матчі', waiting: 'Очікується визначення пари',
};

/** Initial read-only workspace; no placeholder actions or simulated results. */
export default function PlayerCabinetHome({ nickname, profileHref, interseason, seasonal, teams, playerId, images }: {
  nickname: string; profileHref: string; interseason: CabinetInterseason; seasonal: CabinetSeason; teams: CabinetTeams; playerId:string; images:CabinetImages;
}) {
  const games = combineCabinetGames(seasonal,interseason);
  const digest = cabinetEventDigest(games,Date.now());
  return (
    <main className="min-h-screen bg-[#030711] px-4 py-8 text-white">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-blue-300">Особистий кабінет · Огляд</p>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">{nickname}</h1>
            <p className="mt-1 text-sm text-emerald-300">Профіль підтверджено</p>
            <Link href={profileHref} className="mt-3 inline-flex text-sm font-semibold text-blue-300 hover:text-blue-200">Мій публічний профіль →</Link>
          </div>
          <PublicDiscordSignOut />
        </header>
        <PlayerCabinetImages key={playerId} playerId={playerId} images={images} />
        <PlayerCabinetEvents digest={digest} partial={seasonal.kind !== 'ready' || interseason.kind !== 'ready'} />
        <section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
          <h2 className="text-xl font-bold">Мої сезонні змагання · Сезон {seasonal.season}</h2>
          {seasonal.kind === 'not-ready' && <p className="text-sm text-white/70">Сезонні дані ще не підключено.</p>}
          {seasonal.kind === 'unavailable' && <p role="status" className="text-sm text-amber-200">Не вдалося завантажити повний список особистих сезонних матчів.</p>}
          {seasonal.kind === 'ready' && (seasonal.games.length === 0 ? <p className="text-sm text-white/70">Особистих матчів у календарі поки немає.</p> :
            [...new Map(seasonal.games.map(g=>[g.competitionKey,g.competitionLabel])).entries()].map(([key,label])=>{
              const own=seasonal.games.filter(g=>g.competitionKey===key);
              return <article key={key} className="rounded-lg border border-white/10 p-3"><h3 className="font-bold">{label}</h3><p className="text-sm text-white/70">Підтверджено: {own.filter(g=>g.status==='finished').length}/{own.length} · Заплановано: {own.filter(g=>g.status==='scheduled').length} · Закрито без гри: {own.filter(g=>g.status==='closed_unplayed').length}</p></article>;
            }))}
          <p className="text-xs text-white/60">Показано лише змагання, де вже є особисті матчі. Командна участь показана окремо. Майбутні особисті змагання без підтверджених пар тут не відображаються.</p>
        </section>
        <PlayerCabinetTeams teams={teams} season={seasonal.season} />
        {(seasonal.kind === 'ready' || interseason.kind === 'ready') && <PlayerCabinetMatches games={games} partial={seasonal.kind !== 'ready' || interseason.kind !== 'ready'} />}
        <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
          <h2 className="text-xl font-bold">Мої міжсезонні турніри</h2>
          {interseason.kind === 'not-ready' && <p className="text-sm text-white/70">Міжсезонні дані ще не підключено до кабінету.</p>}
          {interseason.kind === 'unavailable' && <p role="status" className="text-sm text-amber-200">Не вдалося завантажити актуальні турніри. Оновіть сторінку пізніше.</p>}
          {interseason.kind === 'ready' && (interseason.events.length === 0 ? (
            <p className="text-sm text-white/70">Немає підтвердженої участі в опублікованих турнірах Double Elimination.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {interseason.events.map(event => (
                <article key={event.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
                  <p className="text-xs text-blue-200">{event.eventStatus === 'active' ? 'Триває' : 'Завершено'}</p>
                  <h3 className="mt-1 font-bold">{event.title}</h3>
                  <p className="mt-2 text-sm text-white/80">{stateLabels[event.state]}</p>
                  {(event.state === 'playing' || event.state === 'waiting') && event.currentTies.map(tie => (
                    <p key={tie.tieKey} className="mt-1 text-sm text-blue-200">{tieLabel(tie)}{tie.status === 'waiting' ? ' · Очікується пара' : ''}</p>
                  ))}
                  <p className="mt-2 text-sm text-white/70">Матчів заплановано: {event.scheduled} · Підтверджено: {event.approved}</p>
                  <Link href={`/interseason/${encodeURIComponent(event.slug)}`} className="mt-3 inline-flex text-sm font-semibold text-blue-300 hover:text-blue-200">Переглянути турнір →</Link>
                </article>
              ))}
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
