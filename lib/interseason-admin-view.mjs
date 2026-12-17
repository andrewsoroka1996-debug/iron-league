import { preparePublishedInterseasonView } from './interseason-public-bracket.mjs';
import { parseInterseasonResultRequest } from './interseason-result-contract.mjs';

const playable = new Set(['ready', 'in-progress', 'tie-break-required', 'complete']);
const open = new Set(['ready', 'in-progress']);
const check = (ok, message) => { if (!ok) throw new Error(`Interseason admin view: ${message}`); };
export function prepareInterseasonAdminView(snapshot) {
  const { tournament: t, participants, ties, games } = snapshot;
  check(t.kind === 'double_elimination' && ['active', 'completed'].includes(t.status), 'event status');
  check(typeof t.slug === 'string' && t.slug.length >= 3 && t.slug.length <= 90 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.slug), 'slug');
  check(Number.isInteger(t.revision) && t.revision >= 0 && t.revision <= 2147483647, 'revision');
  const view = preparePublishedInterseasonView(t, participants, ties, games);
  check(view.finished === (t.status === 'completed') && (t.champion_player_id ?? null) === view.championId && (t.finalist_player_id ?? null) === view.finalistId, 'completion');
  const byTie = new Map();
  for (const g of games) {
    const bucket = byTie.get(g.tie_key) || [];
    bucket.push(g); byTie.set(g.tie_key, bucket);
  }
  const nodes = view.nodes.map(n => {
    const rows = (byTie.get(n.id) || []).slice().sort((a,b) => a.leg_number - b.leg_number);
    check(rows.length === (playable.has(n.status) ? n.legs : n.status === 'disqualified' ? n.approvedLegs : 0), 'incomplete schedule');
    const matches = rows.map(g => ({ tie_key:g.tie_key, leg_number:g.leg_number, player_a_id:g.player_a_id,
      player_b_id:g.player_b_id, goals_a:g.goals_a, goals_b:g.goals_b, status:g.status }));
    return {...n, matches};
  });
  return {slug:t.slug, title:t.title, revision:t.revision, status:t.status, names:view.names, nodes,
    championId:view.championId, finalistId:view.finalistId,
    counts:{approved:games.filter(g=>g.status==='approved').length, scheduled:games.filter(g=>g.status==='scheduled').length,
      waiting:nodes.filter(n=>n.status==='waiting').length, unresolved:nodes.filter(n=>n.status==='tie-break-required').length}};
}
export function canApproveInterseasonGame(view, node, game) {
  return view.status === 'active' && view.revision < 2147483647 && open.has(node.status) && game.status === 'scheduled' &&
    node.matches.some(g => g.tie_key === game.tie_key && g.leg_number === game.leg_number && g.player_a_id === game.player_a_id && g.player_b_id === game.player_b_id && g.status === 'scheduled');
}
export function makeInterseasonAdminCommand(view, node, game, a, b) {
  check(canApproveInterseasonGame(view,node,game), 'game not open');
  check(typeof a === 'string' && typeof b === 'string' && /^\d{1,2}$/.test(a) && /^\d{1,2}$/.test(b), 'score');
  return parseInterseasonResultRequest({slug:view.slug, expectedRevision:view.revision, command:{kind:'approve-game',tieKey:game.tie_key,
    legNumber:game.leg_number,playerA:game.player_a_id,playerB:game.player_b_id,goalsA:Number(a),goalsB:Number(b)}});
}
export function filterInterseasonAdminNodes(view, bracket, round, status, query) {
  const q = query.trim().toLocaleLowerCase('uk');
  return view.nodes.filter(n => (!bracket || n.bracket === bracket) && (!round || n.round === Number(round)) &&
    (!status || (status === 'open' ? open.has(n.status) : n.status === status)) &&
    (!q || [n.id,n.playerA,n.playerB,view.names[n.playerA],view.names[n.playerB]].some(v=>typeof v==='string' && v.toLocaleLowerCase('uk').includes(q))));
}
