/** Read-only current-state digest, not an event log or a notification queue. */
import { groupCabinetGames } from './player-cabinet-season.mjs';
export const RECENT_EVENT_LIMIT = 5;
export const CURRENT_PAIR_LIMIT = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const stages = new Map([['round-of-16','1/8 фіналу'],['quarterfinal','Чвертьфінал'],['semifinal','Півфінал'],['final','Фінал'],['third-place','Матч за третє місце']]);
const cups = /^season:\d+:(?:champions-league|europa-league|conference-league|division-[1-4]-cup):/;
const isCup = g => g.source === 'interseason' || (cups.test(g.competitionKey) && stages.has(g.stage));
function time(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}
export function cabinetEventDigest(games, nowMs) {
  // The input is already owner-scoped, validated by the cabinet readers.
  // Ignore duplicate keys defensively. Never count a BYE or invent a date.
  const unique = [...new Map(games.map(g=>[g.key,g])).values()];
  const current = groupCabinetGames(unique.filter(isCup)).flatMap(group => {
    const pending = group.games.filter(g=>g.status==='scheduled');
    if (!pending.length) return [];
    const g = pending[0];
    return [{key:group.key,label:g.competitionLabel,opponent:g.opponentName,
      stage:g.tieLabel ?? stages.get(g.stage) ?? '',remaining:pending.length}];
  });
  // Only actual seasonal result timestamps are available from the current source.
  // Group by competition, not by display name or by guessed round chronology.
  const recent = new Map();
  if (Number.isFinite(nowMs)) for (const g of unique) {
    if (g.source!=='season' || g.status!=='finished') continue;
    const at = time(g.playedAt);
    if (at===null || at>nowMs || at<nowMs-WEEK_MS) continue;
    const item=recent.get(g.competitionKey);
    if (!item) recent.set(g.competitionKey,{key:g.competitionKey,label:g.competitionLabel,at,count:1});
    else {item.count++;item.at=Math.max(item.at,at);}
  }
  const sorted=[...recent.values()].sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key));
  return {current:current.slice(0,CURRENT_PAIR_LIMIT),currentTotal:current.length,
    recent:sorted.slice(0,RECENT_EVENT_LIMIT),recentTotal:sorted.length};
}
