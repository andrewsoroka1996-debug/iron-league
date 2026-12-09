import type { StatsEvent } from './player-interseason-stats.mjs';
export type HistoricalGame={id:string;homeId:string;awayId:string;homeGoals:number;awayGoals:number};
export type HistoricalStanding={playerId:string;rank:number;matchesPlayed:number;wins:number;draws:number;losses:number;scoreFor:number;scoreAgainst:number;scoreDifference:number;points:number};
export type HistoricalPair={id:string;round:number;position:number;playerA:string;playerB:string;winnerId:string;seriesWinsA?:number;seriesWinsB?:number;games:(HistoricalGame&{leg:number})[]};
export type HistoricalEvent={slug:string;title:string;format:string;status:string;startDate:null;endDate:null;sources:{groups:string;playoff:string};participants:{playerId:string;historicalName:string;sourceCompetitorId:string;mapping:string}[];groups:{number:number;name:string;standings:HistoricalStanding[]}[];groupGames:(HistoricalGame&{group:number;round:number})[];playoffPairs:HistoricalPair[];thirdPlace:{playerA:string;playerB:string;status:string};championId:string;finalistId:string;totals:{matches:number;goals:number;draws:number}};
export type HistoricalProfile={id:string;nickname:string;account:null};
export type HistoricalArchive={schemaVersion:number;newHistoricalProfiles:HistoricalProfile[];events:HistoricalEvent[]};
export function validateHistoricalArchive(archive:HistoricalArchive,catalog:readonly {id:string;nickname:string}[]):HistoricalArchive;
export function historicalStatsEvents(archive:HistoricalArchive,playerId:string):StatsEvent[];
