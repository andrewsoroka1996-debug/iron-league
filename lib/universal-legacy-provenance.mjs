// Read adapter for existing result keys: does not change historic data, statuses,
// or existing player-result-v2 parser. A consumer can normalize provenance when
// building U3 read models; no production consumer is enabled in U1.
import {isUniversalId} from './universal-tournament-contract.mjs';
import {parseResultTargetKey} from './player-result-v2-contract.mjs';
export function legacyGameReference(key) {
  const parsed=parseResultTargetKey(key);
  if(!parsed)return null;
  if(parsed.kind==='season')return {source:'season',key:'season:'+parsed.matchId,matchId:parsed.matchId};
  return {source:'interseason',key:'interseason:'+parsed.tournamentId+':'+parsed.tieKey+':'+parsed.legNumber,
    tournamentId:parsed.tournamentId,tieKey:parsed.tieKey,legNumber:parsed.legNumber};
}
// Fail on duplicate facts, do not silently double-count or discard conflicts.
export function uniqueGameReferences(references) {
  if(!Array.isArray(references))throw new TypeError('Expected references');
  const seen=new Set();
  for(const ref of references) {
    if(!ref||typeof ref.key!=='string'||!['season','interseason','universal'].includes(ref.source)||!ref.key.startsWith(ref.source+':')||seen.has(ref.key))
      throw new TypeError('Invalid or duplicate game provenance');
    const parts=ref.key.split(':');
    if(ref.source==='universal' ? !(parts.length===3&&isUniversalId(parts[1])&&isUniversalId(parts[2])) : !legacyGameReference(ref.key))
      throw new TypeError('Invalid game provenance key');
    seen.add(ref.key);
  }
  return [...references];
}
