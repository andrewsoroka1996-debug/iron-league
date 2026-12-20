import Link from 'next/link';
import type { ReactNode } from 'react';
import PublicDiscordSignOut from './PublicDiscordSignOut';
import PlayerCabinetMatches from './PlayerCabinetMatches';
import UniversalCabinetRequests from './UniversalCabinetRequests';
import PlayerCabinetTeams from './PlayerCabinetTeams';
import PlayerCabinetEvents from './PlayerCabinetEvents';
import PlayerCabinetImages from './PlayerCabinetImages';
import PlayerCabinetProgress from './PlayerCabinetProgress';
import PlayerCabinetWorkspace from './PlayerCabinetWorkspace';
import {HistoricalOverview,HistoryTabs,HistoricalTournaments} from './PlayerCabinetHistory';
import type {CabinetHistory} from '../../lib/player-cabinet-history.mjs';
import {PlayerResultHistoryV2} from './PlayerResultV2';
import { calendarProgress, competitionProgress } from '../../lib/player-cabinet-progress.mjs';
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


function InterseasonCards({items}:{items:CabinetEvent[]}) {
  return <div className="grid gap-3 md:grid-cols-2">
              {items.map(event => (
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
  </div>;
}

/** Owner-verified workspace; reuse loaded data, real actions and existing feature gates. */
export default function PlayerCabinetHome({ nickname, profileHref, interseason, seasonal, teams, playerId, images, history, preview=false, resultsEnabled=false, interseasonSubmissionEnabled=false, universalSubmissionsEnabled=false, resultEmblems, erasureSettings }: {
  nickname: string; profileHref: string; interseason: CabinetInterseason; seasonal: CabinetSeason; teams: CabinetTeams; playerId:string; images:CabinetImages; history?:CabinetHistory; preview?:boolean; resultsEnabled?:boolean; interseasonSubmissionEnabled?:boolean; universalSubmissionsEnabled?:boolean; resultEmblems?:Readonly<Record<string,string>>; erasureSettings?:ReactNode;
}) {
  // A visual preview cannot mount any private actions even if a caller passes a true flag.
  if(preview){resultsEnabled=false;interseasonSubmissionEnabled=false;universalSubmissionsEnabled=false;}
  const games = combineCabinetGames(seasonal,interseason);
  const digest = cabinetEventDigest(games,Date.now());
  const progress=calendarProgress(games);
  const competitions=competitionProgress(games);
  const hasGames=seasonal.kind === 'ready' || interseason.kind === 'ready';
  const partial=seasonal.kind !== 'ready' || interseason.kind !== 'ready';
  const unavailable=<section className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><p role="status" className="text-sm text-amber-200">Дані особистих матчів ще не підключено або вони тимчасово недоступні.</p></section>;
  const currentMatches=hasGames?<PlayerCabinetMatches games={games} partial={seasonal.kind !== 'ready' || interseason.kind !== 'ready'} resultPlayerId={resultsEnabled?playerId:undefined} ownerPlayerId={playerId} nickname={nickname} interseasonSubmissionEnabled={interseasonSubmissionEnabled} resultEmblems={resultEmblems} />:unavailable;
  const matchesPanel=history?<HistoryTabs history={history} current={games} currentPartial={partial&&!preview} preferHistory={preview||(hasGames&&games.length===0)}>{currentMatches}</HistoryTabs>:currentMatches;
  const legacyHistory=resultsEnabled?<><PlayerResultHistoryV2 playerId={playerId}/></>:<section className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5"><h3 className="text-lg font-bold">Мої заявки та історія версій</h3><p className="mt-2 text-sm text-slate-300">{preview?'У локальному перегляді приватні заявки не завантажуються.':'Подання результатів наразі недоступне.'}</p></section>;
  const currentResults=<>
    <section className="space-y-2 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5">
      <h3 className="text-xl font-black">Подання результатів</h3>
      <p className="text-sm text-slate-300">Тут зберігаються ваші заявки, їхні статуси, рішення адміністрації та історія повторних подань.</p>
      <p className="text-sm text-slate-300">Усі офіційні рахунки, включно з внесеними адміністрацією, доступні в розділі «Мої матчі».</p>
      <a href="#cabinet-section-matches" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-300">Перейти до моїх матчів →</a>
    </section>
    {universalSubmissionsEnabled?<UniversalCabinetRequests mode="history" playerId={playerId} legacy={legacyHistory}/>:legacyHistory}
  </>;
  const emblemUrl=images.kind==='ready'?images.slots.find(s=>s.slot==='emblem')?.url:null;
  const activeEvents=interseason.kind==='ready'?interseason.events.filter(event=>event.eventStatus==='active'):[];
  const completedEvents=interseason.kind==='ready'?interseason.events.filter(event=>event.eventStatus==='completed'):[];
  return <PlayerCabinetWorkspace nickname={nickname} profileHref={profileHref} emblemUrl={emblemUrl} preview={preview} panels={{
    overview:<>
      {history&&<HistoricalOverview history={history} current={games} partial={partial} profileHref={profileHref}/>}
      {history&&<h3 className="px-1 text-sm font-bold text-slate-300">Поточний календар</h3>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[
          {label:'Заплановано',value:progress.scheduled,color:'text-blue-200'},
          {label:'Зіграно',value:progress.played,color:'text-emerald-300'},
          {label:'Закрито без гри',value:progress.closed,color:'text-slate-200'},
          {label:'Прогрес',value:progress.percent===null?'—':`${progress.percent.toLocaleString('uk-UA')}%`,color:'text-blue-200'},
        ].map(card=><article key={card.label} className="min-w-0 rounded-xl border border-blue-400/15 bg-[#0a1a2b] p-3 sm:p-4"><h3 className="text-xs font-semibold text-slate-300">{card.label}</h3><p className={`mt-2 break-words text-2xl font-black tabular-nums ${card.color}`}>{hasGames?card.value:'—'}</p></article>)}
      </div>
      {partial&&<p role="status" className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200">{hasGames?'Частина джерел недоступна. Показники лише за завантаженими матчами.':'Дані особистих матчів недоступні або ще не підключені.'}</p>}
      <section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5">
        <h3 className="text-lg font-bold">Прогрес календаря</h3>
        {hasGames?<PlayerCabinetProgress progress={progress}/>:<p className="text-sm text-white/70">Немає доступних даних для розрахунку.</p>}
        <p className="text-xs text-white/60">Лише сформовані особисті матчі. Закриття без гри не зараховується як зіграний матч. Відсоток не означає завершення турніру.</p>
        <a href="#cabinet-section-matches" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-300">Переглянути мої матчі →</a>
      </section>
      <PlayerCabinetEvents digest={digest} partial={seasonal.kind !== 'ready' || interseason.kind !== 'ready'} />
      <section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5">
        <h3 className="text-lg font-bold">Мої змагання</h3>
        {competitions.length>0?<div className="grid gap-2 sm:grid-cols-2">{competitions.map(c=><article key={c.key} className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-3"><p className="text-xs font-semibold text-amber-200">{c.season===null?'Міжсезоння':`Сезон ${c.season}`}</p><h4 className="mt-1 break-words font-bold">{c.label}</h4><p className="mt-1 text-xs text-white/70">Підтверджено: {c.progress.played} · Заплановано: {c.progress.scheduled}</p></article>)}</div>:<p className="text-sm text-white/70">{hasGames?'У завантажених джерелах немає особистих змагань із сформованими матчами.':'Дані особистих змагань недоступні.'}</p>}
        <a href="#cabinet-section-tournaments" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-300">Усі мої турніри та командні змагання →</a>
      </section>
    </>,
    matches:universalSubmissionsEnabled?<UniversalCabinetRequests mode="matches" playerId={playerId} legacy={matchesPanel}/>:matchesPanel,
    tournaments:<>
        <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">
          <h2 className="text-xl font-bold">Поточні міжсезонні турніри</h2>
          {interseason.kind === 'not-ready' && <p className="text-sm text-white/70">Міжсезонні дані ще не підключено до кабінету.</p>}
          {interseason.kind === 'unavailable' && <p role="status" className="text-sm text-amber-200">Не вдалося завантажити актуальні турніри. Оновіть сторінку пізніше.</p>}
          {interseason.kind === 'ready' && (activeEvents.length===0?<p className="text-sm text-white/70">Немає підтвердженої участі в поточних міжсезонних турнірах.</p>:InterseasonCards({items:activeEvents}))}
        </section>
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
        {completedEvents.length>0&&<section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><h2 className="text-xl font-bold">Завершені міжсезонні турніри</h2>{InterseasonCards({items:completedEvents})}</section>}
        {history&&<HistoricalTournaments history={history}/>}
    </>,
    results:currentResults,
    profile:<>
      <section className="space-y-2 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><h3 className="text-lg font-bold">{nickname}</h3><p className="text-sm text-emerald-300">{preview?'Локальний перегляд':'Профіль підтверджено'}</p><Link href={profileHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-300">Відкрити публічний профіль →</Link></section>
      {preview?<section className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5 text-sm text-white/70">У локальному перегляді редагування зображень недоступне.</section>:images.kind==='not-ready'?<section className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><p className="text-sm text-white/70">Редагування емблеми, ігрового профілю та основного складу ще не підключено.</p></section>:<PlayerCabinetImages key={playerId} playerId={playerId} images={images} />}
    </>,
    settings:<><section className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><h3 className="text-lg font-bold">Стан акаунта</h3><p className="text-sm text-emerald-300">{preview?'Локальний перегляд без авторизації.':'Discord і прив’язку профілю підтверджено.'}</p><p className="text-sm text-white/70">{preview?'Профіль для перегляду:':'Підтверджений профіль:'} {nickname}</p>{!preview&&<PublicDiscordSignOut />}</section>{!preview&&erasureSettings}</>,
  }}/>;
}
