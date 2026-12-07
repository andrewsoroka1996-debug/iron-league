import { prepareInterseasonAdminView } from './interseason-admin-view.mjs';
import { interseasonResultsEnabled } from './interseason-result-contract.mjs';
const check=(ok,why)=>{if(!ok)throw new Error(`Interseason replacement: ${why}`);};
const id=x=>typeof x==='string'&&x.length<=128&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x);
const validCommand=c=>c?.kind==='replace-player'&&id(c.outgoingId)&&id(c.incomingId)&&c.outgoingId!==c.incomingId;
export function interseasonReplacementEnabled(env){return interseasonResultsEnabled(env)&&env?.IRON_LEAGUE_INTERSEASON_REPLACEMENT_ENABLED==='true';}
export function parseInterseasonReplacementRequest(body){
  check(body&&typeof body==='object'&&!Array.isArray(body),'request');
  const {mode,slug,expectedRevision,command,reason,previewHash}=body;
  check(['preview','apply'].includes(mode)&&typeof slug==='string'&&slug.length>=3&&slug.length<=90&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&Number.isInteger(expectedRevision)&&expectedRevision>=0&&expectedRevision<=2147483646&&validCommand(command),'command');
  const cleanReason=typeof reason==='string'?reason.trim():'';
  check(cleanReason.length>=3&&cleanReason.length<=500&&!/[\x00-\x1f\x7f]/.test(cleanReason),'reason');
  check(mode==='preview'||typeof previewHash==='string'&&/^[a-f0-9]{64}$/.test(previewHash),'preview hash');
  return {mode,slug,expectedRevision,command:{kind:'replace-player',outgoingId:command.outgoingId,incomingId:command.incomingId},reason:cleanReason,previewHash:mode==='apply'?previewHash:null};
}
export function planInterseasonReplacement(snapshot,command,directory,previouslyPlayed=false){
  const before=prepareInterseasonAdminView(snapshot);
  check(before.status==='active'&&before.revision<2147483647,'active tournament required');
  check(validCommand(command),'command');
  const {outgoingId:old,incomingId:next}=command;
  const previousParticipant=snapshot.participants.find(p=>p.player_id===old);
  check(previousParticipant&&!snapshot.participants.some(p=>p.player_id===next),'roster');
  check(Array.isArray(directory)&&directory.length>0,'catalog unavailable');
  const candidates=directory.filter(p=>p.id===next);
  check(candidates.length===1&&typeof candidates[0].nickname==='string'&&candidates[0].nickname.length>=1&&candidates[0].nickname.length<=128&&candidates[0].nickname===candidates[0].nickname.trim()&&!/[\x00-\x1f\x7f]/.test(candidates[0].nickname),'candidate');
  const newParticipant={...previousParticipant,player_id:next,display_name_snapshot:candidates[0].nickname};
  const swap=x=>x===old?next:x;
  const involves=g=>g.player_a_id===old||g.player_b_id===old;
  check(previouslyPlayed===false&&!snapshot.games.some(g=>involves(g)&&g.status==='approved')&&!snapshot.ties.some(t=>t.tie_break_winner_player_id===old),'player already played');
  const seeds=snapshot.ties.flatMap(t=>['a','b'].filter(side=>t[`source_${side}_kind`]==='seed'&&t[`source_${side}_player_id`]===old).map(side=>({tieKey:t.tie_key,side})));
  check(seeds.length===1&&/^U1-/.test(seeds[0].tieKey),'seed');
  const ties=snapshot.ties.map(t=>t.tie_key===seeds[0].tieKey?{...t,[`source_${seeds[0].side}_player_id`]:next}:t);
  const participants=snapshot.participants.map(p=>p.player_id===old?newParticipant:p);
  const games=snapshot.games.map(g=>{
    if(!involves(g))return g;
    check(g.status==='scheduled'&&g.goals_a===null&&g.goals_b===null,'played game');
    return {...g,player_a_id:swap(g.player_a_id),player_b_id:swap(g.player_b_id)};
  });
  const afterSnapshot={...snapshot,tournament:{...snapshot.tournament,revision:before.revision+1},participants,ties,games};
  const after=prepareInterseasonAdminView(afterSnapshot);
  const changedTies=[];
  for(const [i,b] of before.nodes.entries()){
    const a=after.nodes[i];
    check(a.id===b.id&&a.status===b.status&&a.playerA===swap(b.playerA)&&a.playerB===swap(b.playerB)&&a.winnerId===swap(b.winnerId)&&a.loserId===swap(b.loserId)&&a.aggregateA===b.aggregateA&&a.aggregateB===b.aggregateB,'unexpected bracket change');
    if(a.playerA!==b.playerA||a.playerB!==b.playerB||a.winnerId!==b.winnerId||a.loserId!==b.loserId)changedTies.push({tieKey:b.id,beforePlayerA:b.playerA,beforePlayerB:b.playerB,afterPlayerA:a.playerA,afterPlayerB:a.playerB,status:b.status});
  }
  const changedGames=snapshot.games.flatMap((g,i)=>involves(g)?[{before:g,after:games[i]}]:[]);
  return {previousParticipant,newParticipant,seed:seeds[0],changedGames,changedTies,afterSnapshot};
}
