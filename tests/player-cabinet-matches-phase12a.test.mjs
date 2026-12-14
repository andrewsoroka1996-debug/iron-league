import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as progress from '../lib/player-cabinet-progress.mjs';
import {projectSeasonGames} from '../lib/player-cabinet-season.mjs';
const source=readFileSync(new URL('../components/player-account/PlayerCabinetMatches.tsx',import.meta.url),'utf8');
const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const jsx=(type,props,key)=>({type,props,key});
const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
const text=v=>Array.isArray(v)?Array.from(v).map(text).join(' '):v&&typeof v==='object'&&v.props?text(v.props.children):typeof v==='string'||typeof v==='number'?String(v):'';
const row=(o={})=>({id:'a',season:4,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:null,away_goals:null,status:'scheduled',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false,...o});
const names=new Map([['p2','Long_opponent_nickname'],['p3','Other']]);
const projected=rows=>projectSeasonGames(rows,'p1',4,names);
// The trusted production grouping functions are exercised against in-memory rows only.
const pair=(state1='finished',state2='scheduled')=>[1,2].map((leg,i)=>({key:`interseason:game${leg}`,matchId:`event:U1-1:${leg}`,source:'interseason',competitionKey:'interseason:event',competitionLabel:'Cup',season:null,stage:null,groupName:null,round:1,week:null,leg,opponentId:'p2',opponentName:names.get('p2'),home:leg===1,status:i?state2:state1,goalsFor:(i?state2:state1)==='finished'?(i?2:3):null,goalsAgainst:(i?state2:state1)==='finished'?(i?1:2):null,groupKey:'interseason:event:U1-1',seriesId:'U1-1',seriesHomeId:null,seriesAwayId:null,isTiebreak:false,twoLeg:true,tieLabel:'Верхня сітка · Раунд 1'}));
function harness(games,extra={}){
 const state=[];let index=0;
 const react={useState(v){const i=index++;if(!(i in state))state[i]=v;return [state[i],n=>{state[i]=typeof n==='function'?n(state[i]):n;}];}};
 const modules={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'../../lib/player-cabinet-progress.mjs':progress,'./PlayerCabinetProgress':'Progress','./PlayerResultV2':'Result','../PlayerEmblem':'Emblem'};
 const cjs={exports:{}};runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];}});
 const render=()=>{index=0;return cjs.exports.default({games,partial:false,resultPlayerId:'p1',ownerPlayerId:'p1',nickname:'Owner',interseasonSubmissionEnabled:true,resultEmblems:{p1:'own.webp',p2:'opp.webp'},...extra});};
 const cards=()=>nodes(render()).filter(n=>n.type==='article');
 const set=(type,i,value)=>nodes(render()).filter(n=>n.type===type)[i].props.onChange({target:{value}});
 return {render,cards,set};
}
test('12A active games first, independent division fixtures never become aggregate cards',()=>{
 const games=projected([row({status:'finished',home_goals:1,away_goals:2}),row({id:'b',round:2}),row({id:'c',round:3,status:'closed_unplayed'})]);const h=harness(games);h.set('select',0,'all');const cards=h.cards();assert.equal(cards.length,3);assert.match(text(cards[0]),/Є заплановані матчі/);assert.match(text(cards[1])+text(cards[2]),/1\s+:\s+2/);assert.doesNotMatch(text(cards),/Сумарний рахунок/);assert.equal(nodes(cards).filter(n=>n.type==='Result').length,1);assert.equal(nodes(cards).filter(n=>n.type==='Result')[0].props.games[0].matchId,'b');
});
test('12A true mixed two-leg pair stays intact under scheduled and finished filters, no premature aggregate',()=>{
 const h=harness(pair());for(const status of ['all','scheduled','finished']){h.set('select',0,status);const cards=h.cards();assert.equal(cards.length,1);assert.match(text(cards[0]),/Матч 1/);assert.match(text(cards[0]),/Матч 2/);assert.doesNotMatch(text(cards[0]),/Сумарний рахунок/);const editor=nodes(cards[0]).find(n=>n.type==='Result');assert.deepEqual(Array.from(editor.props.games,g=>[g.leg,g.home]),[[1,true],[2,false]]);}
});
test('12A completed true pair uses trusted player-oriented aggregate and no result editor',()=>{
 const h=harness(pair('finished','finished'));h.set('select',0,'finished');const cards=h.cards();assert.equal(cards.length,1);assert.match(text(cards[0]),/5\s+:\s+3\s+Сумарний рахунок/);assert.match(text(cards[0]),/3\s+:\s+2/);assert.match(text(cards[0]),/2\s+:\s+1/);assert.equal(nodes(cards).filter(n=>n.type==='Result').length,0);
});
test('12A current emblem identities, long names and fallback when optional data missing',()=>{
 const cards=harness(pair()).cards();const emblems=nodes(cards).filter(n=>n.type==='Emblem');assert.deepEqual(emblems.map(n=>[n.props.nickname,n.props.src]),[['Owner','own.webp'],[names.get('p2'),'opp.webp']]);const missing=nodes(harness(pair(),{resultEmblems:{}}).cards()).filter(n=>n.type==='Emblem');assert.ok(missing.every(n=>n.props.src===undefined&&n.props.initials));assert.match(source,/overflow-wrap:anywhere/);
});
test('12A competition and nickname/ID filters retain real matches; no fabricated pending status',()=>{
 const h=harness([...projected([row({id:'b',away_id:'p3'})]),...pair()]);h.set('select',1,'interseason:event');assert.equal(h.cards().length,1);h.set('input',0,'LONG_OPPONENT');assert.equal(h.cards().length,1);h.set('input',0,'p2');assert.equal(h.cards().length,1);h.set('input',0,'p3');assert.equal(h.cards().length,0);assert.match(text(h.render()),/немає матчів/);assert.doesNotMatch(source,/value="pending"|fetch\(/);
});
test('12A closed games, permission-disabled and results-only cards cannot mount a submission form',()=>{
 assert.equal(nodes(harness(pair(),{resultPlayerId:undefined}).render()).filter(n=>n.type==='Result').length,0);const closed=harness(projected([row({status:'closed_unplayed'})]));closed.set('select',0,'closed_unplayed');assert.match(text(closed.cards()),/Закрито без гри/);assert.doesNotMatch(text(closed.cards()),/Перемога|Поразка|Нічия/);assert.equal(nodes(closed.cards()).filter(n=>n.type==='Result').length,0);assert.equal(nodes(harness(pair(),{resultsOnly:true}).render()).filter(n=>n.type==='Result').length,0);const disabled=nodes(harness(pair(),{interseasonSubmissionEnabled:false}).render()).find(n=>n.type==='Result');assert.equal(disabled.props.games.length,0);
});
test('12A card pagination, full progress and partial notice are independent of filters',()=>{
 const games=projected(Array.from({length:32},(_,i)=>row({id:`match-${i}`,round:i+1})));const h=harness(games,{partial:true});assert.equal(h.cards().length,30);assert.match(text(h.render()),/Частина джерел недоступна/);const button=nodes(h.render()).find(n=>n.type==='button'&&text(n).includes('Показати ще'));button.props.onClick();assert.equal(h.cards().length,32);h.set('input',0,'absent');assert.equal(h.cards().length,0);assert.equal(nodes(h.render()).find(n=>n.type==='Progress').props.progress.total,32);
});
test('12A responsive two columns maximum, collapsed details and existing per-game status verification',()=>{
 assert.match(source,/grid-cols-1 items-start gap-3/);assert.match(source,/cards.length>1\?'xl:grid-cols-2'/);const h=harness(pair());assert.ok(nodes(h.render()).filter(n=>n.type==='details').every(n=>!n.props.open));assert.match(text(h.render()),/Статус заявки перевіряється при відкритті подання/);assert.match(source,/!resultsOnly&&resultPlayerId&&nickname&&<PlayerResultV2/);
});

test('12A.5 mobile filter disclosure retains selected values and desktop controls are always visible',()=>{
 const h=harness(pair());const btn=()=>nodes(h.render()).find(n=>n.type==='button'&&n.props['aria-controls']==='cabinet-matches-filters');const filters=()=>nodes(h.render()).find(n=>n.props.id==='cabinet-matches-filters');
 assert.equal(btn().props['aria-expanded'],false);assert.match(btn().props.className,/sm:hidden/);assert.match(filters().props.className,/hidden sm:grid/);assert.match(text(btn()),/До гри/);
 btn().props.onClick();assert.equal(btn().props['aria-expanded'],true);assert.doesNotMatch(filters().props.className,/hidden/);h.set('select',0,'finished');h.set('input',0,'p2');btn().props.onClick();assert.equal(btn().props['aria-expanded'],false);assert.match(text(btn()),/\(2\).*Зіграні/);assert.equal(h.cards().length,1);btn().props.onClick();assert.equal(nodes(filters()).find(n=>n.type==='input').props.value,'p2');assert.equal(nodes(filters()).find(n=>n.type==='select').props.value,'finished');
});
test('12A.5 single visible card fills the grid while multiple independent cards keep two-column desktop limit',()=>{
 const h=harness(projected([row(),row({id:'b',away_id:'p3',round:2})]));const grid=()=>nodes(h.render()).find(n=>n.type==='div'&&n.props.className?.includes('grid-cols-1 items-start'));
 assert.match(grid().props.className,/xl:grid-cols-2/);h.set('input',0,'p2');assert.equal(h.cards().length,1);assert.doesNotMatch(grid().props.className,/grid-cols-2/);assert.match(grid().props.className,/grid-cols-1/);
});
test('12A.5 compact progress and help retain complete counts, warnings and explanations in closed disclosures',()=>{
 const h=harness(pair(),{partial:true});const t=h.render();const all=nodes(t);assert.equal(all.find(n=>n.type==='h3').props.className,'sr-only');const first=all.find(n=>n.type==='Progress');assert.equal(first.props.compact,true);assert.equal(first.props.progress.total,2);const detail=all.find(n=>n.type==='details'&&text(n).includes('Прогрес за змаганнями'));assert.ok(!detail.props.open);const full=nodes(detail).find(n=>n.type==='Progress');assert.equal(full.props.compact,undefined);assert.deepEqual(full.props.progress,first.props.progress);const help=all.find(n=>n.type==='details'&&text(n).includes('Як читати картки матчів'));assert.ok(!help.props.open);assert.match(text(help),/Прогрес не залежить від фільтрів/);assert.match(text(t),/Частина джерел недоступна/);assert.equal(nodes(harness(pair(),{resultsOnly:true}).render()).filter(n=>n.type==='Progress').length,0);
});
test('12A.5 actual progress compact and full share identical accessible calendar values; other callers retain full defaults',()=>{
 const src=readFileSync(new URL('../components/player-account/PlayerCabinetProgress.tsx',import.meta.url),'utf8');const output=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const cjs={exports:{}};runInNewContext(output.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.equal(n,'react/jsx-runtime');return {jsx,jsxs:jsx,Fragment:'fragment'};}});const p=progress.calendarProgress(pair());const full=cjs.exports.default({progress:p}),compact=cjs.exports.default({progress:p,compact:true});const bar=v=>nodes(v).find(n=>n.props.role==='progressbar');assert.equal(bar(full).props['aria-valuenow'],bar(compact).props['aria-valuenow']);assert.equal(bar(compact).props['aria-valuemax'],2);assert.match(text(full),/Підтверджено:/);assert.doesNotMatch(text(compact),/Підтверджено:/);assert.match(text(compact),/Виконано календар:/);assert.match(text(cjs.exports.default({progress:progress.calendarProgress([]),compact:true})),/Сформованих матчів поки немає/);
});
