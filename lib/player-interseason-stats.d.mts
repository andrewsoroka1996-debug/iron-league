import type { CabinetEvent, loadPersonalInterseason } from './player-cabinet-interseason.mjs';
export const INTERSEASON_STATS_IMPLEMENTED: boolean;
export type CareerStats = {matches:number;wins:number;draws:number;losses:number;goalsFor:number;goalsAgainst:number;goalDifference:number};
export type InterseasonStatsReady = {kind:'ready';stats:CareerStats;tournaments:number;champions:number;finalists:number;awards:{slug:string;title:string;award:'champion'|'finalist'}[]};
export type InterseasonStats = InterseasonStatsReady | {kind:'not-ready'} | {kind:'unavailable'};
export function interseasonStatsEnabled(env:Readonly<Record<string,string|undefined>>,implemented?:boolean):boolean;
export function combineCareerStats(seasonal:CareerStats,interseason:CareerStats):CareerStats;
export function summarizeInterseason(events:CabinetEvent[]):InterseasonStatsReady;
export function loadInterseasonStats(playerId:string,enabled:boolean,readers:Parameters<typeof loadPersonalInterseason>[2]):Promise<InterseasonStats>;
