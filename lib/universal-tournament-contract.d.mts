export const UNIVERSAL_CONTRACT_VERSION: 1;
export type StageFormat='single_elimination'|'league'|'groups';
export type SeriesFormat='single'|'aggregate_two'|'best_of_three'|'best_of_five';
export type TieBreak='goal_difference'|'goals_for'|'wins'|'head_to_head';
export type Points={win:number;draw:number;loss:number};
type Common={version:1;participantCount:number};
export type StageRules=Common&(
  {format:'single_elimination';series:SeriesFormat;finalSeries:SeriesFormat;thirdPlace:boolean;autoOpen:boolean}|
  ({circles:number;points:Points;tieBreaks:TieBreak[]}&({format:'league'}|{format:'groups';groupSizes:number[]})));
export type Side='A'|'B';
export type GameResult={status:'scheduled'|'played'|'technical_score'|'closed_unplayed'|'cancelled';goalsA:number|null;goalsB:number|null;decider:'penalties'|'golden_goal'|'organizer_rule'|null;winnerSide:Side|null};
export const STAGE_FORMATS:readonly StageFormat[];
export const SERIES_FORMATS:readonly SeriesFormat[];
export const TIE_BREAKS:readonly TieBreak[];
export const DEFAULT_STAGE_RULES:Readonly<Extract<StageRules,{format:'single_elimination'}>>;
export const DEFAULT_TABLE_RULES:Readonly<{points:Readonly<Points>;tieBreaks:readonly TieBreak[]}>;
export function isUniversalId(v:unknown):v is string;
export function isUniversalPlayerId(v:unknown):v is string;
export function parseStageRules(raw:unknown):StageRules|null;
export function parseGameResult(raw:unknown):GameResult|null;
export function resultEffects(raw:unknown):{table:boolean;realGame:boolean;terminal:boolean;gameWinner:Side|null};
export function canonicalPlayerReference(playerId:unknown,sources:unknown):{playerId:string;source:'legacy'|'dynamic'}|null;
export function canManageOrganization(input?:{actor?:unknown;organization?:unknown;membership?:unknown;ownerOnly?:boolean}):boolean;
export function universalGameKey(organizationId:string,gameId:string):string;
