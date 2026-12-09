import { PublicSeriesEvidence, type MatchEvidenceEntry } from '../../../components/PublicMatchEvidence';
import { publicResultEvidenceEnabled, interseasonEvidenceCard } from '../../../lib/public-result-evidence.mjs';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import SiteHeader from '../../../components/public/SiteHeader';
import SiteFooter from '../../../components/public/SiteFooter';
import { getHistoricalEvent, historicalNames } from '../../../lib/interseason-history-server';
import HistoricalInterseason from '../../../components/HistoricalInterseason';
import { getPublishedInterseason } from '../../../lib/interseason-public-data';
import { preparePublishedInterseasonView, type PublishedNode } from '../../../lib/interseason-public-bracket.mjs';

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
function statusOf(node: PublishedNode): string {
  switch (node.status) {
    case 'complete': return 'Завершено';
    case 'ready': return 'Матч доступний';
    case 'bye': return 'Автопрохід';
    case 'empty': return 'Без матчу';
    case 'in-progress': return 'В процесі';
    case 'tie-break-required': return 'Рахунок потребує виправлення';
    case 'conditional': return 'За потреби';
    case 'not-needed': return 'Не проводиться';
    default: return 'Очікує суперників';
  }
}
function displaySource(source: PublishedNode['sourceA'], id: string | null, names: Record<string,string>): string {
  if (id) return names[id] ?? id;
  if (source.kind === 'seed') return names[source.playerId ?? ''] ?? source.playerId ?? '—';
  if (source.kind === 'empty') return 'BYE';
  return `${source.kind === 'loser' ? 'Програв' : 'Переможець'} ${source.tieId ?? '—'}`;
}
function MatchCard({ node, names, evidenceEntries }: { node: PublishedNode; names: Record<string,string>; evidenceEntries: readonly MatchEvidenceEntry[] }) {
  const complete = node.status === 'complete';
  const noGame = ['bye','empty','conditional','not-needed'].includes(node.status);
  return (
    <article className={`rounded-xl border p-3 text-xs ${noGame ? 'border-dashed border-slate-600/40 bg-white/[0.02]' : 'border-sky-900/70 bg-[#0a182b]'}`}>
      <div className="mb-3 flex items-center justify-between gap-2 text-[10px] text-slate-400"><span className="font-bold text-sky-300">{node.id}</span><span>{node.legs === 1 ? '1 матч' : '2 матчі'}</span></div>
      <div className={`flex items-center justify-between gap-2 ${complete && node.winnerId === node.playerA ? 'font-black text-emerald-300' : 'text-slate-100'}`}>
        <span className="min-w-0 truncate" title={displaySource(node.sourceA,node.playerA,names)}>{displaySource(node.sourceA,node.playerA,names)}</span>
        <span>{node.aggregateA ?? ''}</span>
      </div>
      <div className="my-2 border-t border-white/10" />
      <div className={`flex items-center justify-between gap-2 ${complete && node.winnerId === node.playerB ? 'font-black text-emerald-300' : 'text-slate-100'}`}>
        <span className="min-w-0 truncate" title={displaySource(node.sourceB,node.playerB,names)}>{displaySource(node.sourceB,node.playerB,names)}</span>
        <span>{node.aggregateB ?? ''}</span>
      </div>
      <p className="mt-3 text-[10px] text-slate-500">{statusOf(node)}</p>
      {evidenceEntries.length>0&&<PublicSeriesEvidence entries={evidenceEntries}><span className="mt-2 block text-left text-[11px] font-semibold text-blue-300">Деталі матчів</span></PublicSeriesEvidence>}
    </article>
  );
}
function Bracket({ nodes, names, evidenceByTie, bracket, heading, rounds }: { nodes: PublishedNode[]; names: Record<string,string>; evidenceByTie: ReadonlyMap<string,MatchEvidenceEntry[]>; bracket: 'U' | 'L' | 'G'; heading: string; rounds: number }) {
  return (
    <section className="space-y-3 rounded-2xl border border-white/10 bg-[#07101d] p-4 sm:p-6">
      <h2 className="text-xl font-black">{heading}</h2>
      <div className="overflow-x-auto pb-4" aria-label={`${heading}: турнірні пари`}>
        <div className="flex min-w-max items-start gap-3">
          {Array.from({length: rounds}, (_,index) => {
            const n = index + 1;
            const roundNodes = nodes.filter((node) => node.bracket === bracket && node.round === n);
            return (
              <div key={n} className="w-48 shrink-0 space-y-2">
                <h3 className="rounded-lg bg-sky-900/20 px-3 py-2 text-xs font-bold text-sky-200">{bracket}{n} {n === rounds ? '· Фінал' : `· Раунд ${n}`}</h3>
                {roundNodes.map((node) => <MatchCard key={node.id} node={node} names={names} evidenceEntries={evidenceByTie.get(node.id)??[]} />)}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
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
    return <main className="min-h-screen bg-[#030711] text-white"><SiteHeader /><div className="mx-auto max-w-5xl p-8"><h1 className="text-xl font-black">Турнір тимчасово недоступний</h1><p className="mt-3 text-slate-400">Дані турнірної сітки потребують перевірки адміністратором.</p><Link className="mt-5 inline-block text-sky-300" href="/interseason">До списку турнірів</Link></div><SiteFooter /></main>;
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
  return (
    <main className="min-h-screen bg-[#030711] text-slate-50">
      <SiteHeader />
      <div className="mx-auto max-w-[1650px] space-y-6 px-4 py-8 sm:px-8">
        <Link href="/interseason" className="text-sm font-semibold text-sky-300 hover:underline">← Усі міжсезонні турніри</Link>
        <header className="rounded-3xl border border-amber-400/20 bg-gradient-to-br from-[#17243d] to-[#091323] p-6 sm:p-8">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">Iron League · Double Elimination</p>
          <h1 className="mt-3 text-3xl font-black sm:text-4xl">{tournament.title}</h1>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-200">
            <span className="rounded-lg bg-white/10 px-3 py-2">{tournament.participant_count} учасників</span>
            <span className="rounded-lg bg-white/10 px-3 py-2">{tournament.status === 'completed' ? 'Завершено' : 'Триває'}</span>
            <span className="rounded-lg bg-white/10 px-3 py-2">Два шанси до вибування</span>
          </div>
          {view.finished && view.championId && view.finalistId && <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-4 text-amber-100"><p className="text-xs font-bold uppercase tracking-wider">🏆 Чемпіон</p><p className="mt-2 break-words text-xl font-black">{view.names[view.championId] ?? view.championId}</p></div>
            <div className="rounded-xl border border-slate-400/30 bg-slate-400/10 px-4 py-4 text-slate-100"><p className="text-xs font-bold uppercase tracking-wider">Фіналіст · 2 місце</p><p className="mt-2 break-words text-xl font-black">{view.names[view.finalistId] ?? view.finalistId}</p></div>
          </div>}
        </header>
        <Bracket nodes={view.nodes} names={view.names} evidenceByTie={evidenceByTie} bracket="U" heading="Верхня сітка" rounds={6} />
        <Bracket nodes={view.nodes} names={view.names} evidenceByTie={evidenceByTie} bracket="L" heading="Нижня сітка" rounds={10} />
        <Bracket nodes={view.nodes} names={view.names} evidenceByTie={evidenceByTie} bracket="G" heading="Гранд-фінал" rounds={2} />
        <section className="rounded-2xl border border-white/10 bg-[#07101d] p-4 sm:p-6">
          <h2 className="text-lg font-black">Учасники ({data.participants.length})</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {data.participants.map((p) => (
              <div key={p.player_id} className="truncate rounded-lg border border-white/10 bg-[#0b1729] px-3 py-2 text-sm" title={view.names[p.player_id] ?? p.player_id}>{view.names[p.player_id] ?? p.player_id}</div>
            ))}
          </div>
        </section>
        <p className="text-xs text-slate-500">У сітці відображаються лише підтверджені результати. BYE не вважається зіграним матчем.</p>
      </div>
      <SiteFooter />
    </main>
  );
}
