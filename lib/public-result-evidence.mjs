// Phase 8C review core. No live route or database access. All dependencies must be trusted server adapters.
import { parseResultTargetKey, resultUuid } from './player-result-v2-contract.mjs';
export const PUBLIC_RESULT_EVIDENCE_IMPLEMENTED = false;
export const PROOF_BUCKET = 'iron-result-evidence-v2';
export const PROOF_TTL_SECONDS = 120;
const origin = 'https://mrihbcbmpzenhepaglcm.supabase.co';
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const id = v => typeof v === 'string' && !/[\r\n]/.test(v) && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const score = v => Number.isSafeInteger(v) && v >= 0 && v <= 99;
export const proofGeneration = v => typeof v === 'string' && !/[\r\n]/.test(v) && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= 9223372036854775807n;
export function publicResultEvidenceEnabled(env, implemented = PUBLIC_RESULT_EVIDENCE_IMPLEMENTED) {
  if (implemented !== true || env.NODE_ENV !== 'production' || env.VERCEL_ENV !== 'production' || env.IRON_LEAGUE_RESULT_EVIDENCE_SCHEMA_READY !== 'true' || env.IRON_LEAGUE_PUBLIC_RESULT_EVIDENCE_ENABLED !== 'true' || env.IRON_LEAGUE_E2E_TEST_ONLY === 'true' || env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED === 'true') return false;
  try { const u = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? ''); return u.origin === origin && u.pathname === '/' && !u.username && !u.password && !u.search && !u.hash; } catch { return false; }
}
// A single actual match, never a series, aggregate, team-v-team association pairing or historical archive ID.
// The DB must additionally check season=4 or a published live double-elimination event.
export function parsePublicResultCard(v) {
  const keys = ['key','participantType','a','b','goalsA','goalsB'];
  if (!exact(v,keys) || !['player','team'].includes(v.participantType) || !id(v.a) || !id(v.b) || v.a === v.b || !score(v.goalsA) || !score(v.goalsB)) return null;
  const target = parseResultTargetKey(v.key);
  if (!target || (target.kind === 'interseason' && v.participantType !== 'player')) return null;
  return Object.fromEntries(keys.map(k=>[k,v[k]]));
}
export function seasonalEvidenceCard(season, row) {
  if (season !== 4 || !object(row) || row.status !== 'finished' || !id(row.id)) return null;
  if (Object.hasOwn(row,'season') && row.season !== season) return null;
  if (row.participant_type === 'team' && row.competition !== 'iron-coop-cup') return null;
  return parsePublicResultCard({key:`season:${row.id}`,participantType:row.participant_type,a:row.home_id,b:row.away_id,goalsA:row.home_goals,goalsB:row.away_goals});
}
export function interseasonEvidenceCard(tournament, row) {
  if (!object(tournament) || !object(row) || tournament.kind !== 'double_elimination' || !['active','completed'].includes(tournament.status) || !resultUuid(tournament.id) || row.tournament_id !== tournament.id || row.status !== 'approved') return null;
  return parsePublicResultCard({key:`interseason:${tournament.id}:${row.tie_key}:${row.leg_number}`,participantType:'player',a:row.player_a_id,b:row.player_b_id,goalsA:row.goals_a,goalsB:row.goals_b});
}
const sameCard = (a,b) => a && b && ['key','participantType','a','b','goalsA','goalsB'].every(k=>a[k]===b[k]);
export function proofPath(source, id) {
  if (!resultUuid(id)) return null;
  return source === 'submission' ? `v2/${id}.webp` : source === 'manual' ? `manual/${id}.webp` : null;
}
// Contract for the future atomic DB reader. It returns current official identity and exact current binding,
// not an arbitrary approved request or a user-provided storage path. Never project these private fields to a client.
export function projectCurrentProof(raw, card) {
  if (!exact(raw,['card','generation','binding']) || !sameCard(parsePublicResultCard(raw.card),card) || !proofGeneration(raw.generation)) return null;
  const b=raw.binding;
  if (!exact(b,['id','source','generation','state','path','metadataReady']) || b.state!=='ready' || b.metadataReady!==true || b.generation!==raw.generation || !proofPath(b.source,b.id) || b.path!==proofPath(b.source,b.id)) return null;
  return {id:b.id,source:b.source,generation:b.generation,path:b.path};
}
const sameProof=(a,b)=>a&&b&&['id','source','generation','path'].every(k=>a[k]===b[k]);
function signedUrl(value,path) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const u=new URL(value);
    if(u.origin!==origin || u.pathname!==`/storage/v1/object/sign/${PROOF_BUCKET}/${path}` || u.username || u.password || u.hash || [...u.searchParams.keys()].length!==1 || !u.searchParams.get('token'))return null;
    return u.href;
  } catch { return null; }
}
// Recheck after signing. A cancellation between the two reads prevents returning the URL.
// An already-issued URL can remain valid until its short TTL; this is not immediate revocation.
export async function readPublicResultProof(enabled, raw, deps) {
  if (enabled !== true) return {status:'disabled'};
  const card=parsePublicResultCard(raw); if(!card)return {status:'invalid'};
  try {
    const first=projectCurrentProof(await deps.read(card.key),card);
    if(!first)return {status:'unavailable'};
    const url=signedUrl(await deps.sign(PROOF_BUCKET,first.path,PROOF_TTL_SECONDS),first.path);
    if(!url)return {status:'unavailable'};
    const second=projectCurrentProof(await deps.read(card.key),card);
    if(!sameProof(first,second))return {status:'unavailable'};
    return {status:'ready',url,expiresIn:PROOF_TTL_SECONDS};
  } catch { return {status:'unavailable'}; }
}
// Client validation. The server already checks the exact binding; a malformed response never becomes an image URL.
export function parsePublicProofResponse(raw){
 if(!exact(raw,['status','url','expiresIn'])||raw.status!=='ready'||raw.expiresIn!==PROOF_TTL_SECONDS||typeof raw.url!=='string'||raw.url.length>4096)return null;
 try{
  const u=new URL(raw.url);
  const match=u.pathname.match(/^\/storage\/v1\/object\/sign\/iron-result-evidence-v2\/(v2|manual)\/([0-9a-f-]{36})\.webp$/);
  if(!match||!resultUuid(match[2]))return null;
  const path=proofPath(match[1]==='v2'?'submission':'manual',match[2]);
  const url=signedUrl(raw.url,path);return url?{url,expiresIn:PROOF_TTL_SECONDS}:null;
 }catch{return null;}
}
