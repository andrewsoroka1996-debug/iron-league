import PublicNavigationLink from "../../components/public/PublicNavigationLink";
import type { Metadata } from 'next';
import SiteHeader from '../../components/public/SiteHeader';
import SiteFooter from '../../components/public/SiteFooter';
import { listHistoricalEvents, historicalNames } from '../../lib/interseason-history-server';
import { listPublishedInterseason } from '../../lib/interseason-public-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const metadata: Metadata = {
  title: 'Міжсезонні турніри — Iron League',
  description: 'Міжсезонні турніри eFootball Iron League. Учасники, результати, таблиці й турнірні сітки.',
};
export default async function InterseasonPage() {
  const history = listHistoricalEvents();
  const tournaments = (await listPublishedInterseason()).filter(e=>!history.some(h=>h.slug===e.slug));
  const names = history.length ? historicalNames() : {};
  return (
    <main className="min-h-screen bg-[#030711] text-slate-50">
      <SiteHeader />
      <div className="mx-auto min-w-0 max-w-7xl space-y-4 px-3 py-5 sm:space-y-6 sm:px-6 sm:py-8">
        <header className="rounded-xl border border-white/10 bg-[#07101d] px-4 py-3 sm:rounded-2xl sm:p-6">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300 sm:text-xs">Iron League · eFootball</p>
          <h1 className="mt-1 text-2xl font-black leading-tight sm:text-4xl">Міжсезонні турніри</h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:mt-2 sm:text-sm">Поточні змагання, результати й архів турнірів.</p>
        </header>
        {tournaments.length === 0 ? (
          <section className="rounded-xl border border-white/10 bg-[#07101d] px-4 py-3 sm:p-5">
            <h2 className="text-sm font-bold sm:text-lg">Турнір готується</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">Сітка та учасники з'являться після публікації жеребкування.</p>
          </section>
        ) : (
          <section className="min-w-0 space-y-2 sm:space-y-3">
            <h2 className="text-lg font-bold sm:text-xl">Опубліковані змагання</h2>
            <div className="grid gap-2 md:grid-cols-2 sm:gap-3">
              {tournaments.map((event) => (
                <PublicNavigationLink key={event.id} href={`/interseason/${event.slug}`} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-[#07101d] p-3 transition hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold text-amber-300 sm:text-xs">{event.status === 'completed' ? 'Завершений турнір' : 'Триває'}</p>
                    <h3 className="mt-1 break-words text-base font-black group-hover:text-sky-200 sm:text-xl">{event.title}</h3>
                    <p className="mt-1 text-xs text-slate-400 sm:text-sm">{event.kind === 'double_elimination' ? 'Double Elimination' : 'Історичний турнір'} · {event.participant_count ?? '—'} учасників</p>
                    <span className="mt-2 block text-xs font-semibold text-sky-300">Дивитися сітку</span>
                  </div>
                  <span aria-hidden="true" className="shrink-0 text-lg text-sky-300">→</span>
                </PublicNavigationLink>
              ))}
            </div>
          </section>
        )}
        {history.length > 0 && (
          <section className="min-w-0 space-y-2 sm:space-y-3">
            <h2 className="text-lg font-bold sm:text-xl">Архів завершених турнірів</h2>
            <div className="grid gap-2 md:grid-cols-2 sm:gap-3">
              {history.map(event => (
                <PublicNavigationLink key={event.slug} href={`/interseason/${event.slug}`} className="group flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-[#07101d] p-3 transition hover:border-sky-400/60 focus-visible:outline-2 focus-visible:outline-sky-400 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold text-amber-300 sm:text-xs">Завершено · Архів</p>
                    <h3 className="mt-1 break-words text-base font-black group-hover:text-sky-200 sm:text-xl">{event.title}</h3>
                    <p className="mt-1 text-xs text-slate-400 sm:text-sm">{event.participants.length} учасники · {event.totals.matches} матчів</p>
                    <div className="mt-2 grid gap-1 text-xs sm:text-sm">
                      <p className="break-words text-amber-300">Чемпіон: <strong>{names[event.championId]}</strong></p>
                      <p className="break-words text-slate-300">Фіналіст: {names[event.finalistId]}</p>
                    </div>
                    <span className="mt-2 block text-xs font-bold text-sky-300">Переглянути архів</span>
                  </div>
                  <span aria-hidden="true" className="shrink-0 text-lg text-sky-300">→</span>
                </PublicNavigationLink>
              ))}
            </div>
          </section>
        )}
      </div>
      <SiteFooter />
    </main>
  );
}
