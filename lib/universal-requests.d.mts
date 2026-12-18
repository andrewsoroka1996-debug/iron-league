import type {GameResult,SeriesFormat} from './universal-tournament-contract.mjs';
import type {OfficialRequest} from './universal-official-stage.mjs';
export const EVIDENCE_LIMIT:number;
export const REQUEST_MAX_BODY:number;
export const REJECTION_REASONS:readonly ['wrong_score','wrong_match','proof_invalid','other'];
export type Reason=(typeof REJECTION_REASONS)[number];
export type Score={goalsA:number;goalsB:number;decider:GameResult['decider'];winnerSide:GameResult['winnerSide']};
export type SubmitRequest=Score&{op:'submit';playerId:string;orgId:string;gameId:string;gameRevision:number;id:string;previousId:string|null;comment:string|null};
export type UniversalRequest=SubmitRequest|{op:'matches'|'history';playerId:string;page:number}|{op:'player_evidence';playerId:string;id:string}|
 {op:'queue';orgId:string;page:number;tournamentId:string|null;filter:'pending'|'history'}|
 {op:'inspect'|'admin_evidence'|'preview';orgId:string;id:string}|
 {op:'policy_read';orgId:string;tournamentId:string}|{op:'policy_set';orgId:string;tournamentId:string;revision:number;required:boolean}|
 {op:'reject';orgId:string;id:string;reason:Reason}|{op:'approve';orgId:string;id:string;revision:number;stageRevision:number};
type Display={orgId:string;organization:string;tournamentId:string;tournament:string;stageId:string;stage:string;gameId:string;gameRevision:number;nodeKey:string;number:number;playerA:string;playerB:string;nameA:string;nameB:string};
export type Match=Display&{round:number;series:SeriesFormat;kind:string;slotStatus:string;stageStatus:string;tournamentStatus:string;tournamentRevision:number;stageRevision:number;requiredEvidence:boolean;homeSide:'A'|'B';status:GameResult['status'];goalsA:number|null;goalsB:number|null;decider:GameResult['decider'];winnerSide:GameResult['winnerSide'];pendingId:string|null;pendingGoalsA:number|null;pendingGoalsB:number|null};
export type Submission=Display&Score&{id:string;authorPlayer:string;state:'pending'|'superseded'|'rejected'|'approved'|'stale';previousId:string|null;createdAt:string;reason:Reason|null;hadEvidence:boolean;evidenceAvailable:boolean;comment:string|null};
export type EvidencePolicy={required:boolean;revision:number;status:string};
export type ApprovalPreview={revision:number;stageRevision:number;changes:{key:string;before:string;after:string}[]};
export function submissionsEnabled(e:Readonly<Record<string,string|undefined>>):boolean;
export function parseUniversalRequest(v:unknown):UniversalRequest|null;
export function proposalFromReceipt(row:unknown,scope:{orgId:string;id:string},revision:number,stageRevision:number):Extract<OfficialRequest,{op:'preview'|'apply'}>|null;
export function validEvidenceBytes(bytes:unknown):boolean;
