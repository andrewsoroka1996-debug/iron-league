import "server-only";

import PublicNavigationLink from "./PublicNavigationLink";
import { listPublishedInterseason, type PublicEvent } from "../../lib/interseason-public-data";

// Navigation is always available; a live card requires an actual published event.
// An unavailable reader must not prevent rendering the rest of the homepage.
export default async function HomeInterseason() {
  let active: PublicEvent | undefined;
  if (process.env.IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED === "true") {
    try {
      active = (await listPublishedInterseason()).find(
        (event) => event.kind === "double_elimination" && event.status === "active"
      );
    } catch {
      // The generic link remains useful even if the live reader is unavailable.
    }
  }

  return (
    <section id="interseason" aria-labelledby="home-interseason-heading" className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 sm:pb-16">
      <div className="rounded-xl border border-white/10 bg-[#07101d] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-400">IRON LEAGUE</p>
            <h2 id="home-interseason-heading" className="mt-2 text-xl font-black text-white sm:text-2xl">Міжсезонні турніри</h2>
            <p className="mt-1 text-sm text-white/55">Архів змагань, результати та турнірні сітки.</p>
          </div>
          <PublicNavigationLink href="/interseason" className="inline-flex items-center gap-2 rounded-lg border border-blue-400/25 bg-blue-500/10 px-3 py-2.5 text-sm font-bold text-blue-300 transition hover:bg-blue-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400">
            Усі міжсезонні <span aria-hidden="true">→</span>
          </PublicNavigationLink>
        </div>
        {active && (
          <PublicNavigationLink href={`/interseason/${active.slug}`} className="group mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/25 bg-[#0b1729] p-3 transition hover:border-amber-400/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:p-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Триває · Double Elimination</p>
              <h3 className="mt-1 break-words text-lg font-black text-white">{active.title}</h3>
              {active.participant_count !== null && <p className="mt-1 text-xs text-white/55">{active.participant_count} учасників</p>}
            </div>
            <span className="text-sm font-semibold text-blue-300 group-hover:text-blue-200">Переглянути сітку →</span>
          </PublicNavigationLink>
        )}
      </div>
    </section>
  );
}
