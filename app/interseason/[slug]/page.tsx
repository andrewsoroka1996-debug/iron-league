import PublicNavigationLink from "../../../components/public/PublicNavigationLink";
import type { MatchEvidenceEntry } from '../../../components/PublicMatchEvidence';
import InterseasonDoubleEliminationBracket from '../../../components/InterseasonDoubleEliminationBracket';
import { getPlayerEmblemUrls } from '../../../lib/player-emblem-urls';
import { publicResultEvidenceEnabled, interseasonEvidenceCard } from '../../../lib/public-result-evidence.mjs';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import SiteHeader from '../../../components/public/SiteHeader';
import SiteFooter from '../../../components/public/SiteFooter';
import { getHistoricalEvent, historicalNames } from '../../../lib/interseason-history-server';
import HistoricalInterseason from '../../../components/HistoricalInterseason';
import { getPublishedInterseason } from '../../../lib/interseason-public-data';
import { preparePublishedInterseasonView } from '../../../lib/interseason-public-bracket.mjs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
type Params = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const historical = getHistoricalEvent(slug);
  if (historical) return {title: `${historical.title} — архів Iron League`};
  const data = await getPublishedInterseason(slug);
  return { title: data ? `${data.tournament.title} — міжсезонний турнір` : 'Турнір не знайдено', robots: { index: Boolean(data), follow: Boolean(data) } };
}
export default async function InterseasonTournamentPage({ params }: Params) {
  const { slug } = await params;
  const historical = getHistoricalEvent(slug);
  if (historical) return <HistoricalInterseason event={historical} names={historicalNames()}/>;
  const data = await getPublishedInterseason(slug);
  if (!data) notFound();
  const { tournament } = data;
  // The source-controlled historical archive is handled above, not by the live reader.
  if (tournament.kind !== 'double_elimination') notFound();
  let view: ReturnType<typeof preparePublishedInterseasonView>;
  try {
    view = preparePublishedInterseasonView(tournament, data.participants, data.ties, data.games);
    if (view.finished !== (tournament.status === 'completed') || view.championId !== tournament.champion_player_id || view.finalistId !== tournament.finalist_player_id) throw new Error('Inconsistent completion');
  } catch (e) {
    console.error('INTERSEASON PUBLIC BRACKET INVALID', e instanceof Error ? e.message : 'unknown');
    return <main className="min-h-screen bg-[#030711] text-white"><SiteHeader /><div className="mx-auto max-w-5xl p-8"><h1 className="text-xl font-black">Турнір тимчасово недоступний</h1><p className="mt-3 text-slate-400">Дані турнірної сітки потребують перевірки адміністратором.</p><PublicNavigationLink className="mt-5 inline-block text-sky-300" href="/interseason">До списку турнірів</PublicNavigationLink></div><SiteFooter /></main>;
  }
  // The trusted public snapshot was validated above; preserve each stored game's actual orientation.
  const evidenceByTie=new Map<string,MatchEvidenceEntry[]>();
  if(publicResultEvidenceEnabled(process.env))for(const game of [...data.games].sort((a,b)=>a.leg_number-b.leg_number)){
    // Snapshot RPC selects games only for its verified tournament and omits tournament_id.
    if ("tournament_id" in game && game.tournament_id !== tournament.id) continue;
    const card=interseasonEvidenceCard(tournament,{...game,tournament_id:tournament.id});
    if(!card)continue;
    const entries=evidenceByTie.get(game.tie_key)??[];
    entries.push({card,nameA:view.names[card.a]??card.a,nameB:view.names[card.b]??card.b,label:`Матч ${game.leg_number}`});
    evidenceByTie.set(game.tie_key,entries);
  }
  // Explicit public game projection; never send additional snapshot fields to the browser.
  const games = data.games.map(({tie_key,leg_number,player_a_id,player_b_id,goals_a,goals_b,status})=>({tie_key,leg_number,player_a_id,player_b_id,goals_a,goals_b,status}));
  const allEmblems = await getPlayerEmblemUrls().catch(() => ({} as Record<string,string>));
  const emblems = Object.fromEntries(data.participants.filter(p=>allEmblems[p.player_id]).map(p=>[p.player_id,allEmblems[p.player_id]]));
  return (
    <main className="min-h-screen bg-[#030711] text-slate-50">
      <SiteHeader />
      <div className="mx-auto max-w-[1650px] min-w-0 space-y-4 px-3 py-5 sm:space-y-6 sm:px-8 sm:py-8">
        <PublicNavigationLink href="/interseason" className="text-sm font-semibold text-sky-300 hover:underline">← Усі міжсезонні турніри</PublicNavigationLink>
        <header className="rounded-xl border border-amber-400/20 bg-gradient-to-br from-[#17243d] to-[#091323] p-4 sm:rounded-3xl sm:p-8">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Iron League · Double Elimination</p>
          <h1 className="mt-2 break-words text-2xl font-black sm:text-4xl">{tournament.title}</h1>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-200">
            <span className="rounded-lg bg-white/10 px-3 py-2">{tournament.participant_count} учасників</span>
            <span className="rounded-lg bg-white/10 px-3 py-2">{tournament.status === 'completed' ? 'Завершено' : 'Триває'}</span>
            <span className="rounded-lg bg-white/10 px-3 py-2">Два шанси до вибування</span>
          </div>
          {view.finished && !view.finalistId && <p className="mt-4 font-bold text-amber-200">{view.championId ? 'Чемпіон — '+view.names[view.championId]+'. Фіналіста немає.' : 'Турнір завершено без переможця.'}</p>}
          {view.finished && view.championId && view.finalistId && <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-4 text-amber-100"><p className="text-xs font-bold uppercase tracking-wider">🏆 Чемпіон</p><p className="mt-2 break-words text-xl font-black">{view.names[view.championId] ?? view.championId}</p></div>
            <div className="rounded-xl border border-slate-400/30 bg-slate-400/10 px-4 py-4 text-slate-100"><p className="text-xs font-bold uppercase tracking-wider">Фіналіст · 2 місце</p><p className="mt-2 break-words text-xl font-black">{view.names[view.finalistId] ?? view.finalistId}</p></div>
          </div>}
        </header>
        <InterseasonDoubleEliminationBracket nodes={view.nodes} names={{...view.names}} emblems={emblems} games={games} evidenceByTie={Object.fromEntries(view.nodes.map(node=>[node.id,evidenceByTie.get(node.id)??[]]))}/>
        <details data-participant-list className="group rounded-2xl border border-white/10 bg-[#07101d] p-4 sm:p-6">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md text-lg font-black focus-visible:outline-2 focus-visible:outline-sky-400 [&::-webkit-details-marker]:hidden">
            <span>Учасники ({data.participants.length})</span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-bold text-sky-300">
              <span className="group-open:hidden">Розгорнути</span><span className="hidden group-open:inline">Згорнути</span>
              <span aria-hidden="true" className="transition-transform group-open:rotate-180">⌄</span>
            </span>
          </summary>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {data.participants.map((p) => (
              <PublicNavigationLink key={p.player_id} href={`/players/${p.player_id}`} className="break-words rounded-lg border border-white/10 bg-[#0b1729] px-3 py-2 text-sm hover:text-sky-300" title={view.names[p.player_id] ?? p.player_id}>{view.names[p.player_id] ?? p.player_id}</PublicNavigationLink>
            ))}
          </div>
        </details>
        <p className="text-xs text-slate-500">У сітці відображаються лише підтверджені результати. BYE не вважається зіграним матчем.</p>
      </div>
      <SiteFooter />
    </main>
  );
}
