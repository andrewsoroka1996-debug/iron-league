import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const source=readFileSync(new URL('../app/admin/AdminClient.tsx',import.meta.url),'utf8');
const out=ts.transpileModule(source+'\nexport {SeasonResultPicker};',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const jsx=(type,props,key)=>({type,props,key});
const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
const text=v=>Array.isArray(v)?Array.from(v).map(text).join(' '):v&&typeof v==='object'&&v.props?text(v.props.children):typeof v==='string'||typeof v==='number'?String(v):'';
const find=(tree,id)=>nodes(tree).find(n=>n.props.id===id);
const options=(tree)=>nodes(find(tree,'season-result-match')).filter(n=>n.type==='option'&&n.props.value).map(n=>n.props.value);
const fixture=[
  {id:'m1',season:3,division:1,round:1,home_id:'a-id',away_id:'b-id',home_goals:null,away_goals:null,status:'scheduled'},
  {id:'m2',season:3,division:1,round:4,home_id:'b-id',away_id:'a-id',home_goals:2,away_goals:3,status:'finished'},
  {id:'m3',season:3,division:1,round:4,home_id:'c-id',away_id:'d-id',home_goals:null,away_goals:null,status:'closed_unplayed'},
  {id:'m4',season:3,division:1,round:8,home_id:'c-id',away_id:'a-id',home_goals:null,away_goals:null,status:'scheduled'},
];
const names={'a-id':'Альфа','b-id':'Bravo','c-id':'Charlie','d-id':'Delta'};
const roster=Object.fromEntries([1,2,3,4].map(n=>['division'+n,{players:[...Object.keys(names),...Array.from({length:12},(_,i)=>`fixture-${i}`)]}]));
const response=(matches,ok=true)=>({ok,json:async()=>ok?{matches}:{error:'read failed'}});
function harness(fetcher=async()=>response(fixture)){
  const slots=[],effects=[];let i=0;
  const depsSame=(a,b)=>a&&b&&a.length===b.length&&a.every((x,j)=>Object.is(x,b[j]));
  const hooks={useState(initial){const k=i++;if(!(k in slots))slots[k]={v:typeof initial==='function'?initial():initial};return [slots[k].v,v=>{slots[k].v=typeof v==='function'?v(slots[k].v):v;}];},useRef(v){const k=i++;return slots[k]??=( {current:v});},useMemo(fn,deps){const k=i++;if(!depsSame(slots[k]?.deps,deps))slots[k]={v:fn(),deps};return slots[k].v;},useCallback(fn,deps){return hooks.useMemo(()=>fn,deps);},useEffect(fn,deps){const k=i++;if(!depsSame(slots[k]?.deps,deps)){slots[k]={deps};effects.push(fn);}}};
  const modules={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'../../data/players':{players:Object.entries(names).map(([id,nickname])=>({id,nickname}))},'../../components/admin/WeeklyMatchesAdmin':'Weekly','./ResultRestoreButton':'Restore','./UnplayedMatchActions':'Close',...Object.fromEntries([1,2,3,4].map(n=>['../../data/seasons/season-'+n,{['season'+n]:roster}]))};
  const cjs={exports:{}};runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];},fetch:fetcher,window:{confirm:()=>true}});
  const render=()=>{i=0;return cjs.exports.default();};
  const flush=async()=>{for(const fn of effects.splice(0))fn();await new Promise(r=>setImmediate(r));};
  const picker=tree=>nodes(tree).find(n=>n.type===cjs.exports.SeasonResultPicker);
  const renderPicker=props=>cjs.exports.SeasonResultPicker(props);
  return {render,flush,picker,renderPicker};
}
const change=(node,value)=>node.props.onChange({target:{value}});
const form=tree=>nodes(tree).find(n=>n.type==='form');
const goalFields=tree=>nodes(tree).filter(n=>n.type==='input'&&n.props.type==='number');
const button=(tree,name)=>nodes(tree).find(n=>n.type==='button'&&text(n).includes(name));
function pickerFixture(overrides={}){const calls=[];const props={matches:fixture,rounds:[1,4,8],round:1,matchId:'',search:'',disabled:false,getNickname:id=>names[id],onSearch:v=>calls.push(['search',v]),onRound:v=>calls.push(['round',v]),onMatch:m=>calls.push(['match',m.id,m.round]),onClearMatch:()=>calls.push(['clear']),...overrides};return {tree:harness().renderPicker(props),calls};}
test('11H3 picker defaults to exact selected round and preserves independent real matches',()=>{const {tree}=pickerFixture();assert.deepEqual(options(tree),['m1']);assert.match(text(tree),/Не зіграно/);assert.equal(find(tree,'season-result-match').props.value,'');});
test('11H3 case-insensitive search across division rounds, exact home/away orientation and status',()=>{const {tree,calls}=pickerFixture({search:'  АЛЬФА '});assert.deepEqual(options(tree),['m1','m2','m4']);assert.match(text(tree).replace(/\s+/g," "),/Тур 4 · Bravo — Альфа · 2 : 3/);change(find(tree,'season-result-match'),'m2');assert.deepEqual(calls,[['match','m2',4]]);const closed=pickerFixture({search:'delta'}).tree;assert.match(text(closed),/Без результату/);assert.deepEqual(options(closed),['m3']);});
test('11H3 search by stable ID, zero matches, null round and no implicit selection',()=>{assert.deepEqual(options(pickerFixture({search:'c-id'}).tree),['m3','m4']);const {tree}=pickerFixture({search:'missing',matches:[...fixture,{...fixture[0],id:'bad',round:null}]});assert.deepEqual(options(tree),[]);assert.equal(find(tree,'season-result-match').props.disabled,true);assert.match(text(tree),/Матчів не знайдено/);});
test('11H3 picker controls report explicit search, tour, selection and clear; disabled controls',()=>{const {tree,calls}=pickerFixture();change(find(tree,'season-result-search'),'bravo');change(find(tree,'season-result-round'),'8');change(find(tree,'season-result-match'),'');assert.deepEqual(calls,[['search','bravo'],['round',8],['clear']]);let prevented=false;find(tree,'season-result-search').props.onKeyDown({key:'Enter',preventDefault(){prevented=true;}});assert.equal(prevented,true);const d=pickerFixture({disabled:true}).tree;for(const id of ['season-result-round','season-result-match','season-result-search'])assert.equal(find(d,id).props.disabled,true);});
test('11H3 actual page selects cross-round fixture, posts exact old payload, preserves round/search and clears selection',async()=>{const calls=[];const h=harness(async(url,init)=>{calls.push([url,init]);return url==='/api/admin/result'?{ok:true,json:async()=>({updated:false})}:response(fixture);});h.render();await h.flush();let tree=h.render();change(find(tree,'season-admin-password'),'dummy-test');h.picker(tree).props.onSearch('charlie');tree=h.render();const picker=h.renderPicker(h.picker(tree).props);change(find(picker,'season-result-match'),'m4');tree=h.render();await h.flush();tree=h.render();assert.equal(h.picker(tree).props.round,8);const goals=goalFields(tree);assert.deepEqual(goals.map(n=>n.props['aria-label']),['Голи: Charlie','Голи: Альфа']);change(goals[0],'5');change(goals[1],'2');tree=h.render();await form(tree).props.onSubmit({preventDefault(){}});tree=h.render();await h.flush();tree=h.render();assert.equal(h.picker(tree).props.round,8);assert.equal(h.picker(tree).props.search,'charlie');assert.equal(h.picker(tree).props.matchId,'');assert.deepEqual(JSON.parse(calls.find(x=>x[0]==='/api/admin/result')[1].body),{password:'dummy-test',season:3,division:1,round:8,home_id:'c-id',away_id:'a-id',home_goals:5,away_goals:2});assert.equal(calls.filter(x=>x[0]==='/api/admin/result').length,1);});
test('11H3 actual page keeps existing finished scores, cancellation and restore/close controls',async()=>{const h=harness();h.render();await h.flush();let t=h.render();h.picker(t).props.onMatch(fixture[1]);t=h.render();await h.flush();t=h.render();assert.deepEqual(goalFields(t).map(x=>x.props.value),['2','3']);assert.ok(button(t,'Оновити результат'));assert.ok(button(t,'Скасувати результат'));const types=nodes(t).map(x=>x.type);assert.ok(types.includes('Restore'));assert.ok(types.includes('Close'));});
test('11H3 stale response from previous division is ignored; current search is reset',async()=>{let resolveOld;const old=new Promise(r=>{resolveOld=r;});const second=[{...fixture[0],id:'other',division:2}];const h=harness(url=>url.includes('division=1')?old:Promise.resolve(response(second)));h.render();await h.flush();let t=h.render();change(find(t,'season-admin-division'),'2');h.render();await h.flush();t=h.render();assert.deepEqual(options(h.renderPicker(h.picker(t).props)),['other']);resolveOld(response(fixture));await new Promise(r=>setImmediate(r));t=h.render();assert.deepEqual(options(h.renderPicker(h.picker(t).props)),['other']);assert.equal(h.picker(t).props.search,'');});
test('11H3 calendar error or wrong scope never exposes an empty draw as available or stale result form',async()=>{for(const bad of [response([],false),response([{...fixture[0],division:2}])]){const h=harness(async()=>bad);h.render();await h.flush();let t=h.render();assert.equal(h.picker(t),undefined);assert.match(text(t),/Не вдалося завантажити календар/);assert.ok(button(t,'Повторити завантаження'));assert.equal(button(t,'Зберегти результат'),undefined);}});

test('11H3 unavailable calendar cannot enable season 4 draw; successful retry restores actual inventory',async()=>{let ok=false;const h=harness(async url=>ok?response([{...fixture[0],season:4}]):response([],false));h.render();await h.flush();let t=h.render();change(find(t,'season-admin-season'),'4');h.render();await h.flush();t=h.render();button(t,'Календар').props.onClick();t=h.render();assert.equal(button(t,'Провести жеребкування').props.disabled,true);assert.match(text(t),/Не вдалося завантажити календар/);ok=true;button(t,'Повторити').props.onClick();await new Promise(r=>setImmediate(r));t=h.render();assert.match(text(t),/Тур\s+1/);assert.doesNotMatch(text(t),/Не вдалося завантажити календар/);assert.equal(button(t,'Календар уже створено').props.disabled,true);});
