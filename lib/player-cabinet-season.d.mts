import type { CabinetInterseason } from './player-cabinet-interseason.mjs';
export type SeasonCabinetRow = {
  id: string; season: number; competition: string; division: number | null; stage: string | null;
  group_name: string | null; round: number | null; leg: number | null; participant_type: string;
  home_id: string; away_id: string; home_goals: number | null; away_goals: number | null; status: string;
  played_at?: string | null;
  series_id: string | null; series_home_id: string | null; series_away_id: string | null; is_tiebreak: boolean | null;
};
export type CabinetGame = {
  key: string; matchId: string; source: 'season' | 'interseason'; competitionKey: string; competitionLabel: string;
  season: number | null; stage: string | null; groupName: string | null; round: number | null; week: number | null;
  leg: number | null; opponentId: string; opponentName: string; home: boolean;
  status: 'scheduled' | 'finished' | 'closed_unplayed' | 'other'; goalsFor: number | null; goalsAgainst: number | null;
  groupKey: string; seriesId: string | null; seriesHomeId: string | null; seriesAwayId: string | null;
  isTiebreak: boolean; twoLeg: boolean; tieLabel: string | null; playedAt?: string | null;
};
export type CabinetSeason = {kind:'ready'; season:number; games:CabinetGame[]} | {kind:'unavailable'|'not-ready'; season:number};
export type CabinetGameGroup = {key:string; games:CabinetGame[]; aggregate:{goalsFor:number; goalsAgainst:number}|null};
export const SEASON_MATCH_LIMIT: number;
export function projectSeasonGames(rows: readonly SeasonCabinetRow[], playerId:string, season:number, opponentNames?: ReadonlyMap<string,string>): CabinetGame[];
export function loadPersonalSeason(playerId:string, season:number, reader:(id:string,season:number)=>Promise<{rows:SeasonCabinetRow[];count:number|null}>, opponentNames?:ReadonlyMap<string,string>): Promise<CabinetSeason>;
export function combineCabinetGames(seasonal:CabinetSeason,interseason:CabinetInterseason):CabinetGame[];
export function groupCabinetGames(games:readonly CabinetGame[]):CabinetGameGroup[];
