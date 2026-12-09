import {resultV2Enabled} from './player-result-v2-gate';
import {PUBLIC_RESULT_EVIDENCE_IMPLEMENTED} from './public-result-evidence.mjs';
// Independent write switch; public read switch is deliberately not required.
export function manualResultEvidenceEnabled(env:Readonly<Record<string,string|undefined>>,implemented=PUBLIC_RESULT_EVIDENCE_IMPLEMENTED){
 return implemented===true&&env.IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY==='true'&&env.IRON_LEAGUE_MANUAL_RESULT_EVIDENCE_ENABLED==='true'&&resultV2Enabled(env);
}
