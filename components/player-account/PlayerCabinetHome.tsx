import Link from 'next/link';
import PublicDiscordSignOut from './PublicDiscordSignOut';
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
export default function PlayerCabinetHome({ nickname, profileHref, interseason }: {
  nickname: string; profileHref: string; interseason: CabinetInterseason;
}) {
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
