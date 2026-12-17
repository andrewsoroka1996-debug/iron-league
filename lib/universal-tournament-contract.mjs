// U1: pure contracts. No I/O, feature flags, browser authority, or legacy writes.
export const UNIVERSAL_CONTRACT_VERSION = 1;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pid = /^[a-z0-9-]{1,80}$/;
const snowflake = /^[0-9]{17,20}$/;
const exact = (v, re) => typeof v === 'string' && !/[\r\n]/.test(v) && re.test(v);
export const isUniversalId = v => exact(v, uuid);
export const isUniversalPlayerId = v => exact(v, pid);
const integer = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const record = v => v !== null && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const only = (v, keys) => record(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const oneOf = (value, allowed) => allowed.includes(value);
const invalid = () => { throw new TypeError('Invalid universal tournament contract'); };

export const STAGE_FORMATS = Object.freeze(['single_elimination','league','groups']);
export const SERIES_FORMATS = Object.freeze(['single','aggregate_two','best_of_three','best_of_five']);
export const TIE_BREAKS = Object.freeze(['goal_difference','goals_for','wins','head_to_head']);
export const DEFAULT_STAGE_RULES = Object.freeze({
  version:1, format:'single_elimination', participantCount:4,
  series:'single', finalSeries:'single', thirdPlace:false, autoOpen:true,
});
export const DEFAULT_TABLE_RULES = Object.freeze({
  points:Object.freeze({win:3,draw:1,loss:0}),
  tieBreaks:Object.freeze(['goal_difference','goals_for']),
});
// All input is a versioned, explicit snapshot. Rank ties unresolved by these
// criteria are decided by an organizer; no hidden roster-index tiebreak.
export function parseStageRules(raw) {
  if (!record(raw) || raw.version !== 1 || !oneOf(raw.format, STAGE_FORMATS)) return null;
  const common=['version','format','participantCount'];
  if (!integer(raw.participantCount, raw.format==='single_elimination'?4:2, 64)) return null;
  if (raw.format==='single_elimination') {
    if (!only(raw,[...common,'series','finalSeries','thirdPlace','autoOpen']) ||
      !oneOf(raw.series,SERIES_FORMATS) || !oneOf(raw.finalSeries,SERIES_FORMATS) ||
      typeof raw.thirdPlace!=='boolean' || typeof raw.autoOpen!=='boolean') return null;
    return {...raw};
  }
  const keys=[...common,'circles','points','tieBreaks',...(raw.format==='groups'?['groupSizes']:[])];
  if (!only(raw,keys) || !integer(raw.circles,1,4) || !only(raw.points,['win','draw','loss']) ||
    !Object.values(raw.points).every(v=>integer(v,0,100)) ||
    !Array.isArray(raw.tieBreaks) || raw.tieBreaks.length>TIE_BREAKS.length ||
    ![...raw.tieBreaks].every(v=>oneOf(v,TIE_BREAKS)) || new Set(raw.tieBreaks).size!==raw.tieBreaks.length) return null;
  if(raw.format==='groups' && (!Array.isArray(raw.groupSizes) || raw.groupSizes.length<2 || raw.groupSizes.length>32 ||
    ![...raw.groupSizes].every(n=>integer(n,2,64)) || raw.groupSizes.reduce((sum,n)=>sum+n,0)!==raw.participantCount)) return null;
  return {...raw,points:{...raw.points},tieBreaks:[...raw.tieBreaks],...(raw.format==='groups'?{groupSizes:[...raw.groupSizes]}:{})};
}

// Game result is distinct from the tie winner and from a bracket BYE.
// These are official snapshots only; a draft submission never uses this API.
const scored = v => integer(v,0,99);
export function parseGameResult(raw) {
  if(!only(raw,['status','goalsA','goalsB','decider','winnerSide'])) return null;
  const {status,goalsA:a,goalsB:b,decider,winnerSide}=raw;
  const empty = a===null && b===null && decider===null && winnerSide===null;
  if(oneOf(status,['scheduled','closed_unplayed','cancelled'])) return empty?{...raw}:null;
  if(status==='technical_score') {
    return scored(a)&&scored(b)&&a!==b&&decider===null&&winnerSide===(a>b?'A':'B')?{...raw}:null;
  }
  if(status!=='played'||!scored(a)||!scored(b))return null;
  if(a!==b) return decider===null&&winnerSide===(a>b?'A':'B')?{...raw}:null;
  if(decider===null) return winnerSide===null?{...raw}:null;
  return oneOf(decider,['penalties','golden_goal','organizer_rule'])&&oneOf(winnerSide,['A','B'])?{...raw}:null;
}
export function resultEffects(raw) {
  const r=parseGameResult(raw);if(!r) return invalid();
  const table = r.status==='played'||r.status==='technical_score';
  return {table,realGame:r.status==='played',terminal: r.status!=='scheduled',
    // A closed unplayed or cancelled game does not decide the tie.
    gameWinner:r.winnerSide};
}

// Only identity references. No nickname, Discord ID, email, or duplicated card.
export function canonicalPlayerReference(playerId, sources) {
  if(!isUniversalPlayerId(playerId)||!Array.isArray(sources))return null;
  const found=sources.filter(s=>record(s)&&s.id===playerId);
  if(found.length!==1||!oneOf(found[0].source,['legacy','dynamic']))return null;
  return {playerId,source:found[0].source};
}

// Pure decision used by future server commands with VERIFIED server/DB facts.
// Not a replacement for DB check + transaction lock. No platform-owner bypass.
export function canManageOrganization(input={}) {
  if(!record(input))return false;
  const {actor,organization,membership,ownerOnly=false}=input;
  return record(actor)&&record(organization)&&record(membership)&&
    isUniversalId(actor.userId)&&exact(actor.discordId,snowflake)&&actor.verified===true&&actor.erasureAllowed===true&&
    isUniversalId(organization.id)&&organization.status==='active'&&
    membership.organizationId===organization.id&&membership.userId===actor.userId&&membership.discordId===actor.discordId&&
    membership.revoked===false&&typeof ownerOnly==='boolean'&&
    (membership.role==='owner'||(!ownerOnly&&membership.role==='admin'));
}

// Source discriminator is mandatory: never reuse old result target keys for
// universal games. This is provenance, NOT a submit/approve route.
export function universalGameKey(organizationId, gameId) {
  if(!isUniversalId(organizationId)||!isUniversalId(gameId))return invalid();
  return 'universal:'+organizationId+':'+gameId;
}
