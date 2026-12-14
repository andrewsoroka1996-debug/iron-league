import { canApproveInterseasonGame, makeInterseasonAdminCommand } from './interseason-admin-view.mjs';
import { officialResultWouldDraw } from './interseason-result-plan.mjs';

// Client orchestration only. Each official mutation still uses the existing API/CAS.
export function prepareAdminScores(view, node, drafts) {
  if (!Array.isArray(drafts) || drafts.length < 1 || drafts.length > 2 || new Set(drafts.map(d=>d.leg)).size !== drafts.length || view.revision > 2147483647-drafts.length) throw new Error('Недоступний запис');
  if (drafts.length===2 && (node.legs!==2 || node.matches.length!==2)) throw new Error('Потрібні два доступні матчі');
  const games = [...node.matches];
  return [...drafts].sort((a,b)=>a.leg-b.leg).map(d=>{
    const game=node.matches.find(g=>g.leg_number===d.leg);
    if (!game || !canApproveInterseasonGame(view,node,game)) throw new Error('Матч недоступний');
    const body=makeInterseasonAdminCommand(view,node,game,d.a,d.b);
    const proposed={...game,status:'approved',goals_a:body.command.goalsA,goals_b:body.command.goalsB};
    if(officialResultWouldDraw(node.legs,games,proposed)) throw new Error('Підсумок нічийний. Врахуйте золотий гол у рахунку останнього матчу.');
    games[games.findIndex(g=>g.leg_number===game.leg_number)]=proposed;
    return body;
  });
}

export async function submitAdminScores(view,node,drafts,write,read) {
  const bodies=prepareAdminScores(view,node,drafts);
  let confirmed=0;
  try {
    const first=bodies[0];
    const revision=await write(first);
    if (revision!==first.expectedRevision+1) throw new Error('Не підтверджено нову версію після запису');
    confirmed=1;
    if(bodies.length===1)return {confirmed,error:null};
    const fresh=await read(first.slug);
    const pair=fresh?.nodes.find(n=>n.id===node.id);
    const a=first.command,b=bodies[1].command;
    const same=(g,c)=>g?.tie_key===c.tieKey && g.leg_number===c.legNumber && g.player_a_id===c.playerA && g.player_b_id===c.playerB;
    const g1=pair?.matches.find(g=>g.leg_number===a.legNumber);
    const g2=pair?.matches.find(g=>g.leg_number===b.legNumber);
    if (!fresh || fresh.slug!==first.slug || fresh.revision!==revision || !pair || pair.playerA!==node.playerA || pair.playerB!==node.playerB || !same(g1,a) || g1.status!=='approved' || g1.goals_a!==a.goalsA || g1.goals_b!==a.goalsB || !same(g2,b) || !canApproveInterseasonGame(fresh,pair,g2)) throw new Error('Стан турніру змінився. Другий матч не надіслано');
    const [next]=prepareAdminScores(fresh,pair,[{leg:b.legNumber,a:String(b.goalsA),b:String(b.goalsB)}]);
    if(await write(next)!==revision+1) throw new Error('Не підтверджено нову версію після другого запису');
    confirmed=2;
    return {confirmed,error:null};
  }catch(e){return {confirmed,error:e instanceof Error?e.message:'Невизначений результат запиту'};}
}
