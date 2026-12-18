// U2 pure scheduling. Local slot keys are NOT database identifiers.
import {isUniversalId,isUniversalPlayerId,parseStageRules,SERIES_FORMATS} from './universal-tournament-contract.mjs';
export const fail = code => { throw new Error(code); };
export const requireCondition = (value,code) => { if(!value)fail(code); };
export const clone = value => structuredClone(value);
export function freeze(value) {
  if(value && typeof value==='object' && !Object.isFrozen(value)) {
    for(const v of Object.values(value))freeze(v);
    Object.freeze(value);
  }
  return value;
}
export const exactKeys = (v,required,optional=[]) => v!==null&&typeof v==='object'&&!Array.isArray(v)&&
  required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
export function validateEntries(entries, count) {
  requireCondition(Array.isArray(entries)&&entries.length===count,'ROSTER_SIZE');
  const ids=new Set(),players=new Set();
  for(const e of entries) {
    requireCondition(exactKeys(e,['id','playerId'])&&isUniversalId(e.id)&&isUniversalPlayerId(e.playerId),'ENTRY_INVALID');
    requireCondition(!ids.has(e.id)&&!players.has(e.playerId),'ENTRY_DUPLICATE');ids.add(e.id);players.add(e.playerId);
  }
  return clone(entries);
}
export function bracketSize(n) {
  requireCondition(Number.isInteger(n)&&n>=4&&n<=64,'BRACKET_SIZE');
  return 2**Math.ceil(Math.log2(n));
}
// WebCrypto rejection sampling, avoiding modulo bias. A test seed is supplied
// only as an explicit RNG dependency; its result is always range checked.
export function secureRandomIndex(n) {
  requireCondition(Number.isInteger(n)&&n>0&&n<=64,'RANDOM_RANGE');
  const rng=globalThis.crypto;
  requireCondition(rng&&typeof rng.getRandomValues==='function','RANDOM_UNAVAILABLE');
  const a=new Uint32Array(1),limit=Math.floor(2**32/n)*n;
  do {rng.getRandomValues(a);} while(a[0]>=limit);
  return a[0]%n;
}
function shuffled(ids,randomIndex) {
  const a=[...ids];
  for(let i=a.length-1;i>0;i--) {
    const j=randomIndex(i+1);
    requireCondition(Number.isInteger(j)&&j>=0&&j<=i,'RANDOM_RANGE');
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function idsOnly(ids) {
  requireCondition(Array.isArray(ids)&&ids.length>=2&&ids.length<=64&&
    [...ids].every(isUniversalId)&&new Set(ids).size===ids.length,'ROSTER_IDS');
  return [...ids];
}
// Default manual order: first S-N entries get BYE, rest paired sequentially.
// User may supply a complete custom slot array, validated separately.
export function defaultKnockoutDraw(ids) {
  const list=idsOnly(ids),byes=bracketSize(list.length)-list.length;
  return [...list.slice(0,byes).flatMap(id=>[id,null]),...list.slice(byes)];
}
export function randomKnockoutDraw(ids,randomIndex=secureRandomIndex) {
  const slots=defaultKnockoutDraw(shuffled(idsOnly(ids),randomIndex));
  const pairs=[];for(let i=0;i<slots.length;i+=2)pairs.push(slots.slice(i,i+2));
  return shuffled(pairs,randomIndex).flatMap(pair=>randomIndexChecked(randomIndex,2)===1?[pair[1],pair[0]]:pair);
}
function randomIndexChecked(rng,n) {const j=rng(n);requireCondition(Number.isInteger(j)&&j>=0&&j<n,'RANDOM_RANGE');return j;}
export function validateDraw(ids,slots) {
  const list=idsOnly(ids);
  requireCondition(Array.isArray(slots)&&slots.length===bracketSize(list.length)&&[...slots].every(x=>x===null||isUniversalId(x)),'DRAW_SIZE');
  const real=slots.filter(x=>x!==null);
  requireCondition(real.length===list.length&&new Set(real).size===list.length&&real.every(x=>list.includes(x)),'DRAW_ROSTER');
  for(let i=0;i<slots.length;i+=2)requireCondition(slots[i]!==null||slots[i+1]!==null,'BYE_BYE');
  return [...slots];
}
export function groupDraw(ids,sizes,randomIndex) {
  const list=idsOnly(ids);
  requireCondition(Array.isArray(sizes)&&sizes.length>=2&&sizes.length<=32&&[...sizes].every(n=>Number.isInteger(n)&&n>=2)&&sizes.reduce((a,b)=>a+b,0)===list.length,'GROUP_SIZES');
  const ordered=randomIndex?shuffled(list,randomIndex):list;
  let i=0;return sizes.map(n=>{const g=ordered.slice(i,i+n);i+=n;return g;});
}
export function validateGroups(ids,sizes,groups) {
  requireCondition(Array.isArray(groups)&&groups.length===sizes.length&&[...groups].every((g,i)=>Array.isArray(g)&&g.length===sizes[i]),'GROUP_SIZES');
  const flat=groups.flat();
  requireCondition(flat.length===ids.length&&new Set(flat).size===ids.length&&flat.every(id=>ids.includes(id)),'GROUP_ROSTER');
  return clone(groups);
}
// Circle method. Every unordered pair exactly once per circle; odd roster
// dummy slot is omitted. Alternating circle orientation guarantees reverse
// home/away for every pair in two consecutive circles.
export function roundRobin(ids,circles,groupNo=null) {
  const list=idsOnly(ids);
  requireCondition(Number.isInteger(circles)&&circles>=1&&circles<=4,'CIRCLES');
  requireCondition(groupNo===null||Number.isInteger(groupNo)&&groupNo>=1&&groupNo<=32,'GROUP_NO');
  const ring=[...list];if(ring.length%2)ring.push(null);
  const base=[],size=ring.length;
  const order=new Map(list.map((id,i)=>[id,i])),orientationSize=list.length%2?list.length:list.length+1;
  for(let r=0;r<size-1;r++) {
    let pos=0;
    for(let i=0;i<size/2;i++) {
      let a=ring[i],b=ring[size-1-i];
      if(a===null||b===null)continue;
      // Cyclic orientation balances home appearances within one game.
      const distance=(order.get(b)-order.get(a)+orientationSize)%orientationSize;
      if(distance>Math.floor(orientationSize/2))[a,b]=[b,a];
      base.push({round:r+1,position:++pos,entryA:a,entryB:b});
    }
    ring.splice(1,0,ring.pop());
  }
  const out=[];
  for(let c=0;c<circles;c++)for(const p of base)out.push({...p,
    round:p.round+c*(size-1),groupNo,homeSide:c%2?'B':'A',
    key:'g'+(groupNo??0)+'-r'+(p.round+c*(size-1))+'-p'+p.position});
  return out;
}
export function stagePlan(input) {
  requireCondition(exactKeys(input,['organizationId','tournamentId','stageId','rules','entries'],['name','draw','groups','roundSeries','bronzeSeries']),'STAGE_INPUT');
  for(const k of ['organizationId','tournamentId','stageId'])requireCondition(isUniversalId(input[k]),'SCOPE_ID');
  const rules=parseStageRules(input.rules);requireCondition(rules,'RULES_INVALID');
  const entries=validateEntries(input.entries,rules.participantCount),ids=entries.map(e=>e.id);
  const name=input.name??{single_elimination:'Плей-оф',league:'Ліга',groups:'Груповий етап'}[rules.format];
  requireCondition(typeof name==='string'&&name===name.trim()&&name.length>=1&&name.length<=120&&!/[\u0000-\u001f\u007f]/.test(name),'STAGE_NAME');
  const common={organizationId:input.organizationId,tournamentId:input.tournamentId,stageId:input.stageId,name,rules,entries};
  if(rules.format==='single_elimination') {
    requireCondition(!Object.hasOwn(input,'groups'),'DRAW_FORMAT');
    const size=bracketSize(ids.length),rounds=Math.log2(size),draw=validateDraw(ids,input.draw??defaultKnockoutDraw(ids));
    const overrides=input.roundSeries??{};
    requireCondition(exactKeys(overrides,[],Array.from({length:rounds-1},(_,i)=>String(i+1)))&&Object.values(overrides).every(x=>SERIES_FORMATS.includes(x)),'ROUND_RULES');
    requireCondition(!Object.hasOwn(input,'bronzeSeries')||rules.thirdPlace&&SERIES_FORMATS.includes(input.bronzeSeries),'BRONZE_RULES');
    const nodes=[];
    for(let r=1;r<=rounds;r++)for(let p=1;p<=size/2**r;p++) {
      const src=(side)=>r===1?{kind:'entry',id:draw[2*(p-1)+side]}:{kind:'winner',key:'r'+(r-1)+'-p'+(2*p-1+side)};
      nodes.push({key:'r'+r+'-p'+p,round:r,position:p,groupNo:null,kind:r===rounds?'final':'knockout',
        series:r===rounds?rules.finalSeries:overrides[r]??rules.series,homeSide:'A',sourceA:src(0),sourceB:src(1)});
    }
    if(rules.thirdPlace)nodes.push({key:'bronze',round:rounds,position:2,groupNo:null,kind:'bronze',series:input.bronzeSeries??rules.series,
      homeSide:'A',sourceA:{kind:'loser',key:'r'+(rounds-1)+'-p1'},sourceB:{kind:'loser',key:'r'+(rounds-1)+'-p2'}});
    return freeze({...common,draw,groups:null,roundSeries:clone(overrides),bronzeSeries:rules.thirdPlace?(input.bronzeSeries??rules.series):null,nodes});
  }
  requireCondition(!['draw','roundSeries','bronzeSeries'].some(k=>Object.hasOwn(input,k)),'DRAW_FORMAT');
  requireCondition(rules.format==='groups'||!Object.hasOwn(input,'groups'),'DRAW_FORMAT');
  const groups=rules.format==='groups'?validateGroups(ids,rules.groupSizes,input.groups??groupDraw(ids,rules.groupSizes)):[ids];
  const matches=groups.flatMap((g,i)=>roundRobin(g,rules.circles,rules.format==='groups'?i+1:null));
  // DB stage uniqueness is (round,position), not (group,round,position).
  const used=new Map();
  const nodes=matches.map(m=>{const p=(used.get(m.round)??0)+1;used.set(m.round,p);return {key:m.key,round:m.round,position:p,groupNo:m.groupNo,kind:'table',series:'single',homeSide:m.homeSide,
    sourceA:{kind:'entry',id:m.entryA},sourceB:{kind:'entry',id:m.entryB}};});
  return freeze({...common,draw:null,groups:rules.format==='groups'?groups:null,roundSeries:{},bronzeSeries:null,nodes});
}
// Copy configuration ONLY, never player identifiers/results/draw.
export function stageTemplate(plan) {
  const {rules,roundSeries,bronzeSeries}=plan;
  requireCondition(parseStageRules(rules),'RULES_INVALID');
  return freeze({rules:clone(rules),...(rules.format==='single_elimination'?{roundSeries:clone(roundSeries),...(rules.thirdPlace?{bronzeSeries}:{})}:{})});
}
