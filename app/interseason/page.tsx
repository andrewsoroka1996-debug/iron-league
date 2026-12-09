import Link from 'next/link';
import type { Metadata } from 'next';
import SiteHeader from '../../components/public/SiteHeader';
import SiteFooter from '../../components/public/SiteFooter';
import { listHistoricalEvents, historicalNames } from '../../lib/interseason-history-server';
import { listPublishedInterseason } from '../../lib/interseason-public-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const metadata: Metadata = {
  title: 'Міжсезонні турніри — Iron League',
  description: 'Міжсезонні турніри eFootball Iron League. Учасники, результати й турнірна сітка Double Elimination.',
};
export default async function InterseasonPage() {
  const history = listHistoricalEvents();
  const tournaments = (await listPublishedInterseason()).filter(e=>!history.some(h=>h.slug===e.slug));
  const names = history.length ? historicalNames() : {};
  return (
    <main className="min-h-screen bg-[#030711] text-slate-50">
      <SiteHeader />
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
        <div className="rounded-3xl border border-amber-400/20 bg-gradient-to-br from-[#15233c] to-[#08111f] p-6 sm:p-10">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Iron League · eFootball</p>
          <h1 className="mt-3 text-3xl font-black sm:text-4xl">Міжсезонні турніри</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Double Elimination: дві сітки, другий шанс після першої поразки та гранд-фінал. Усі результати доступні для перегляду без авторизації.</p>
        </div>
        {tournaments.length === 0 ? (
          <section className="rounded-2xl border border-white/10 bg-[#0b1729] p-8">
            <h2 className="text-lg font-bold">Турнір готується</h2>
            <p className="mt-2 text-sm text-slate-400">Після офіційної публікації жеребкування тут з'являться учасники, матчі й повна сітка змагання.</p>
            <Link href="/" className="mt-5 inline-block text-sm font-semibold text-sky-300 hover:underline">На головну Iron League</Link>
          </section>
        ) : (
          <section className="space-y-4">
            <h2 className="text-xl font-bold">Опубліковані змагання</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {tournaments.map((event) => (
                <Link key={event.id} href={`/interseason/${event.slug}`} className="group rounded-2xl border border-white/10 bg-[#0b1729] p-6 transition hover:border-sky-400/60">
                  <p className="text-xs font-bold text-amber-300">{event.status === 'completed' ? 'Завершений турнір' : 'Триває'}</p>
                  <h3 className="mt-2 text-xl font-black group-hover:text-sky-200">{event.title}</h3>
                  <p className="mt-3 text-sm text-slate-400">{event.kind === 'double_elimination' ? 'Double Elimination' : 'Історичний турнір'} · {event.participant_count ?? '—'} учасників</p>
                  <span className="mt-5 inline-block text-sm font-semibold text-sky-300">Дивитися сітку →</span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {history.length > 0 && <section className="space-y-4"><h2 className="text-xl font-bold">Архів завершених турнірів</h2><div className="grid gap-4 md:grid-cols-2">{history.map(event=><Link key={event.slug} href={`/interseason/${event.slug}`} className="rounded-2xl border border-white/10 bg-[#0b1729] p-6 hover:border-sky-400/60"><p className="text-xs font-bold text-amber-300">Історичний турнір · Завершено</p><h3 className="mt-2 text-xl font-black">{event.title}</h3><p className="mt-3 text-sm text-slate-400">32 учасники · {event.totals.matches} матчів</p><p className="mt-3 text-amber-300">Чемпіон: {names[event.championId]}</p><p className="mt-1 text-slate-300">Фіналіст: {names[event.finalistId]}</p><p className="mt-4 text-sm font-bold text-sky-300">Переглянути архів →</p></Link>)}</div></section>}
      </div>
      <SiteFooter />
    </main>
  );
}
