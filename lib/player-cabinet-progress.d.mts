import type { CabinetGame, CabinetGameGroup } from './player-cabinet-season.mjs';
export type CalendarProgress = { total:number; played:number; scheduled:number; closed:number; other:number; resolved:number; remaining:number; percent:number|null };
export type CompetitionProgress = { key:string; label:string; source:CabinetGame['source']; season:number|null; progress:CalendarProgress };
export type OpponentMatchGroup = { key:string; competitionKey:string; competitionLabel:string; season:number|null; opponentId:string; opponentName:string; groups:CabinetGameGroup[]; progress:CalendarProgress };
export function calendarProgress(games:readonly Pick<CabinetGame,'status'>[]):CalendarProgress;
export function competitionProgress(games:readonly CabinetGame[]):CompetitionProgress[];
export function opponentMatchGroups(games:readonly CabinetGame[],filters:{status:string;competition:string;opponent:string}):OpponentMatchGroup[];
