import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {players} from '../data/players.ts';
import {validateHistoricalArchive} from '../lib/interseason-history.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const archive=validateHistoricalArchive(JSON.parse(read('data/interseason-history.json')),players);
const names=Object.fromEntries([...players,...archive.newHistoricalProfiles].map(p=>[p.id,p.nickname]));
const jsx=(type,props)=>({type,props});
function expand(n){if(Array.isArray(n))return n.map(expand);if(!n||typeof n!=='object')return n;if(typeof n.type==='function')return expand(n.type(n.props));return {...n,props:{...n.props,children:expand(n.props?.children)}};}
function find(n,p){if(Array.isArray(n))return n.flatMap(x=>find(x,p));if(!n||typeof n!=='object')return [];return [...(p(n)?[n]:[]),...find(n.props?.children,p)];}
const by=(n,t)=>find(n,x=>x.type===t);
function text(n){if(Array.isArray(n))return n.map(text).join('');if(n==null||typeof n==='boolean')return '';if(typeof n==='object')return text(n.props?.children);return String(n);}
function harness(event){
  const state=[];let index=0,opened=0,closed=0;
  const dialog={open:false,showModal(){this.open=true;opened++},close(){this.open=false;closed++}};
  const react={useState(v){const i=index++;if(!(i in state))state[i]=v;return [state[i],v=>{state[i]=v}]},useRef:()=>({current:dialog}),useId:()=>':test:'};
  const stubs={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':'Link','./public/PublicNavigationLink':'Link','./PlayerTableEmblem':'Emblem'};
  const {outputText,diagnostics}=ts.transpileModule(read('components/HistoricalPlayoffBracket.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const module={exports:{}};new Function('require','module','exports',outputText)(n=>{assert.ok(Object.hasOwn(stubs,n),n);return stubs[n]},module,module.exports);
  return {dialog,counts:()=>[opened,closed],render(){index=0;return expand(module.exports.default({pairs:event.playoffPairs,names,emblems:{[event.championId]:'emblem'},series:event.format==='groups-and-win-series'}))}};
}
const cards=n=>find(n,x=>x.type==='button'&&x.props['data-pair']);
const tabs=n=>find(n,x=>x.type==='button'&&Object.hasOwn(x.props,'aria-pressed'));
const desktop=n=>find(n,x=>x.props?.className==='hidden min-w-0 overflow-x-auto pb-2 lg:block')[0];
const mobile=n=>find(n,x=>x.props?.className==='lg:hidden')[0];
function expectedScore(event,p){const g=p.games[0];return event.format==='groups-and-win-series'?[p.seriesWinsA,p.seriesWinsB]:g.homeId===p.playerA?[g.homeGoals,g.awayGoals]:[g.awayGoals,g.homeGoals];}
test('9D6C both archives preserve all 15 pairs, winner colour, real score orientation and optional emblems',()=>{
  for(const e of archive.events){const tree=harness(e).render(),all=cards(desktop(tree));assert.equal(all.length,15);
    for(const p of e.playoffPairs){const card=all.find(x=>x.props['data-pair']===p.id);assert.ok(card);const rows=card.props.children[1];assert.equal(rows.length,2);
      for(const [i,id] of [p.playerA,p.playerB].entries()){assert.equal(text(rows[i].props.children[1]),names[id]);assert.equal(text(rows[i].props.children[2]),String(expectedScore(e,p)[i]));assert.equal(rows[i].props.className.includes('text-emerald-300'),id===p.winnerId);assert.equal(by(rows[i],'Emblem')[0].props.src,id===e.championId?'emblem':undefined);}
    }
  }
});
test('9D6C desktop geometry connects exactly 14 actual winner paths and centers every next pair',()=>{
  for(const e of archive.events){const tree=harness(e).render(),paths=by(desktop(tree),'path');assert.equal(paths.length,14);
    for(const p of paths){const from=e.playoffPairs.find(x=>x.id===p.props['data-from']),to=e.playoffPairs.find(x=>x.id===p.props['data-to']);assert.equal(to.round,from.round+1);assert.equal(to.position,Math.ceil(from.position/2));assert.ok([to.playerA,to.playerB].includes(from.winnerId));const y=(x)=>(x.position-.5)*112*2**(x.round-1);assert.equal(p.props.d,`M0 ${y(from)} H14 V${y(to)} H28`);}
  }
});
test('9D6C mobile selects each round in order and retains exact 8/4/2/1 real cards',()=>{
  for(const e of archive.events){const h=harness(e);let tree=h.render();for(let i=0;i<4;i++){tabs(tree)[i].props.onClick();tree=h.render();assert.deepEqual(tabs(tree).map(x=>x.props['aria-pressed']),[0,1,2,3].map(x=>x===i));assert.deepEqual(cards(mobile(tree)).map(x=>x.props['data-pair']),e.playoffPairs.filter(p=>p.round===i+1).sort((a,b)=>a.position-b.position).map(p=>p.id));}}
});
test('9D6C opening every pair shows original individual games and profile links without changing layout; close clears details',()=>{
  for(const e of archive.events){const h=harness(e);let tree=h.render();for(const p of e.playoffPairs){cards(desktop(tree)).find(x=>x.props['data-pair']===p.id).props.onClick();tree=h.render();assert.equal(h.dialog.open,true);const modal=by(tree,'dialog')[0],games=find(modal,x=>x.props?.['data-game']);assert.equal(games.length,p.games.length);for(const [i,g] of p.games.entries()){assert.equal(games[i].props['data-game'],g.id);assert.equal(text(by(games[i],'strong')[0]),`${g.homeGoals} : ${g.awayGoals}`);assert.deepEqual(by(games[i],'Link').map(x=>x.props.href),[`/players/${g.homeId}`,`/players/${g.awayId}`]);}assert.equal(cards(desktop(tree)).length,15);by(modal,'button')[0].props.onClick();modal.props.onClose();tree=h.render();assert.equal(h.dialog.open,false);assert.equal(find(by(tree,'dialog')[0],x=>x.props?.['data-game']).length,0);}assert.deepEqual(h.counts(),[15,15]);}
});
