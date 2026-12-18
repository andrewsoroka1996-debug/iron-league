// Public read model; no writes or permissions implicit in a URL.
import {isUniversalId,isUniversalPlayerId} from './universal-tournament-contract.mjs';
import {exactKeys} from './universal-draw-calendar.mjs';
import {hydrateOfficialStage} from './universal-official-stage.mjs';
import {stageStandings} from './universal-standings.mjs';
import {orgEnabled} from './universal-organization.mjs';
const discord=v=>typeof v==='string'&&/^[0-9]{17,20}$/.test(v);
const slug=(v,max)=>typeof v==='string'&&v.length>=2&&v.length<=max&&!/[\r\n]/.test(v)&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
export function catalogMode(e){
 if(!orgEnabled(e)||e.IRON_LEAGUE_UNIVERSAL_PUBLIC_SCHEMA_VERIFIED!=='true'||e.NEXT_PUBLIC_SUPABASE_URL!=='https://mrihbcbmpzenhepaglcm.supabase.co')return 'off';
 if(e.IRON_LEAGUE_UNIVERSAL_PUBLIC_MODE==='preview'&&discord(e.IRON_LEAGUE_UNIVERSAL_PUBLIC_PREVIEW_DISCORD_ID))return 'preview';
 if(e.IRON_LEAGUE_UNIVERSAL_PUBLIC_MODE==='public')return 'public';
 return 'off';
}
export function catalogPage(v){
 if(typeof v!=='string'||!/^([1-9][0-9]{0,4})$/.test(v))return 0;
 return Math.min(Number(v)-1,9999);
}
export function parseCatalogCommand(v){
 if(!v||!Number.isSafeInteger(v.page)||v.page<0||v.page>9999)return null;
 if(v.op==='org'&&exactKeys(v,['op','org','page'])&&slug(v.org,63))return v;
 if(v.op==='tournament'&&exactKeys(v,['op','org','tournament','stage','page'])&&slug(v.org,63)&&slug(v.tournament,100)&&(v.stage===null||isUniversalId(v.stage)))return v;
 if(v.op==='player'&&exactKeys(v,['op','playerId','page'])&&isUniversalPlayerId(v.playerId))return v;
 return null;
}
export function publicStage(raw,page){
 const state=hydrateOfficialStage(raw,{orgId:raw.organizationId,tournamentId:raw.tournamentId,stageId:raw.stageId});
 const isBracket=state.plan.rules.format==='single_elimination';
 const pages=isBracket?1:Math.max(1,Math.ceil(state.nodes.length/20));
 const current=Math.min(page,pages-1);
 return {name:state.plan.name,format:state.plan.rules.format,status:state.status,
 entries:state.plan.entries,nodes:isBracket?state.nodes:state.nodes.slice(current*20,current*20+20),
 standings:isBracket?null:stageStandings(state),placements:state.placements,page:current,pages};
}
