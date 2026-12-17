import { prepareInterseasonAdminView } from './interseason-admin-view.mjs';
import { preparePublishedInterseasonView } from './interseason-public-bracket.mjs';
import { interseasonResultsEnabled, parseInterseasonResultRequest } from './interseason-result-contract.mjs';
const requireThat = (condition, message) => { if (!condition) throw new Error(`Interseason revert: ${message}`); };
const key = g => `${g.tie_key}:${g.leg_number}`;
const playable = new Set(['ready','in-progress','tie-break-required','complete']);
export function interseasonRevertEnabled(env) {
  return interseasonResultsEnabled(env) && env?.IRON_LEAGUE_INTERSEASON_REVERT_ENABLED === 'true';
}
export function parseInterseasonRevertRequest(body) {
  requireThat(body && typeof body === 'object' && !Array.isArray(body), 'request');
  const {mode, slug, expectedRevision, command, reason, previewHash} = body;
  requireThat(mode === 'preview' || mode === 'apply', 'mode');
  requireThat(command?.kind === 'revert-game', 'command');
  const validated = parseInterseasonResultRequest({slug,expectedRevision,command:{...command,kind:'approve-game',goalsA:command.goalsA,goalsB:command.goalsB}});
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  requireThat(cleanReason.length >= 3 && cleanReason.length <= 500 && !/[\x00-\x1f\x7f]/.test(cleanReason), 'reason');
  requireThat(mode === 'preview' || (typeof previewHash === 'string' && /^[a-f0-9]{64}$/.test(previewHash)), 'preview hash');
  return {mode,slug:validated.slug,expectedRevision:validated.expectedRevision,command:{...validated.command,kind:'revert-game'},reason:cleanReason,previewHash:mode==='apply'?previewHash:null};
}
export function planInterseasonRevert(snapshot, command) {
  const before = prepareInterseasonAdminView(snapshot);
  requireThat(before.status === 'active' && before.revision < 2147483647, 'active tournament required');
  requireThat(command?.kind === 'revert-game', 'command');
  const node = before.nodes.find(n=>n.id===command.tieKey);
  requireThat(node?.status !== 'disqualified','undo disqualification first');
  const game = node?.matches.find(g=>g.leg_number===command.legNumber);
  requireThat(game?.status==='approved' && game.player_a_id===command.playerA && game.player_b_id===command.playerB && game.goals_a===command.goalsA && game.goals_b===command.goalsB, 'stale or unapproved game');
  const previousWinner = snapshot.ties.find(t=>t.tie_key===node.id).tie_break_winner_player_id;
  const ties = snapshot.ties.map(t=>t.tie_key===node.id?{...t,tie_break_winner_player_id:null}:t);
  const updated = snapshot.games.map(g=>key(g)===key(game)?{...g,status:'scheduled',goals_a:null,goals_b:null}:g);
  // Re-evaluate from ALL remaining approved games. A stale dependent result
  // is an error in the canonical adapter, never deleted or silently moved.
  let after;
  try { after=preparePublishedInterseasonView(snapshot.tournament,snapshot.participants,ties,updated.filter(g=>g.status==='approved')); }
  catch { throw new Error('Interseason revert: dependent approved result or deciding winner blocks cancellation'); }
  requireThat(!after.finished, 'unexpected completion');
  const expected=new Map(after.nodes.filter(n=>playable.has(n.status)).flatMap(n=>Array.from({length:n.legs},(_,i)=>[`${n.id}:${i+1}`,{a:i===0?n.playerA:n.playerB,b:i===0?n.playerB:n.playerA}])));
  const removedGames=[];
  const kept=[];
  for(const g of updated){
    if(g.status==='approved' && after.nodes.some(n=>n.id===g.tie_key&&n.status==='disqualified')) {kept.push(g);continue;}
    const slot=expected.get(key(g));
    if(!slot){ requireThat(g.status==='scheduled' && key(g)!==key(game),'dependent approved result'); removedGames.push(g); continue; }
    requireThat(g.player_a_id===slot.a && g.player_b_id===slot.b,'unexpected participant change');
    expected.delete(key(g)); kept.push(g);
  }
  requireThat(expected.size===0,'unexpected newly available match');
  const checked=prepareInterseasonAdminView({...snapshot,ties,games:kept});
  const changedTies=checked.nodes.flatMap((n,i)=>{
    const b=before.nodes[i];
    return ['status','playerA','playerB','winnerId','loserId','aggregateA','aggregateB'].some(k=>b[k]!==n[k])?[{tieKey:n.id,beforeStatus:b.status,afterStatus:n.status,beforePlayerA:b.playerA,beforePlayerB:b.playerB,afterPlayerA:n.playerA,afterPlayerB:n.playerB,beforeWinner:b.winnerId,afterWinner:n.winnerId,beforeAggregate:[b.aggregateA,b.aggregateB],afterAggregate:[n.aggregateA,n.aggregateB]}]:[];
  });
  return {previousGame:game,previousTieBreakWinner:previousWinner??null,removedGames,changedTies};
}
