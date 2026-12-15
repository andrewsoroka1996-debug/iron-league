import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as historyLib from '../lib/player-cabinet-history.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const jsx=(type,props,key)=>({type,props,key});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
function harness(){
 const state=[];let i=0;
 const hooks={useState(v){const k=i++;if(!(k in state))state[k]=v;return [state[k],n=>{state[k]=typeof n==='function'?n(state[k]):n;}];}};
 const src=read('components/player-account/PlayerCabinetHistory.tsx');
 const result=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const cjs={exports:{}};const modules={'react':hooks,'react/jsx-runtime':runtime,'next/link':'Link','../../lib/player-cabinet-history.mjs':historyLib};
 runInNewContext(result.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];}});
 return {render(name,props){i=0;return cjs.exports[name](props);},renderFunction(fn,props){i=0;return fn(props);}};
}
function nodes(v){if(Array.isArray(v))return Array.from(v).flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
function text(v){if(Array.isArray(v))return v.map(text).join(' ');if(v&&typeof v==='object'&&v.props)return text(v.props.children);return ['string','number'].includes(typeof v)?String(v):'';}
const game=(i,o={})=>({key:`history:season:${i}`,source:'season',season:3,competitionKey:'season:3:division:1',competitionLabel:'1 Дивізіон',opponentId:`op-${i}`,opponentName:`Opponent ${i}`,home:true,stage:'league',groupName:null,round:i,leg:null,playedAt:null,status:'finished',goalsFor:2,goalsAgainst:1,isTiebreak:false,href:null,teamName:null,partnerName:null,...o});
const games=[...Array.from({length:30},(_,i)=>game(i+1)),game(31,{season:1,competitionKey:'season:1:division:1',status:'unplayed',goalsFor:null,goalsAgainst:null}),game(32,{source:'archive',season:null,competitionKey:'archive:iron-national-cup',competitionLabel:'IRON NATIONAL CUP',href:'/interseason/iron-national-cup',goalsFor:0,goalsAgainst:2})];
const ready=games=>({kind:'ready',games,stats:historyLib.summarizeHistoricalGames(games)});
const history={personal:ready(games.filter(g=>g.source==='season')),coop:ready([]),archive:{...ready(games.filter(g=>g.source==='archive')),tournaments:[{key:'archive:iron-national-cup',title:'IRON NATIONAL CUP',href:'/interseason/iron-national-cup',season:null,matches:1,award:null}]}};
test('10B actual tabs default to history only when preferred and preserve the live panel without routing archived games into it',()=>{
 const h=harness(),current=jsx('live-panel',{games:[{key:'live'}]});let t=h.render('HistoryTabs',{history,children:current,preferHistory:true});const buttons=()=>nodes(t).filter(n=>n.type==='button');assert.equal(buttons()[0].props['aria-pressed'],false);assert.equal(buttons()[1].props['aria-pressed'],true);assert.ok(nodes(t).some(n=>n.type==='div'&&n.props.hidden&&n.props.children===current));buttons()[0].props.onClick();t=h.render('HistoryTabs',{history,children:current,preferHistory:true});assert.equal(buttons()[0].props['aria-pressed'],true);assert.ok(nodes(t).some(n=>n.type==='div'&&!n.props.hidden&&n.props.children===current));
});
test('10B actual history filters by season and opponent, pages 24 rows, retains unplayed games',()=>{
 const h=harness();const render=()=>h.render('HistoricalMatchList',{history});let t=render();const rows=()=>nodes(t).filter(n=>n.type==='article');const selects=()=>nodes(t).filter(n=>n.type==='select');assert.equal(rows().length,24);assert.match(text(t),/Знайдено:\s+32/);
 nodes(t).find(n=>n.type==='button'&&text(n).includes('Показати ще')).props.onClick();t=render();assert.equal(rows().length,32);
 selects()[0].props.onChange({target:{value:'1'}});t=render();assert.equal(rows().length,1);assert.match(text(t),/Не зіграно/);
 selects()[0].props.onChange({target:{value:'all'}});t=render();nodes(t).find(n=>n.type==='input').props.onChange({target:{value:'op-32'}});t=render();assert.equal(rows().length,1);assert.match(text(t),/IRON NATIONAL CUP/);assert.match(text(t),/Поразка/);
 const r=harness().render('HistoricalMatchList',{history});assert.match(text(r),/Знайдено:\s+32/);assert.ok(nodes(r).some(n=>n.type==='option'&&n.props.value==='unplayed'));

});
test('10B actual overview shows combined personal scores and distinct incomplete state',()=>{
 const h=harness();const current=[{key:'current',status:'finished',goalsFor:3,goalsAgainst:0}];const t=h.render('HistoricalOverview',{history,current,partial:false,profileHref:'/players/p1'});const content=text(t);assert.match(content,/Матчі\s+32/);assert.match(content,/Перемоги\s+31/);assert.match(content,/Голи\s+63:32/);assert.ok(nodes(t).some(n=>n.type==='Link'&&n.props.href==='/players/p1#player-honours'));
 const incomplete=h.render('HistoricalOverview',{history:{...history,personal:{kind:'unavailable'}},current:[],partial:true,profileHref:'/players/p1'});assert.match(text(incomplete),/Не всі джерела доступні/);
});

 test('10B.12 real tournament cards link to their own season and historical match links agree; unknown routes remain plain text',()=>{
  const seasonal=[game(40,{href:'/divisions/1?season=3'}),game(41,{season:1,competitionKey:'season:1:division:1',href:'/divisions/1?season=1'}),game(42,{competitionKey:'season:3:unknown:',competitionLabel:'Unknown'})];
  const coop=[game(43,{source:'coop',competitionKey:'season:3:iron-coop-cup',competitionLabel:'Iron Co-op Cup',href:'/tournaments/coop-cup?season=3'})];
  const data={...history,personal:ready(seasonal),coop:ready(coop)};
  const h=harness();const t=h.render('HistoricalTournaments',{history:data});
  const links=nodes(t).filter(n=>n.type==='Link');assert.deepEqual(Array.from(links,n=>n.props.href).sort(),['/divisions/1?season=1','/divisions/1?season=3','/interseason/iron-national-cup','/tournaments/coop-cup?season=3'].sort());
  assert.ok(nodes(t).some(n=>n.type==='article'&&text(n).includes('Unknown')));
  const m=h.render('HistoricalMatchList',{history:data});for(const href of ['/divisions/1?season=1','/divisions/1?season=3','/tournaments/coop-cup?season=3'])assert.ok(nodes(m).some(n=>n.type==='Link'&&n.props.href===href));
 });

test('12D.1 actual history merges current official legs, both interseason sources, and current season without duplicate rows',()=>{
 const currentGame=(key,o={})=>({key,matchId:key,source:'interseason',season:null,competitionKey:'interseason:event',competitionLabel:'IRON CUP UKRAINE',opponentId:'rival',opponentName:'Rival',home:true,stage:null,groupName:null,round:1,leg:1,tieLabel:'Верхня сітка',playedAt:null,status:'finished',goalsFor:2,goalsAgainst:1,isTiebreak:false,...o});
 const first=currentGame('interseason:event:tie:1'),second=currentGame('interseason:event:tie:2',{leg:2,home:false,goalsFor:0,goalsAgainst:3});
 const current=[first,second,first,currentGame('scheduled',{status:'scheduled',goalsFor:null,goalsAgainst:null}),currentGame('closed',{status:'closed_unplayed',goalsFor:null,goalsAgainst:null}),currentGame('season-match:s4',{source:'season',season:4,competitionKey:'season:4:division:1',competitionLabel:'1 Дивізіон',leg:null,tieLabel:null})];
 const h=harness();const render=(c=current)=>h.render('HistoricalMatchList',{history,current:c});let t=render();
 assert.match(text(t),/Знайдено:\s+35/);const select=()=>nodes(t).filter(n=>n.type==='select');
 select()[0].props.onChange({target:{value:'archive'}});t=render();assert.match(text(t),/Знайдено:\s+3/);assert.match(text(t),/IRON NATIONAL CUP/);
 let rows=nodes(t).filter(n=>n.type==='article'&&text(n).includes('IRON CUP UKRAINE'));assert.equal(rows.length,2);assert.match(text(rows),/2 : 1/);assert.match(text(rows),/0 : 3/);
 assert.ok(nodes(t).some(n=>n.type==='option'&&n.props.value==='interseason:event'));
 select()[1].props.onChange({target:{value:'interseason:event'}});t=render();assert.match(text(t),/Знайдено:\s+2/);
 t=render(current.map(g=>g.key===second.key?{...g,status:'scheduled',goalsFor:null,goalsAgainst:null}:g));assert.match(text(t),/Знайдено:\s+1/);
 select()[0].props.onChange({target:{value:'4'}});t=render();assert.match(text(t),/Знайдено:\s+1/);assert.match(text(t),/Сезон 4/);
});
test('12D.1 current history partial notice and tabs forward current games without changing live children',()=>{
 const h=harness(),current=[{key:'live',source:'interseason',status:'finished',goalsFor:1,goalsAgainst:0}],children=jsx('live-panel',{});
 const t=h.render('HistoryTabs',{history,current,currentPartial:true,children});
 const list=nodes(t).find(n=>typeof n.type==='function'&&n.type.name==='HistoricalMatchList');assert.equal(list.props.current,current);assert.equal(list.props.currentPartial,true);assert.ok(nodes(t).some(n=>n.props.children===children));
 const r=harness().render('HistoricalMatchList',{history,currentPartial:true});assert.match(text(r),/Частина поточних результатів недоступна/);
});

test('12D.1 workspace passes the already loaded official games to history without new reads or writes',()=>{
 const home=read('components/player-account/PlayerCabinetHome.tsx'),view=read('components/player-account/PlayerCabinetHistory.tsx');
 assert.match(home,/<HistoryTabs history=\{history\} current=\{games\} currentPartial=\{partial&&!preview\}/);
 for(const source of [home,view])assert.doesNotMatch(source,/supabase|fetch\(|\.rpc\(|\.insert\(|\.update\(|\.delete\(/);
});

test('12D.4 all history first page exposes undated official interseason games ahead of dated archives',()=>{
 const old=Array.from({length:139},(_,i)=>game(i+1,{playedAt:new Date(Date.UTC(2026,10,14)-i*86400000).toISOString()}));
 const data={personal:ready(old),coop:ready([]),archive:{...ready([]),tournaments:[]}};
 const interseason=(leg,o={})=>({key:`interseason:event:U1-1:${leg}`,source:'interseason',season:null,competitionKey:'interseason:event',competitionLabel:'IRON CUP UKRAINE',opponentId:'rival',opponentName:'Rival',home:leg===1,stage:null,groupName:null,round:1,leg,tieLabel:'Верхня сітка · Раунд 1',status:'finished',goalsFor:leg,goalsAgainst:0,isTiebreak:false,...o});
 const current=[interseason(1),interseason(2),interseason(1),interseason(3,{status:'scheduled',goalsFor:null,goalsAgainst:null})];
 const h=harness(),render=(games=current)=>h.render('HistoricalMatchList',{history:data,current:games});let t=render();
 const rows=()=>nodes(t).filter(n=>n.type==='article');const selects=()=>nodes(t).filter(n=>n.type==='select');
 assert.match(text(t),/Знайдено:\s+141\s+·\s+Показано:\s+24/);assert.equal(rows().length,24);
 assert.ok(rows().slice(0,2).every(r=>text(r).includes('IRON CUP UKRAINE')));assert.match(text(rows()[0]),/Матч 2/);assert.match(text(rows()[1]),/Матч 1/);assert.ok(!text(rows().slice(0,2)).match(/\d{2}\.\d{2}\.\d{4}/));
 assert.match(text(rows()[2]),/Opponent 1/);assert.match(text(rows()[3]),/Opponent 2/);
 selects()[0].props.onChange({target:{value:'archive'}});t=render();assert.equal(rows().length,2);
 selects()[0].props.onChange({target:{value:'all'}});t=render();assert.equal(rows().length,24);assert.ok(text(rows()[0]).includes('IRON CUP UKRAINE'));
 selects()[0].props.onChange({target:{value:'3'}});t=render();assert.equal(rows().length,24);assert.match(text(rows()[0]),/Opponent 1/);
 selects()[0].props.onChange({target:{value:'all'}});t=render();selects()[1].props.onChange({target:{value:'interseason:event'}});t=render();assert.equal(rows().length,2);
 t=render(current.filter(g=>g.leg!==2));assert.equal(rows().length,1);assert.match(text(t),/Знайдено:\s+1/);
});

test('12D.4 actual dates retain chronological order; undated legacy archives are not promoted',()=>{
 const data={personal:ready([game(1,{playedAt:'2026-11-14T12:00:00Z'}),game(2,{playedAt:null})]),coop:ready([]),archive:{...ready([game(3,{source:'archive',season:null,competitionKey:'archive:old',competitionLabel:'Old archive',playedAt:null})]),tournaments:[]}};
 const current=[{key:'interseason:dated',source:'interseason',season:null,competitionKey:'interseason:dated',competitionLabel:'Dated official',opponentId:'dated',opponentName:'Dated rival',home:true,round:1,leg:1,status:'finished',goalsFor:1,goalsAgainst:0,playedAt:'2026-11-01T12:00:00Z'}, {key:'season:4:dated',source:'season',season:4,competitionKey:'season:4:division:1',competitionLabel:'1 Дивізіон',opponentId:'newest',opponentName:'Newest rival',home:true,round:1,leg:null,status:'finished',goalsFor:1,goalsAgainst:0,playedAt:'2026-12-15T12:00:00Z'}];
 const rows=nodes(harness().render('HistoricalMatchList',{history:data,current})).filter(n=>n.type==='article');
 assert.equal(rows.length,5);assert.match(text(rows[0]),/Newest rival/);assert.match(text(rows[1]),/Opponent 1/);assert.match(text(rows[2]),/Dated rival/);assert.match(text(rows[3]),/Opponent 2/);assert.match(text(rows[4]),/Old archive/);
});
