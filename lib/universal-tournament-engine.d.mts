import type {StageInput} from './universal-draw-calendar.mjs';
import type {StageState,StageCommand,Receipt} from './universal-stage-engine.mjs';
export type TournamentInput={organizationId:string;tournamentId:string;title:string};
export type TournamentState=TournamentInput&{status:'draft'|'published'|'completed';revision:number;stages:{sourceIds:string[];stage:Readonly<StageState>}[];receipts:Receipt[]};
type Header={id:string;expectedRevision:number};
export type TournamentCommand=Header&(
 {kind:'add_stage';input:StageInput;sourceIds:string[]}|
 {kind:'replace_draft';input:StageInput;sourceIds:string[];expectedStageRevision:number}|
 {kind:'publish_stage';stageId:string;expectedStageRevision:number}|
 {kind:'stage_command';stageId:string;command:StageCommand}|
 {kind:'finalize_tournament'}
);
export function createTournamentDraft(input:TournamentInput):Readonly<TournamentState>;
export function eligibleSourcePlayers(organizationId:string,sources:StageState[]):Readonly<string[]>;
export function applyTournamentCommand(t:TournamentState,command:TournamentCommand):Readonly<TournamentState>;
