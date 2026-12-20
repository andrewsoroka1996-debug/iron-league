import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {players} from '../data/players.ts';
import * as history from '../lib/interseason-history.mjs';
import * as stats from '../lib/player-interseason-stats.mjs';
const src = p => readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const archive=history.validateHistoricalArchive(JSON.parse(src('data/interseason-history.json')),players);
const names=Object.fromEntries([...players,...archive.newHistoricalProfiles].map(p=>[p.id,p.nickname]));
const jsx=(type,props)=>({type,props});
const common={'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':'Link','./public/PublicNavigationLink':'Link','../../components/public/PublicNavigationLink':'Link'};
function load(path,stubs){
  const {outputText,diagnostics}=ts.transpileModule(src(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const module={exports:{}};
  new Function('require','module','exports',outputText)(name=>{assert.ok(Object.hasOwn(stubs,name),`Unexpected dependency: ${name}`);return stubs[name]},module,module.exports);
  return module.exports.default;
}
function expand(node){
  if(Array.isArray(node))return node.map(expand);
  if(!node||typeof node!=='object')return node;
  if(typeof node.type==='function')return expand(node.type(node.props));
  return {...node,props:{...node.props,children:expand(node.props?.children)}};
}
function find(node,predicate){
  if(Array.isArray(node))return node.flatMap(n=>find(n,predicate));
  if(!node||typeof node!=='object')return [];
  return [...(predicate(node)?[node]:[]),...find(node.props?.children,predicate)];
}
function text(node){if(Array.isArray(node))return node.map(text).join('');if(node===null||node===undefined||typeof node==='boolean')return '';if(typeof node==='object')return text(node.props?.children);return String(node)}
const byType=(node,type)=>find(node,n=>n.type===type);
const section=(node,id)=>find(node,n=>n.props?.id===id)[0];
test('9D6B actual archive tables project every stored rank, point and statistic on both layouts, no invented ranking',async()=>{
  let reads=0;
  const render=load('components/HistoricalInterseason.tsx',{...common,'./public/SiteHeader':'Header','./public/SiteFooter':'Footer','./PlayerTableEmblem':'Emblem','./HistoricalPlayoffBracket':'HistoricalBracket','../lib/player-emblem-urls':{getPlayerEmblemUrls:async()=>{reads++;return {[archive.events[0].groups[0].standings[0].playerId]:'test-emblem'}}},'../lib/interseason-history.mjs':history,'../lib/player-interseason-stats.mjs':stats});
  for(const event of archive.events){
    const tree=expand(await render({event,names}));
    const groups=section(tree,'groups'),tables=byType(groups,'table'),mobile=byType(groups,'details');
    assert.equal(tables.length,event.groups.length);assert.equal(mobile.length,event.participants.length);
    const standing=event.groups.flatMap(g=>g.standings);
    const desktopRows=byType(groups,'tbody').flatMap(t=>byType(t,'tr'));
    assert.equal(desktopRows.length,standing.length);
    for(const [i,s] of standing.entries()){
      const summary=byType(mobile[i],'summary')[0];
      const cols=byType(desktopRows[i],'td').map(text);
      const sign=s.scoreDifference>0?`+${s.scoreDifference}`:String(s.scoreDifference);
      assert.deepEqual(cols,[s.rank,names[s.playerId],s.matchesPlayed,s.wins,s.draws,s.losses,s.scoreFor,s.scoreAgainst,sign,s.points].map(String));
      const cells=summary.props.children.filter(x=>x&&typeof x==='object');
      assert.deepEqual(cells.slice(0,4).map(text),[s.rank,names[s.playerId],s.matchesPlayed,s.points].map(String));
      assert.deepEqual(byType(mobile[i],'dd').map(text),[s.wins,s.draws,s.losses,s.scoreFor,s.scoreAgainst,sign].map(String));
      assert.equal(byType(mobile[i],'Link')[0].props.href,`/players/${s.playerId}`);
    }
    const ranking=section(tree,'statistics');
    assert.equal(byType(ranking,'details').length,32);
    assert.deepEqual(byType(ranking,'th').map(text),['Гравець','І','В','Н','П','ЗМ','ПМ','РМ']);
    assert.equal(byType(section(tree,'calendar'),'details').length,7);
    const bracket=byType(section(tree,'playoff'),'HistoricalBracket');
    assert.equal(bracket.length,1);assert.deepEqual(bracket[0].props.pairs,event.playoffPairs);assert.equal(bracket[0].props.series,event.format==='groups-and-win-series');
    assert.deepEqual(byType(tree,'a').filter(n=>n.props.href.startsWith('#')).map(n=>n.props.href),['#groups','#calendar','#playoff','#statistics']);
    assert.equal(byType(groups,'Emblem').length,64);
  }
  assert.equal(reads,2);
});
test('9D6B absent or failing emblem reader cannot suppress historical scores or links',async()=>{
  const render=load('components/HistoricalInterseason.tsx',{...common,'./public/SiteHeader':'Header','./public/SiteFooter':'Footer','./PlayerTableEmblem':'Emblem','./HistoricalPlayoffBracket':'HistoricalBracket','../lib/player-emblem-urls':{getPlayerEmblemUrls:async()=>{throw Error('offline')}},'../lib/interseason-history.mjs':history,'../lib/player-interseason-stats.mjs':stats});
  const tree=expand(await render({event:archive.events[0],names}));
  assert.equal(byType(section(tree,'groups'),'details').length,32);
  assert.ok(byType(tree,'Emblem').every(n=>n.props.src===undefined));
});
test('9D6B compact listing retains both archives and only real published event links',async()=>{
  let tournaments=[];
  const render=load('app/interseason/page.tsx',{...common,'../../components/public/SiteHeader':'Header','../../components/public/SiteFooter':'Footer','../../lib/interseason-history-server':{listHistoricalEvents:()=>archive.events,historicalNames:()=>names},'../../lib/interseason-public-data':{listPublishedInterseason:async()=>tournaments}});
  const links=tree=>byType(tree,'Link').map(n=>n.props.href);
  let tree=expand(await render());
  assert.deepEqual(links(tree),archive.events.map(e=>`/interseason/${e.slug}`));
  assert.match(text(tree),/Турнір готується/);assert.doesNotMatch(text(tree),/Double Elimination/);
  tournaments=[{id:'active',slug:'iron-cup-ukraine',title:'Iron Cup Ukraine',status:'active',kind:'double_elimination',participant_count:64},{id:'duplicate',slug:archive.events[0].slug}];
  tree=expand(await render());assert.deepEqual(links(tree),['/interseason/iron-cup-ukraine',...archive.events.map(e=>`/interseason/${e.slug}`)]);
  assert.doesNotMatch(text(tree),/Турнір готується/);
});
test('9D6B archive uses seasonal mobile pattern and confined desktop overflow',()=>{
  const s=src('components/HistoricalInterseason.tsx');
  assert.match(s,/grid-cols-\[28px_minmax\(0,1fr\)_26px_34px_14px\]/);
  assert.match(s,/className="lg:hidden"/);assert.match(s,/hidden min-w-0 overflow-x-auto lg:block/);
  assert.doesNotMatch(s,/min-w-\[4[23]0px\]/);
  assert.match(s,/row.rank<=4/);assert.match(s,/row.points/);
});
