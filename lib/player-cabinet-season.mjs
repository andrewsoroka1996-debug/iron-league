/** Read-only cabinet projection. Actual match rows are the authority, not standings inheritance. */
export const SEASON_MATCH_LIMIT = 500;
const euro = new Set(['champions-league','europa-league','conference-league']);
const names = new Map([
  ['season-qualification','Кваліфікація сезону'], ['champions-league','Ліга чемпіонів'],
  ['europa-league','Ліга Європи'], ['conference-league','Ліга конференцій'],
  ['european-super-cup','Суперкубок Європи'], ['associations-cup','Кубок асоціацій'],
  ['associations-league','Ліга асоціацій'], ...[1,2,3,4].map(d => [`division-${d}-cup`, `Кубок ${d} Дивізіону`]),
]);
const requireValue = (ok, message) => { if (!ok) throw new Error(`Cabinet season: ${message}`); };
const idValid = x => typeof x === 'string' && x.length > 0 && x.length <= 256 && x === x.trim();
const goal = x => Number.isSafeInteger(x) && x >= 0;
const nullableInt = x => x === null || Number.isSafeInteger(x) && x >= 0;
const nullableString = x => x === null || typeof x === 'string';
function competitionLabel(row) {
  if (row.competition === 'division') {
    requireValue([1,2,3,4].includes(row.division), 'invalid division');
    return `${row.division} Дивізіон`;
  }
  // Unknown competitions are not silently classified or omitted.
  return names.get(row.competition) ?? row.competition;
}
export function projectSeasonGames(rows, playerId, season, opponentNames = new Map()) {
  requireValue(idValid(playerId) && Number.isSafeInteger(season) && season > 0 && Array.isArray(rows) && rows.length <= SEASON_MATCH_LIMIT, 'invalid inventory');
  const seen = new Set();
  return rows.map(r => {
    requireValue(r && idValid(r.id) && !seen.has(r.id) && r.season === season && r.participant_type === 'player' && idValid(r.competition), 'invalid row');
    seen.add(r.id);
    requireValue(idValid(r.home_id) && idValid(r.away_id) && r.home_id !== r.away_id && (r.home_id === playerId || r.away_id === playerId), 'foreign match');
    requireValue(nullableInt(r.division) && nullableInt(r.round) && nullableInt(r.leg) && nullableString(r.stage) && nullableString(r.group_name) && nullableString(r.series_id) && nullableString(r.series_home_id) && nullableString(r.series_away_id) && (r.is_tiebreak === null || typeof r.is_tiebreak === 'boolean') && idValid(r.status), 'invalid metadata');
    const finished = r.status === 'finished';
    requireValue(finished ? goal(r.home_goals) && goal(r.away_goals) : r.status === 'scheduled' || r.status === 'closed_unplayed' ? r.home_goals === null && r.away_goals === null : true, 'invalid official score');
    const home = r.home_id === playerId;
    const opponentId = home ? r.away_id : r.home_id;
    const competitionKey = `season:${season}:${r.competition}:${r.division ?? ''}`;
    const seriesEligible = euro.has(r.competition) && idValid(r.series_id) && [1,2].includes(r.leg) && r.is_tiebreak === false &&
      (r.leg === 1 ? r.home_id === r.series_home_id && r.away_id === r.series_away_id : r.home_id === r.series_away_id && r.away_id === r.series_home_id);
    // Only the explicit two-leg EURO series identifier can join these games. An association
    // series contains multiple players and is NOT an individual two-leg tie.
    const groupKey = seriesEligible ? JSON.stringify([competitionKey,r.stage,r.group_name,r.round,r.series_id,opponentId]) : `season-match:${r.id}`;
    return { key:`season-match:${r.id}`, matchId:r.id, source:'season', competitionKey,
      competitionLabel:competitionLabel(r), season, stage:r.stage, groupName:r.group_name, round:r.round,
      week:null, leg:r.leg, opponentId, opponentName:opponentNames.get(opponentId) ?? opponentId,
      home, status:finished?'finished':r.status === 'scheduled' || r.status === 'closed_unplayed' ? r.status : 'other',
      goalsFor:finished?(home?r.home_goals:r.away_goals):null, goalsAgainst:finished?(home?r.away_goals:r.home_goals):null,
      groupKey, seriesId:r.series_id, seriesHomeId:r.series_home_id, seriesAwayId:r.series_away_id,
      isTiebreak:r.is_tiebreak === true, twoLeg:seriesEligible, tieLabel:null,
      playedAt:finished && typeof r.played_at === 'string' ? r.played_at : null };
  });
}
export async function loadPersonalSeason(playerId, season, reader, opponentNames) {
  try {
    const {rows,count} = await reader(playerId,season);
    requireValue(Array.isArray(rows) && count === rows.length && rows.length <= SEASON_MATCH_LIMIT, 'incomplete read');
    return {kind:'ready', season, games:projectSeasonGames(rows,playerId,season,opponentNames)};
  } catch { return {kind:'unavailable', season}; }
}
function bracketLabel(g) {
  if (g.bracket === 'G') return g.round === 2 ? 'Повторний гранд-фінал' : 'Гранд-фінал';
  if (g.bracket === 'U' && g.round === 6) return 'Фінал верхньої сітки';
  if (g.bracket === 'L' && g.round === 10) return 'Фінал нижньої сітки';
  return `${g.bracket === 'U' ? 'Верхня' : 'Нижня'} сітка · Раунд ${g.round}`;
}
export function combineCabinetGames(seasonal, interseason) {
  const games = seasonal.kind === 'ready' ? [...seasonal.games] : [];
  if (interseason.kind === 'ready') for (const event of interseason.events) for (const g of event.games) {
    games.push({key:`interseason:${g.key}`,matchId:g.key,source:'interseason',competitionKey:`interseason:${event.id}`,
      competitionLabel:event.title,season:null,stage:null,groupName:null,round:g.round,week:null,leg:g.leg,
      opponentId:g.opponentId,opponentName:g.opponentName,home:g.playerIsA,status:g.status === 'approved'?'finished':'scheduled',
      goalsFor:g.goalsFor,goalsAgainst:g.goalsAgainst,groupKey:JSON.stringify(['interseason',event.id,g.tieKey,g.opponentId]),
      seriesId:g.tieKey,seriesHomeId:null,seriesAwayId:null,isTiebreak:false,twoLeg:g.legsRequired===2,tieLabel:bracketLabel(g)});
  }
  return games;
}
/** Aggregate is a display of two official scores, not an independent winner/advancement calculation. */
export function groupCabinetGames(games) {
  const groups = new Map();
  for (const g of games) {
    if (!groups.has(g.groupKey)) groups.set(g.groupKey, []);
    groups.get(g.groupKey).push(g);
  }
  return [...groups.entries()].map(([key, rows]) => {
    const sorted = [...rows].sort((a,b)=>(a.leg??0)-(b.leg??0)||a.key.localeCompare(b.key));
    const [a,b] = sorted;
    const isPair = sorted.length===2 && a.twoLeg && b.twoLeg && a.leg===1 && b.leg===2 && a.home!==b.home &&
      a.opponentId===b.opponentId && a.competitionKey===b.competitionKey && a.seriesId===b.seriesId &&
      (a.source==='interseason' || (idValid(a.seriesHomeId) && idValid(a.seriesAwayId) && a.seriesHomeId!==a.seriesAwayId &&
        a.seriesHomeId===b.seriesHomeId && a.seriesAwayId===b.seriesAwayId &&
        (a.home?a.seriesAwayId:a.seriesHomeId)===a.opponentId));
    const aggregate = isPair && sorted.every(g=>g.status==='finished' && goal(g.goalsFor) && goal(g.goalsAgainst)) ?
      {goalsFor:a.goalsFor+b.goalsFor,goalsAgainst:a.goalsAgainst+b.goalsAgainst} : null;
    return {key,games:sorted,aggregate};
  }).sort((a,b)=>Number(b.games.some(g=>g.status==='scheduled'))-Number(a.games.some(g=>g.status==='scheduled')) ||
    a.games[0].competitionLabel.localeCompare(b.games[0].competitionLabel,'uk') ||
    (a.games[0].round??0)-(b.games[0].round??0) || a.key.localeCompare(b.key));
}
