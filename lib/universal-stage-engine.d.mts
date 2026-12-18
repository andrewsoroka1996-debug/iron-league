import type {GameResult,Side} from './universal-tournament-contract.mjs';
import type {Entry,StageInput,StagePlan,NodeSpec} from './universal-draw-calendar.mjs';
import type {ManualOrder,StandingsGroup} from './universal-standings.mjs';
export type Decider=Exclude<GameResult['decider'],null>;
export type StageGame={number:number;homeSide:Side;result:GameResult};
export type StageNode=NodeSpec&{entryA:string|null;entryB:string|null;status:'waiting'|'bye'|'ready'|'open'|'complete';outcome:'pending'|'bye'|'played'|'technical'|'closed';winner:string|null;loser:string|null;decider:{kind:Decider;winnerSide:Side}|null;needsDecider:boolean;needsDecision:boolean;games:StageGame[]};
export type Receipt={id:string;signature:string};
export type StageState={plan:Readonly<StagePlan>;status:'draft'|'published'|'completed';revision:number;nodes:StageNode[];receipts:Receipt[];finalStandings:Readonly<StandingsGroup[]>|null;placements:{champion:string;runnerUp:string;third:string|null;fourth:string|null}|null};
type Header={id:string;expectedRevision:number};
export type StageCommand=Header&(
 {kind:'open';nodeKey:string}|{kind:'open_round';round:number}|
 {kind:'result';nodeKey:string;number:number;result:GameResult}|
 {kind:'decide_tie';nodeKey:string;winnerSide:Side;decider:Decider}|
 {kind:'technical_pass';nodeKey:string;winnerSide:Side;reason:string}|
 {kind:'revert_result';nodeKey:string;number:number;reason:string}|
 {kind:'replace_entry';oldEntryId:string;entry:Entry;pendingResult:boolean}|
 {kind:'finalize';manualOrders:ManualOrder[]}
);
export function createStageDraft(input:StageInput):Readonly<StageState>;
export function replaceStageDraft(stage:StageState,input:StageInput,expectedRevision:number):Readonly<StageState>;
export function publishStage(stage:StageState,expectedRevision:number):Readonly<StageState>;
export function applyStageCommand(stage:StageState,command:StageCommand):Readonly<StageState>;
