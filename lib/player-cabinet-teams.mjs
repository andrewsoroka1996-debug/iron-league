/** Current roster membership and team results are separate from personal match history. */
export const COOP_TEAM_LIMIT = 16;
export const COOP_GAME_LIMIT = 100;
export const ASSOCIATION_RANK_LIMIT = 48;
const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const name = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 256;
const score = v => Number.isSafeInteger(v) && v >= 0;
const ensure = (ok, msg) => { if (!ok) throw new Error(`Cabinet teams: ${msg}`); };
function complete(result, limit) {
  ensure(result && Array.isArray(result.rows) && result.count === result.rows.length && result.rows.length <= limit, 'incomplete read');
  return result.rows;
}
export function projectCoopRoster(rows, playerId, season, names = new Map()) {
  ensure(id(playerId) && Number.isSafeInteger(season) && season > 0 && Array.isArray(rows) && rows.length <= COOP_TEAM_LIMIT, 'invalid roster');
  const teams = new Map(), members = new Set();
  for (const row of rows) {
    ensure(row && row.season === season && id(row.id) && name(row.name) && !teams.has(row.id), 'invalid team');
    for (const member of [row.player_1_id,row.player_2_id]) {
      if (member === null) continue;
      ensure(id(member) && !members.has(member), 'invalid or duplicate member');
      members.add(member);
    }
    teams.set(row.id,row);
  }
  const own = [...teams.values()].find(t=>t.player_1_id===playerId || t.player_2_id===playerId);
  if (!own) return null;
  const partnerId = own.player_1_id===playerId ? own.player_2_id : own.player_1_id;
  return {teamId:own.id,teamName:own.name,partnerId,partnerName:partnerId===null?null:names.get(partnerId)??partnerId};
}
export function projectCoopGames(rows, roster, membership, season) {
  ensure(membership && Array.isArray(rows) && rows.length <= COOP_GAME_LIMIT, 'invalid game inventory');
  const teams = new Map(roster.map(t=>[t.id,t.name]));
  const seen = new Set();
  return rows.map(r=>{
    ensure(r && id(r.id) && !seen.has(r.id) && r.season===season && r.competition==='iron-coop-cup' && r.participant_type==='team', 'invalid game');
    seen.add(r.id);
    ensure(teams.has(r.home_id) && teams.has(r.away_id) && r.home_id!==r.away_id && (r.home_id===membership.teamId || r.away_id===membership.teamId), 'foreign or orphan team game');
    ensure(r.stage===null || typeof r.stage==='string', 'invalid stage');
    ensure(r.round===null || Number.isSafeInteger(r.round) && r.round>=0, 'invalid round');
    ensure(r.leg===null || Number.isSafeInteger(r.leg) && r.leg>=0, 'invalid leg');
    ensure(r.is_tiebreak===null || typeof r.is_tiebreak==='boolean', 'invalid tiebreak');
    ensure(typeof r.status==='string' && r.status.length>0, 'invalid status');
    const finished=r.status==='finished', home=r.home_id===membership.teamId;
    ensure(finished ? score(r.home_goals)&&score(r.away_goals) : ['scheduled','closed_unplayed'].includes(r.status) ? r.home_goals===null&&r.away_goals===null : true, 'invalid score');
    const opponentId=home?r.away_id:r.home_id;
    return {key:`coop-team:${r.id}`,opponentId,opponentName:teams.get(opponentId),stage:r.stage,round:r.round,leg:r.leg,
      home,isTiebreak:r.is_tiebreak===true,status:finished?'finished':r.status==='scheduled'||r.status==='closed_unplayed'?r.status:'other',
      goalsFor:finished?(home?r.home_goals:r.away_goals):null,goalsAgainst:finished?(home?r.away_goals:r.home_goals):null};
  });
}
function rosterFingerprint(rows) {
  return JSON.stringify(rows.map(t=>[t.id,t.season,t.name,t.player_1_id,t.player_2_id]).sort((a,b)=>a[0].localeCompare(b[0])));
}
export async function loadCoopMembership(playerId, season, readers, names) {
  try {
    const roster=complete(await readers.roster(season),COOP_TEAM_LIMIT);
    const membership=projectCoopRoster(roster,playerId,season,names);
    if (!membership) return {kind:'ready',membership:null,games:[]};
    const games=projectCoopGames(complete(await readers.games(season,membership.teamId),COOP_GAME_LIMIT),roster,membership,season);
    const latest=complete(await readers.roster(season),COOP_TEAM_LIMIT);
    projectCoopRoster(latest,playerId,season,names);
    ensure(rosterFingerprint(roster)===rosterFingerprint(latest),'roster changed during read');
    return {kind:'ready',membership,games};
  } catch { return {kind:'unavailable'}; }
}
export function projectAssociationMembership(rows, playerId, season, catalog) {
  ensure(id(playerId) && Number.isSafeInteger(season) && season>0 && Array.isArray(rows) && rows.length<=ASSOCIATION_RANK_LIMIT,'invalid ranks');
  const members=new Set(), slots=new Set(), ranks=new Map();
  for (const row of rows) {
    ensure(row && row.season===season && id(row.player_id) && !members.has(row.player_id) && Number.isInteger(row.rank) && row.rank>=1 && row.rank<=6,'invalid rank');
    members.add(row.player_id);
    ranks.set(row.rank,(ranks.get(row.rank)??0)+1);
    ensure(ranks.get(row.rank)<=8,'too many players at rank');
    if (row.association_id!==null) {
      ensure(catalog.has(row.association_id),'unknown association');
      const slot=JSON.stringify([row.association_id,row.rank]);
      ensure(!slots.has(slot),'duplicate association rank'); slots.add(slot);
    }
  }
  const own=rows.find(r=>r.player_id===playerId);
  if (!own) return null;
  return {rank:own.rank,associationId:own.association_id,associationName:own.association_id===null?null:catalog.get(own.association_id)};
}
export async function loadAssociationMembership(playerId,season,reader,catalog) {
  try { return {kind:'ready',membership:projectAssociationMembership(complete(await reader(season),ASSOCIATION_RANK_LIMIT),playerId,season,catalog)}; }
  catch { return {kind:'unavailable'}; }
}
