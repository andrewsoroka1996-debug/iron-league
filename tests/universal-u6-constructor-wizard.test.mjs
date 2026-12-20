import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';
import * as constructor from '../lib/universal-constructor.mjs';
import * as organization from '../lib/universal-organization.mjs';
import * as draw from '../lib/universal-draw-calendar.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const code=read('app/admin/universal-constructor/ConstructorEditor.tsx');
const {outputText,diagnostics}=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
assert.equal(diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const jsx=(type,props,key)=>({type,props,key});
function nodes(v){if(Array.isArray(v))return v.flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
function text(v){if(Array.isArray(v))return v.map(text).join(' ');if(v&&typeof v==='object'&&v.props)return text(v.props.children);return ['string','number'].includes(typeof v)?String(v):'';}
function harness({live=false,append=false,legacy=false,failFirst=false}={}){
 let cursor=0;
 const states=[],calls=[],catalog=Array.from({length:8},(_,i)=>({id:'player-'+(i+1),nickname:'Player '+(i+1)}));
 const roster=catalog.slice(0,6).map((p,i)=>({playerId:p.id,activity:i===5?'reserve':'active'}));
 const scope=legacy?undefined:{orgId:'org',orgName:'Partner',roster,technicalEnabled:true,...(append?{append:{tournamentId:'cup',title:'Cup',revision:7,sourceIds:['stage']}}:{})};
 const hooks={useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];}};
 const modules={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':'Link','universal-constructor.mjs':constructor,'universal-organization.mjs':organization,'universal-draw-calendar.mjs':draw};
 const cjs={exports:{}};
 const fetch=async(url,opts)=>{const cmd=JSON.parse(opts.body);calls.push({url,cmd});return {ok:!failFirst||calls.length>1,json:async()=>({requestId:cmd.configuration.requestId,tournamentId:cmd.configuration.requestId})};};
 new Function('require','module','exports','crypto','fetch','window',outputText)(n=>modules[n]??modules[n.split('/').at(-1)],cjs,cjs.exports,webcrypto,fetch,{confirm:()=>true});
 function render(){cursor=0;return cjs.exports.default({catalog,live,scope,onBack:()=>{}});}
 function find(type,label){return nodes(render()).find(n=>n.type===type&&text(n).trim()===label);}
 function button(label){return find('button',label);}
 function click(label){const b=button(label);assert.ok(b,label);assert.ok(!b.props.disabled,label);return b.props.onClick();}
 function field(label,type='input'){const l=nodes(render()).find(n=>n.type==='label'&&text(n).trim().startsWith(label));const f=nodes(l).find(n=>n.type===type);assert.ok(f,label);return f;}
 function input(label,value,type){field(label,type).props.onChange({target:{value,checked:value}});}
 function step(n){assert.equal(nodes(render()).find(n=>n.props['aria-current']==='step')?.key,['Основне','Учасники','Правила','Жеребкування','Підтвердження'][n-1]);}
 function choose(n){for(let i=1;i<=n;i++)field('Player '+i).props.onChange();}
 function start(format='Плей-оф',count=4){if(!append)input('Назва турніру','Cup');field(format).props.onChange();click('Далі');choose(count);click('Далі');step(3);click('Далі');step(4);}
 return {render,button,click,input,field,step,choose,start,calls};
}

test('U6 validates title and roster, then supports a complete dry-run without network',()=>{
 const h=harness();h.step(1);h.click('Далі');h.step(1);assert.match(text(h.render()),/Вкажіть назву/);
 h.input('Назва турніру','Cup');h.click('Далі');h.step(2);h.choose(3);h.click('Далі');h.step(2);
 h.field('Player 4').props.onChange();h.click('Далі');h.step(3);h.click('Далі');h.step(4);
 assert.ok(h.button('До підтвердження').props.disabled);h.click('Сформувати за списком');h.click('До підтвердження');h.step(5);
 assert.match(text(h.render()),/Публікація в локальному перегляді недоступна/);assert.equal(h.calls.length,0);assert.ok(!h.button('Підтвердити та опублікувати'));
});
test('U6 preserves draw after navigating back and invalidates it when rules change',()=>{
 const h=harness();h.start();h.click('Випадкове жеребкування');h.click('До підтвердження');
 const summary=text(h.render());h.click('Назад');h.step(4);h.click('До підтвердження');assert.equal(text(h.render()),summary);
 h.click('Назад');h.click('Назад');h.input('Раунди','aggregate_two','select');h.click('Далі');assert.ok(h.button('До підтвердження').props.disabled);h.click('Сформувати за списком');h.click('До підтвердження');assert.match(text(h.render()),/Два матчі/);
});
test('U6 supports league, groups and group assignment without API writes',()=>{
 for(const format of ['Ліга','Групи']){const h=harness();h.start(format,4);h.click('Сформувати за списком');h.click('До підтвердження');assert.match(text(h.render()),new RegExp(format));assert.equal(h.calls.length,0);}
});
test('U6 review and publish uses the adjusted draw or group assignment',async()=>{
 for(const format of ['Плей-оф','Групи']){
  const h=harness({live:true});h.start(format,4);h.click('Сформувати за списком');
  const fields=nodes(h.render()).filter(n=>n.type==='select');
  const first=fields[0];assert.ok(first);
  const option=nodes(first).filter(n=>n.type==='option')[2];const expected=format==='Плей-оф'?text(option).trim().split('. ').at(-1):'Player 3';
  first.props.onChange({target:{value:format==='Плей-оф'?'2':'player-3'}});
  h.click('До підтвердження');await h.click('Підтвердити та опублікувати');
  const c=h.calls[0].cmd.configuration;
  if(format==='Плей-оф')assert.equal(c.draw[0],'player-'+expected.split(' ').at(-1));
  else assert.equal(c.groups[0][0],'player-3');
 }
});
test('U6 only sends publication after final review and retry keeps the same configuration',async()=>{
 const h=harness({live:true,failFirst:true});h.start();h.click('Сформувати за списком');assert.equal(h.calls.length,0);h.click('До підтвердження');
 await h.click('Підтвердити та опублікувати');assert.equal(h.calls.length,1);assert.ok(!h.button('Назад'));await h.click('Повторити той самий запит');assert.deepEqual(h.calls[0],h.calls[1]);assert.equal(h.calls[0].cmd.op,'publish');assert.match(text(h.render()),/Опубліковано/);
});
test('U6 append retains read-only title and sends original scope revision and source stages',async()=>{
 const h=harness({live:true,append:true});assert.equal(h.field('Назва турніру').props.readOnly,true);h.start();h.click('Сформувати за списком');h.click('До підтвердження');await h.click('Підтвердити та опублікувати');
 const {cmd}=h.calls[0];assert.deepEqual([cmd.op,cmd.tournamentId,cmd.revision,cmd.sourceIds],['append','cup',7,['stage']]);
});
test('U6 legacy publication still requires password and uses original endpoint',async()=>{
 const h=harness({live:true,legacy:true});h.start();h.click('Сформувати за списком');h.click('До підтвердження');assert.ok(h.button('Підтвердити та опублікувати').props.disabled);h.input('Пароль адміністратора','secret');await h.click('Підтвердити та опублікувати');assert.equal(h.calls[0].url,'/api/admin/universal-constructor');assert.equal(h.calls[0].cmd.password,'secret');
});
test('U6 technical mode does not allow reserve players to advance',()=>{
 const h=harness();h.input('Назва турніру','Cup');h.field('Технічний турнір').props.onChange({target:{checked:true}});h.click('Далі');h.choose(6);h.click('Далі');h.step(2);assert.match(text(h.render()),/активні гравці/);assert.equal(h.calls.length,0);
});
test('U6 preview route has development, host, flag and no-publish gates',()=>{
 const page=read('app/organization-constructor-preview/page.tsx');
 for(const s of ["NODE_ENV!=='development'","process.env.VERCEL","IRON_LEAGUE_ORGANIZATION_ADMIN_PREVIEW","localhost",'live={false}'])assert.ok(page.includes(s),s);
 assert.doesNotMatch(page,/supabase|fetch\(|requireAdminPage/);
});
