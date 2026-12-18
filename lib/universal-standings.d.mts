import type {StageState} from './universal-stage-engine.mjs';
export type ManualOrder={groupNo:number|null;order:string[]};
export type StandingRow={entryId:string;played:number;realPlayed:number;wins:number;draws:number;losses:number;goalsFor:number;goalsAgainst:number;goalDifference:number;points:number;rank:number;tied:boolean};
export type StandingsGroup={groupNo:number|null;rows:StandingRow[];unresolved:string[][];complete:boolean};
export function stageStandings(stage:StageState,manualOrders?:ManualOrder[]):Readonly<StandingsGroup[]>;
