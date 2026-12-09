import {accountWriteEnabled} from './player-account-request-policy';
import {playerCabinetEnabled} from './player-cabinet-interseason.mjs';
import {RESULT_V2_IMPLEMENTED} from './player-result-request-v2.mjs';
import {interseasonResultsEnabled} from './interseason-result-contract.mjs';
import {parseResultTargetKey} from './player-result-v2-contract.mjs';
import {PUBLIC_RESULT_EVIDENCE_IMPLEMENTED} from './public-result-evidence.mjs';
export function resultV2Enabled(env:Readonly<Record<string,string|undefined>>,implemented=RESULT_V2_IMPLEMENTED,evidenceImplemented=PUBLIC_RESULT_EVIDENCE_IMPLEMENTED){
 return implemented===true&&evidenceImplemented===true&&env.IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY==='true'&&env.IRON_LEAGUE_PLAYER_RESULT_V2_SCHEMA_READY==='true'&&env.IRON_LEAGUE_ADMIN_DISCORD_REQUIRED==='true'&&accountWriteEnabled(env,true)&&playerCabinetEnabled(env);
}
export function resultTargetEnabled(env:Readonly<Record<string,string|undefined>>,key:string){
 const t=parseResultTargetKey(key);return !!t&&(t.kind==='season'||interseasonResultsEnabled(env));
}
