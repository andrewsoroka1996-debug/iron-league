/** Historical read model only. Never pass these records to the live calendar or result writers. */
import {projectSeasonGames, SEASON_MATCH_LIMIT} from './player-cabinet-season.mjs';
import {projectCoopRoster, projectCoopGames, COOP_TEAM_LIMIT, COOP_GAME_LIMIT} from './player-cabinet-teams.mjs';

export const HISTORICAL_SEASONS = Object.freeze([1,2,3]);
const requireValue=(ok,message)=>{if(!ok)throw Error(`Cabinet history: ${message}`);};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const goal=n=>Number.isSafeInteger(n)&&n>=0;
const own=(g,id)=>g.homeId===id||g.awayId===id;
const safeDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?s:null;
function complete(result,limit){
  requireValue(result&&Array.isArray(result.rows)&&result.rows.length===result.count&&result.rows.length<=limit,'incomplete inventory');
  return result.rows;
}
// Existing public archive routes only. Never fall through to the current season.
function seasonalHref(season,competition,division){
  if(!HISTORICAL_SEASONS.includes(season))return null;
  const maxDivision=season===1?3:4;
  const suffix=`?season=${season}`;
  if(competition==='division')return Number.isInteger(division)&&division>=1&&division<=maxDivision?`/divisions/${division}${suffix}`:null;
  const cup=/^division-([1-4])-cup$/.exec(competition);
  if(cup)return Number(cup[1])<=(season===3?4:3)?`/tournaments/division-cups${suffix}`:null;
  if(competition==='qualification'||competition==='season-qualification')return `/tournaments/qualification${suffix}`;
  if(['champions-league','europa-league','european-super-cup'].includes(competition)||competition==='conference-league'&&season===3)return `/tournaments/${competition}${suffix}`;
  if(competition==='associations-cup'&&season>=2)return `/tournaments/associations${suffix}#cup`;
  if(competition==='associations-league'&&season===3)return `/tournaments/associations${suffix}#league`;
  if(competition==='iron-coop-cup'&&season===3)return `/tournaments/coop-cup${suffix}`;
  return null;
}
function historicalStatus(g){
  requireValue(['finished','scheduled','closed_unplayed'].includes(g.status),'unknown historical status');
  return g.status==='scheduled'?'unplayed':g.status;
}
export function summarizeHistoricalGames(games){
  const stats={matches:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDifference:0};
  const keys=new Set();
  for(const g of games){
    requireValue(typeof g.key==='string'&&!keys.has(g.key),'duplicate game'); keys.add(g.key);
    if(g.status!=='finished'){
      requireValue(['unplayed','closed_unplayed'].includes(g.status)&&g.goalsFor===null&&g.goalsAgainst===null,'invalid unplayed game');continue;
    }
    requireValue(goal(g.goalsFor)&&goal(g.goalsAgainst),'invalid score');
    stats.matches++;stats.goalsFor+=g.goalsFor;stats.goalsAgainst+=g.goalsAgainst;
    if(g.goalsFor>g.goalsAgainst)stats.wins++;else if(g.goalsFor===g.goalsAgainst)stats.draws++;else stats.losses++;
  }
  stats.goalDifference=stats.goalsFor-stats.goalsAgainst;return stats;
}
export function projectHistoricalSeason(rows,playerId,season,names=new Map()){
  requireValue(validId(playerId)&&HISTORICAL_SEASONS.includes(season),'not a historical season');
  const competitions=new Map(rows.map(r=>[r.id,r]));
  return projectSeasonGames(rows,playerId,season,names).map(g=>({
    key:`history:${g.key}`,source:'season',season,competitionKey:g.competitionKey,
    competitionLabel:competitions.get(g.matchId)?.competition==='qualification'?'Кваліфікація':g.competitionLabel,
    opponentId:g.opponentId,opponentName:g.opponentName,home:g.home,stage:g.stage,groupName:g.groupName,round:g.round,leg:g.leg,
    playedAt:safeDate(g.playedAt),status:historicalStatus(g),goalsFor:g.goalsFor,goalsAgainst:g.goalsAgainst,
    isTiebreak:g.isTiebreak,href:seasonalHref(season,competitions.get(g.matchId).competition,competitions.get(g.matchId).division),teamName:null,partnerName:null,
  }));
}
/** Team identity is season-scoped; historical data used both the team ID and exact name. */
export function projectHistoricalCoop(roster,rows,playerId,season,names=new Map()){
  requireValue(HISTORICAL_SEASONS.includes(season)&&validId(playerId),'invalid Co-op scope');
  const membership=projectCoopRoster(roster,playerId,season,names);
  requireValue(Array.isArray(rows)&&rows.length<=COOP_GAME_LIMIT,'invalid Co-op inventory');
  const resolve=ref=>{
    const matches=roster.filter(t=>t.id===ref||t.name===ref);
    requireValue(matches.length===1,'ambiguous or missing team');return matches[0].id;
  };
  const keys=new Set();
  const normalized=rows.map(r=>{
    requireValue(r&&r.season===season&&r.participant_type==='team'&&r.competition==='iron-coop-cup'&&validId(r.id)&&!keys.has(r.id),'invalid Co-op game');keys.add(r.id);
    const home_id=resolve(r.home_id),away_id=resolve(r.away_id);
    requireValue(home_id!==away_id,'same team');
    requireValue(r.status==='finished'?goal(r.home_goals)&&goal(r.away_goals):['scheduled','closed_unplayed'].includes(r.status)&&r.home_goals===null&&r.away_goals===null,'invalid Co-op score');
    return {...r,home_id,away_id};
  });
  if(!membership)return [];
  const ownRows=normalized.filter(r=>r.home_id===membership.teamId||r.away_id===membership.teamId);
  const dates=new Map(ownRows.map(r=>[`coop-team:${r.id}`,safeDate(r.played_at)]));
  return projectCoopGames(ownRows,roster,membership,season).map(g=>({
    key:`history:${g.key}`,source:'coop',season,competitionKey:`season:${season}:iron-coop-cup`,competitionLabel:'Iron Co-op Cup',
    opponentId:g.opponentId,opponentName:g.opponentName,home:g.home,stage:g.stage,groupName:null,round:g.round,leg:g.leg,
    playedAt:g.status==='finished'?dates.get(g.key)??null:null,status:historicalStatus(g),goalsFor:g.goalsFor,goalsAgainst:g.goalsAgainst,
    isTiebreak:g.isTiebreak,href:seasonalHref(season,'iron-coop-cup',null),teamName:membership.teamName,partnerName:membership.partnerName,
  }));
}
/** Caller supplies the existing validated immutable archive. No fabricated dates or bronze games. */
export function projectHistoricalArchive(events,playerId,names=new Map()){
  requireValue(validId(playerId)&&Array.isArray(events),'invalid archive scope');
  const games=[],tournaments=[],slugs=new Set();
  for(const event of events){
    requireValue(event.status==='completed'&&['iron-national-cup','iron-trend-cup'].includes(event.slug)&&!slugs.has(event.slug),'invalid archive event');slugs.add(event.slug);
    if(!event.participants.some(p=>p.playerId===playerId))continue;
    const historicalNames=new Map(event.participants.map(p=>[p.playerId,p.historicalName]));
    const href=`/interseason/${event.slug}`;
    const project=(g,stage,round,leg,groupName)=>{
      if(!own(g,playerId))return;
      const home=g.homeId===playerId,opponentId=home?g.awayId:g.homeId;
      requireValue(g.homeId!==g.awayId&&goal(g.homeGoals)&&goal(g.awayGoals),'invalid archive game');
      games.push({key:`history:archive:${event.slug}:${g.id}`,source:'archive',season:null,competitionKey:`archive:${event.slug}`,competitionLabel:event.title,
        opponentId,opponentName:names.get(opponentId)??historicalNames.get(opponentId)??opponentId,home,stage,groupName,round,leg,playedAt:null,
        status:'finished',goalsFor:home?g.homeGoals:g.awayGoals,goalsAgainst:home?g.awayGoals:g.homeGoals,isTiebreak:false,href,teamName:null,partnerName:null});
    };
    for(const g of event.groupGames)project(g,'Груповий етап',g.round,null,event.groups.find(x=>x.number===g.group)?.name??null);
    for(const p of event.playoffPairs)for(const g of p.games)project(g,['1/8 фіналу','Чвертьфінал','Півфінал','Фінал'][p.round-1]??'Плей-оф',p.round,g.leg,null);
    const stats=summarizeHistoricalGames(games.filter(g=>g.competitionKey===`archive:${event.slug}`));
    tournaments.push({key:`archive:${event.slug}`,title:event.title,href,season:null,matches:stats.matches,award:event.championId===playerId?'champion':event.finalistId===playerId?'finalist':null});
  }
  summarizeHistoricalGames(games);
  return {games,tournaments};
}
export async function loadCabinetHistory(playerId,readers,names=new Map()){
  if(!validId(playerId))return {personal:{kind:'unavailable'},coop:{kind:'unavailable'},archive:{kind:'unavailable'}};
  const safe=async fn=>{try{return await fn();}catch{return {kind:'unavailable'};}};
  const [personal,coop,archive]=await Promise.all([
    safe(async()=>{
      const games=(await Promise.all(HISTORICAL_SEASONS.map(async season=>projectHistoricalSeason(complete(await readers.personal(season,playerId),SEASON_MATCH_LIMIT),playerId,season,names)))).flat();
      return {kind:'ready',games,stats:summarizeHistoricalGames(games)};
    }),
    safe(async()=>{
      const games=(await Promise.all(HISTORICAL_SEASONS.map(async season=>{
        const [roster,matches]=await Promise.all([readers.coopRoster(season),readers.coopGames(season)]);
        return projectHistoricalCoop(complete(roster,COOP_TEAM_LIMIT),complete(matches,COOP_GAME_LIMIT),playerId,season,names);
      }))).flat();return {kind:'ready',games,stats:summarizeHistoricalGames(games)};
    }),
    safe(async()=>{
      const events=await readers.archive();if(events===null)return {kind:'not-ready'};
      const projected=projectHistoricalArchive(events,playerId,names);return {kind:'ready',...projected,stats:summarizeHistoricalGames(projected.games)};
    }),
  ]);
  return {personal,coop,archive};
}
