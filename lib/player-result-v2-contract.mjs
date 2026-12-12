// Shared browser/server validation. No credentials, Node APIs or network.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pid=/^[a-z0-9-]{1,80}$/;
const exact=(v,re)=>typeof v==='string'&&!/[\r\n]/.test(v)&&re.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const goal=v=>Number.isInteger(v)&&v>=0&&v<=99;
const generation=v=>exact(v,/^(0|[1-9][0-9]{0,18})$/)&&BigInt(v)<=BigInt('9223372036854775807');
export function parseResultTargetKey(key){
  if(typeof key!=='string'||/[\r\n]/.test(key))return null;
  const parts=key.split(':');
  if(parts.length===2&&parts[0]==='season'&&exact(parts[1],/^[A-Za-z0-9_-]{1,128}$/))return {kind:'season',matchId:parts[1]};
  if(parts.length===4&&parts[0]==='interseason'&&exact(parts[1],uuid)&&exact(parts[2],/^[ULG][1-9][0-9]?-[1-9][0-9]?$/)&&['1','2'].includes(parts[3]))return {kind:'interseason',tournamentId:parts[1],tieKey:parts[2],legNumber:Number(parts[3])};
  return null;
}
export function validResultReason(reason){
  if(typeof reason!=='string'||reason!==reason.trim()||reason.length<12||reason.length>1000)return false;
  const words=reason.match(/[\p{L}]{2,}/gu)??[];
  return words.length>=3&&new Set(words.map(w=>w.toLocaleLowerCase())).size>=3&&!/([\p{L}])\1{7,}/iu.test(reason);
}
// Private, plain-text comment. Newlines and tabs are allowed; no control codes or lone surrogates.
export const RESULT_COMMENT_MAX_LENGTH=1000;
export function validResultComment(value){
  return typeof value==='string'&&value===value.trim()&&value.length>0&&[...value].length<=RESULT_COMMENT_MAX_LENGTH&&!/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\uD800-\uDFFF]/u.test(value);
}
// A submitted score is always in official A/B orientation (home/away for season).
// The browser cannot select the author, storage path, state, or official mutation.
export function parseResultDraft(raw){
  const keys=['key','generation','playerA','playerB','goalsA','goalsB','previousId','reason'];
  if(!object(raw))return null;
  if(Object.hasOwn(raw,'comment'))keys.push('comment');
  if(Object.keys(raw).length!==keys.length||keys.some(k=>!Object.hasOwn(raw,k))||
    !parseResultTargetKey(raw.key)||!generation(raw.generation)||!exact(raw.playerA,pid)||!exact(raw.playerB,pid)||raw.playerA===raw.playerB||
    !goal(raw.goalsA)||!goal(raw.goalsB)||(raw.previousId!==null&&!exact(raw.previousId,uuid))||
    (raw.reason!==null&&!validResultReason(raw.reason))||
    (Object.hasOwn(raw,'comment')&&raw.comment!==null&&!validResultComment(raw.comment)))return null;
  return Object.fromEntries(keys.map(k=>[k,raw[k]]));
}

export const resultUuid=value=>exact(value,uuid);
export const resultPlayerId=value=>exact(value,pid);
export function resultCardKey(game){
  if(!object(game)||game.status!=='scheduled')return null;
  const key=game.source==='season'&&game.season===4?`season:${game.matchId}`:game.source==='interseason'?`interseason:${game.matchId}`:null;
  const target=parseResultTargetKey(key);
  if(!target)return null;
  if(target.kind==='interseason'&&(game.competitionKey!==`interseason:${target.tournamentId}`||game.seriesId!==target.tieKey||game.leg!==target.legNumber))return null;
  return key;
}
export function parseOwnerResultCommand(raw){
  if(!object(raw))return null;
  const keys=Object.keys(raw),only=(...allowed)=>keys.length===allowed.length&&allowed.every(k=>Object.hasOwn(raw,k));
  if(raw.mode==='snapshot'&&only('mode','key')&&parseResultTargetKey(raw.key))return {mode:'snapshot',key:raw.key};
  if(raw.mode==='history'&&only('mode'))return {mode:'history'};
  if(['inspect','cancel','evidence'].includes(raw.mode)&&only('mode','id')&&resultUuid(raw.id))return {mode:raw.mode,id:raw.id};
  return null;
}
export function validResultDecisionReason(value){return typeof value==='string'&&value===value.trim()&&value.length>=8&&value.length<=500&&/[\p{L}\p{N}]/u.test(value);}
export function parseAdminResultCommand(raw){
  if(!object(raw))return null;
  const keys=Object.keys(raw),only=(...allowed)=>keys.length===allowed.length&&allowed.every(k=>Object.hasOwn(raw,k));
  if(raw.mode==='list'&&only('mode','filter')&&['pending','reserved','history'].includes(raw.filter))return {mode:'list',filter:raw.filter};
  if(['inspect','evidence','approve'].includes(raw.mode)&&only('mode','id')&&resultUuid(raw.id))return {mode:raw.mode,id:raw.id};
  if(['reject','cancel'].includes(raw.mode)&&only('mode','id','reason')&&resultUuid(raw.id)&&validResultDecisionReason(raw.reason))return {mode:raw.mode,id:raw.id,reason:raw.reason};
  return null;
}
export function resultSnapshotMatches(target,game,playerId){
 return object(target)&&target.key===resultCardKey(game)&&generation(target.generation)&&typeof target.pending==='boolean'&&typeof target.busy==='boolean'&&
   (target.previousId===null||resultUuid(target.previousId))&&(target.ownReservedId===null||(target.busy&&resultUuid(target.ownReservedId)))&&
   target.playerA===(game.home?playerId:game.opponentId)&&target.playerB===(game.home?game.opponentId:playerId)&&target.playerA!==target.playerB;
}
export const RESULT_STATE_LABELS=Object.freeze({reserved:'Незавершене подання',pending:'Очікує перевірки',amended:'Замінено новою версією',rejected:'Відхилено',approved:'Підтверджено',superseded:'Стан матчу змінився',cancelled:'Скасовано'});
