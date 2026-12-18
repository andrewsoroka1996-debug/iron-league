// U2 R3: strict server boundary, no client authority or global admin bypass.
import {isUniversalId,isUniversalPlayerId} from './universal-tournament-contract.mjs';
import {exactKeys} from './universal-draw-calendar.mjs';
export const ACTIVITIES=Object.freeze(['active','reserve','inactive']);
export const orgEnabled=e=>e?.NODE_ENV==='production'&&e?.VERCEL_ENV==='production'&&
 e?.PLAYER_ACCOUNTS_ENABLED==='true'&&e?.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED==='true'&&
 e?.IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED==='true'&&e?.IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED==='true'&&
 e?.IRON_LEAGUE_E2E_TEST_ONLY!=='true'&&e?.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED!=='true';
export const orgPublishEnabled=e=>orgEnabled(e)&&e?.IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED==='true';
export const orgTechnicalEnabled=e=>orgPublishEnabled(e)&&e?.IRON_LEAGUE_UNIVERSAL_TECHNICAL_SCHEMA_VERIFIED==='true'&&e?.IRON_LEAGUE_UNIVERSAL_TECHNICAL_ENABLED==='true';
const slug=v=>typeof v==='string'&&v.length>=2&&v.length<=63&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
const name=v=>typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
const discord=v=>typeof v==='string'&&/^[0-9]{17,20}$/.test(v);
const rev=v=>Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const commandFields={
 list:[],detail:['orgId'],context:['orgId','tournamentId'],
 create:['slug','name','ownerDiscord','password'],status:['orgId','revision','status','password'],
 recovery_owner:['orgId','revision','targetDiscord','password'],revoke_owner:['orgId','revision','targetDiscord','password'],
 settings:['orgId','revision','name','ratingsEnabled'],
 roster_set:['orgId','revision','playerId','activity'],roster_remove:['orgId','revision','playerId'],
 role_set:['orgId','revision','targetDiscord','revoked'],
 publish:['orgId','configuration'],append:['orgId','tournamentId','revision','sourceIds','configuration']
};
export function parseOrganizationCommand(v){
 if(!v||typeof v!=='object'||!Object.hasOwn(commandFields,v.op)||!exactKeys(v,['op',...commandFields[v.op]]))return null;
 if(Object.hasOwn(v,'orgId')&&!isUniversalId(v.orgId)||Object.hasOwn(v,'tournamentId')&&!isUniversalId(v.tournamentId)||
 Object.hasOwn(v,'revision')&&!rev(v.revision)||Object.hasOwn(v,'name')&&!name(v.name)||
 Object.hasOwn(v,'slug')&&!slug(v.slug)||Object.hasOwn(v,'ownerDiscord')&&!discord(v.ownerDiscord)||
 Object.hasOwn(v,'targetDiscord')&&!discord(v.targetDiscord)||Object.hasOwn(v,'password')&&(typeof v.password!=='string'||v.password.length<1||v.password.length>512)||
 Object.hasOwn(v,'status')&&!['active','suspended','archived'].includes(v.status)||
 Object.hasOwn(v,'ratingsEnabled')&&typeof v.ratingsEnabled!=='boolean'||Object.hasOwn(v,'revoked')&&typeof v.revoked!=='boolean'||
 Object.hasOwn(v,'playerId')&&!isUniversalPlayerId(v.playerId)||Object.hasOwn(v,'activity')&&!ACTIVITIES.includes(v.activity)||
 Object.hasOwn(v,'sourceIds')&&(!Array.isArray(v.sourceIds)||v.sourceIds.length>32||![...v.sourceIds].every(isUniversalId)||new Set(v.sourceIds).size!==v.sourceIds.length)||
 Object.hasOwn(v,'configuration')&&(!v.configuration||typeof v.configuration!=='object'||Array.isArray(v.configuration)))return null;
 return v;
}
export const platformMutation=op=>['create','status','recovery_owner','revoke_owner'].includes(op);
export function balancedGroupSizes(count,groups){
 if(!Number.isInteger(count)||count<4||count>64||!Number.isInteger(groups)||groups<2||groups>32||groups*2>count)return [];
 return Array.from({length:groups},(_,i)=>Math.floor(count/groups)+(i<count%groups?1:0));
}
export function groupSizesValid(sizes,count){
 return Array.isArray(sizes)&&sizes.length>=2&&sizes.length<=32&&[...sizes].every(v=>Number.isInteger(v)&&v>=2&&v<=64)&&sizes.reduce((a,b)=>a+b,0)===count;
}
