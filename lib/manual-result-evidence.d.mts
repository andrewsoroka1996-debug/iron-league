import type {PublicResultCard} from './public-result-evidence.mjs';
export type ManualEvidenceDraft={card:PublicResultCard;generation:string};
export type ManualEvidenceActor={userId:string;discordId:string};
export type ManualEvidenceOperation=ManualEvidenceDraft&{id:string;actor:ManualEvidenceActor;path:string;sha256:string;bytes:number};
export function parseManualEvidenceDraft(raw:unknown):ManualEvidenceDraft|null;
export function attachManualResultEvidence(enabled:boolean,actor:ManualEvidenceActor,raw:unknown,bytes:Uint8Array,mime:string,deps:{optimize:(bytes:Uint8Array,mime:string)=>Promise<Uint8Array>;reserve:(op:ManualEvidenceOperation)=>Promise<unknown>;upload:(bucket:string,path:string,bytes:Uint8Array)=>Promise<unknown>;finalize:(op:ManualEvidenceOperation)=>Promise<unknown>;inspect:(op:ManualEvidenceOperation)=>Promise<unknown>}):Promise<{status:'disabled'|'invalid'}|{status:'ready'|'uncertain';receiptId:string}>;
