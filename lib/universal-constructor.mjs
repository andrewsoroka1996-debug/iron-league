// Shared preview and server publication boundary. Only input configuration is
// accepted; the authoritative topology is rebuilt using U2 R1, never deserialized.
import {isUniversalId,isUniversalPlayerId,parseStageRules} from './universal-tournament-contract.mjs';
import {exactKeys,requireCondition,freeze} from './universal-draw-calendar.mjs';
import {createStageDraft,publishStage} from './universal-stage-engine.mjs';
import {createTournamentDraft} from './universal-tournament-engine.mjs';
export const PREVIEW_ORG='00000000-0000-4000-8000-000000000001';
const idFor=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const required=['requestId','title','name','rules','playerIds'];
const optional=['draw','groups','roundSeries','bronzeSeries','technical'];
export function prepareUniversalConstructor(raw,organizationId,allowedPlayerIds,scope=null) {
  requireCondition(exactKeys(raw,required,optional)&&isUniversalId(organizationId)&&
    typeof raw.requestId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(raw.requestId),'REQUEST_INVALID');
  requireCondition(!Object.hasOwn(raw,'technical')||(raw.technical===true&&!scope),'TECHNICAL_MODE_INVALID');
  const rules=parseStageRules(raw.rules);
  requireCondition(rules&&Array.isArray(raw.playerIds)&&raw.playerIds.length===rules.participantCount&&
    [...raw.playerIds].every(isUniversalPlayerId)&&new Set(raw.playerIds).size===raw.playerIds.length,'ROSTER_INVALID');
  requireCondition(Array.isArray(allowedPlayerIds)&&raw.playerIds.every(id=>allowedPlayerIds.includes(id)),'PLAYER_UNKNOWN');
  const tournamentId=scope?.tournamentId??raw.requestId;
  const stageId=scope?raw.requestId:idFor(100);
  createTournamentDraft({organizationId,tournamentId,title:raw.title});
  const entries=raw.playerIds.map((playerId,i)=>({id:scope?(Object.hasOwn(scope.entryIds,playerId)?scope.entryIds[playerId]:scope.newId()):idFor(i+1),playerId}));
  requireCondition(entries.every(e=>isUniversalId(e.id))&&new Set(entries.map(e=>e.id)).size===entries.length,'ENTRY_ID_INVALID');
  const byPlayer=new Map(entries.map(e=>[e.playerId,e.id]));
  const convert=id=>{requireCondition(byPlayer.has(id),'DRAW_PLAYER_UNKNOWN');return byPlayer.get(id);};
  requireCondition(typeof raw.name==='string','STAGE_NAME');
  const input={organizationId,tournamentId,stageId,name:raw.name,rules,entries};
  if(Object.hasOwn(raw,'draw')){
    requireCondition(Array.isArray(raw.draw)&&raw.draw.length<=64,'DRAW_INVALID');
    input.draw=raw.draw.map(id=>id===null?null:convert(id));
  }
  if(Object.hasOwn(raw,'groups')){
    requireCondition(Array.isArray(raw.groups)&&raw.groups.length<=32&&raw.groups.every(g=>Array.isArray(g)&&g.length<=64),'GROUPS_INVALID');
    input.groups=raw.groups.map(g=>g.map(convert));
  }
  if(Object.hasOwn(raw,'roundSeries'))input.roundSeries=raw.roundSeries;
  if(Object.hasOwn(raw,'bronzeSeries'))input.bronzeSeries=raw.bronzeSeries;
  const stage=publishStage(createStageDraft(input),0);
  // Materialized decisions, including default draw/group order, are frozen.
  const configuration={requestId:raw.requestId,title:raw.title,name:stage.plan.name,rules:stage.plan.rules,playerIds:[...raw.playerIds],
    ...(raw.technical===true?{technical:true}:{}),
    ...(stage.plan.draw?{draw:stage.plan.draw.map(id=>id===null?null:entries.find(e=>e.id===id).playerId),roundSeries:stage.plan.roundSeries,
      ...(stage.plan.bronzeSeries?{bronzeSeries:stage.plan.bronzeSeries}:{})}:{}),
    ...(stage.plan.groups?{groups:stage.plan.groups.map(g=>g.map(id=>entries.find(e=>e.id===id).playerId))}:{})};
  const counts={participants:entries.length,slots:stage.nodes.length,byes:stage.nodes.filter(n=>n.status==='bye').length,
    ready:stage.nodes.filter(n=>n.status==='ready'||n.status==='open').length,waiting:stage.nodes.filter(n=>n.status==='waiting').length,
    games:stage.nodes.reduce((sum,n)=>sum+n.games.length,0)};
  return freeze({configuration,stage,counts});
}
export function constructorPreviewEnabled(env) {
  return env?.NODE_ENV==='development'&&env?.IRON_LEAGUE_UNIVERSAL_PREVIEW_ENABLED==='true';
}
export function constructorPublicationEnabled(env) {
  return env?.NODE_ENV==='production'&&env?.VERCEL_ENV==='production'&&
    env?.IRON_LEAGUE_UNIVERSAL_PUBLISH_ENABLED==='true'&&env?.IRON_LEAGUE_UNIVERSAL_SCHEMA_VERIFIED==='true'&&
    isUniversalId(env?.IRON_LEAGUE_UNIVERSAL_PILOT_ORG_ID)&&
    env?.IRON_LEAGUE_E2E_TEST_ONLY!=='true'&&env?.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED!=='true';
}
