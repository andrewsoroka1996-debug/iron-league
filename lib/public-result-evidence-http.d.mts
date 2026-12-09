import type {PublicResultCard} from './public-result-evidence.mjs';
export const PUBLIC_PROOF_MAX_BODY:number;
export function checkPublicProofRequest(request:Request):200|403|413|415;
export function readPublicProofRequest(request:Request):Promise<{status:200;card:PublicResultCard}|{status:400|413}>;
export function createPublicProofAdmission(maxActive?:number):()=>null|(()=>void);
export function markPublicProofResponse(headers:Headers):void;
