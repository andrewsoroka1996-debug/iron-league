import type { CabinetGame } from './player-cabinet-season.mjs';
export const RECENT_EVENT_LIMIT:number;
export const CURRENT_PAIR_LIMIT:number;
export type CabinetEventDigest = {
  current:{key:string;label:string;opponent:string;stage:string;remaining:number}[];currentTotal:number;
  recent:{key:string;label:string;at:number;count:number}[];recentTotal:number;
};
export function cabinetEventDigest(games:readonly CabinetGame[],nowMs:number):CabinetEventDigest;
