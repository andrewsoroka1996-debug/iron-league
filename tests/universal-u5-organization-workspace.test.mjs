import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as orgLib from '../lib/universal-organization.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const code=read('app/organization-admin/OrganizationConsole.tsx');
const out=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const jsx=(type,props,key)=>({type,props,key});
function nodes(v,visible=false){if(Array.isArray(v))return Array.from(v).flatMap(x=>nodes(x,visible));if(!v||typeof v!=='object'||!v.props||visible&&v.props.hidden)return [];return [v,...nodes(v.props.children,visible)];}
function text(v){if(Array.isArray(v))return v.map(text).join(' ');if(v&&typeof v==='object'&&v.props)return text(v.props.children);return ['string','number'].includes(typeof v)?String(v):'';}
function harness({role='owner',platform=false,status='active',preview=false}={}){
 const org={id:'org',slug:'sample',name:'Partner',status,revision:4,ratingsEnabled:false,role};
 const tournament={id:'cup',title:'Cup',status:'published',revision:2};
 const detail={...org,roster:[{playerId:'p1',activity:'active'}],admins:[{discordId:'111111111111111111',role:'owner',revoked:false},{discordId:'222222222222222222',role:'admin',revoked:false}],tournaments:[tournament]};
 const catalog=[{id:'p1',nickname:'One'},{id:'p2',nickname:'Two'}];
 const context={id:'cup',title:'Cup',status:'published',revision:2,stages:[{id:'stage',name:'Stage',status:'completed',playerIds:['p1']}]};
 const list={platform,organizations:[org]},fixture={list,detail,catalog,contexts:[context]};
 let si=0,ri=0;const states=[],refs=[],calls=[];
 const hooks={useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(initial){const i=ri++;return refs[i]??(refs[i]={current:initial});}};
 const modules={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':'Link','OfficialStagePanel':'OfficialStagePanel','OrganizationRequestsPanel':'OrganizationRequestsPanel','ConstructorEditor':'ConstructorEditor','universal-organization.mjs':orgLib};
 const cjs={exports:{}};
 runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>modules[n]??modules[n.split('/').at(-1)],window:{confirm:()=>true},fetch:async(url,opts)=>{assert.equal(url,'/api/universal-organizations');const cmd=JSON.parse(opts.body);calls.push(cmd);return {ok:true,json:async()=>({result:cmd.op==='list'?list:cmd.op==='detail'?detail:cmd.op==='context'?context:{ok:true},catalog})};}});
 function render(){si=ri=0;return cjs.exports.default({publishEnabled:true,resultsEnabled:true,submissionsEnabled:true,technicalEnabled:true,...(preview?{previewData:fixture}:{})});}
 function findButton(label){return nodes(render(),true).find(n=>n.type==='button'&&text(n).trim()===label);}
 function click(label){const b=findButton(label);assert.ok(b,label);assert.ok(!b.props.disabled,label);return b.props.onClick();}
 async function settle(){for(let i=0;i<12;i++)await Promise.resolve();}
 async function enter(){click('Завантажити мої організації');await settle();const b=nodes(render(),true).find(n=>n.type==='button'&&n.props['aria-pressed']===false&&text(n).includes('Partner'));assert.ok(b);b.props.onClick();await settle();}
 return {render,findButton,click,enter,settle,calls};
}
test('U5 preview renders each section with no network IO and no private result or constructor components',()=>{
 const h=harness({preview:true,platform:true});
 for(const label of ['Огляд','Турніри','Гравці','Адміністратори','Налаштування']){
  h.click(label);const tree=h.render();
  const nav=nodes(tree).find(n=>n.type==='nav');
  assert.equal(text(nodes(nav).find(n=>n.props['aria-current']==='page')),label);
  for(const type of ['OrganizationRequestsPanel','OfficialStagePanel','ConstructorEditor'])assert.ok(!nodes(tree).some(n=>n.type===type));
 }
 h.click('Турніри');h.click('Етапи');assert.ok(h.findButton('Матчі та результати').props.disabled);assert.ok(h.findButton('+ Створити турнір').props.disabled);assert.equal(h.calls.length,0);
});
test('U5 normal admin keeps roster and tournament access but cannot edit owner or platform settings',async()=>{
 const h=harness({role:'admin'});await h.enter();
 assert.ok(h.findButton('+ Створити турнір'));assert.ok(!h.findButton('Адміністратори'));
 assert.ok(nodes(h.render(),true).some(n=>n.type==='OrganizationRequestsPanel'));
 h.click('Гравці');assert.ok(!nodes(h.render(),true).some(n=>n.type==='OrganizationRequestsPanel'));
 assert.ok(h.findButton('Вилучити'));h.click('Налаштування');assert.ok(!h.findButton('Зберегти'));assert.ok(!h.findButton('Додати власника'));
 assert.deepEqual(h.calls.map(c=>c.op),['list','detail']);
 h.click('Турніри');h.click('Етапи');await h.settle();assert.equal(h.calls.at(-1).op,'context');h.click('Матчі та результати');assert.ok(nodes(h.render()).some(n=>n.type==='OfficialStagePanel'));
});
test('U5 owner and platform-only views preserve original role boundaries',async()=>{
 const owner=harness();await owner.enter();owner.click('Адміністратори');assert.ok(owner.findButton('Призначити'));assert.ok(!owner.findButton('Відкликати власника'));owner.click('Налаштування');assert.ok(owner.findButton('Зберегти'));assert.ok(!owner.findButton('Додати власника'));
 const platform=harness({role:null,platform:true});await platform.enter();assert.ok(!platform.findButton('+ Створити турнір'));platform.click('Адміністратори');assert.ok(platform.findButton('Відкликати власника'));assert.ok(!platform.findButton('Призначити'));platform.click('Налаштування');assert.ok(platform.findButton('Додати власника'));assert.ok(!platform.findButton('Зберегти'));
});
test('U5 local route fails closed in deployment and uses explicitly gated synthetic data',()=>{
 const local=read('app/organization-admin-preview/page.tsx');
 for(const x of ["NODE_ENV!=='development'","process.env.VERCEL","IRON_LEAGUE_ORGANIZATION_ADMIN_PREVIEW","localhost",'previewData={fixture}'])assert.ok(local.includes(x),x);
 assert.doesNotMatch(local,/supabaseAdmin|createRequestSession|fetch\(/);
 assert.match(code,/if\(preview\)return;/);assert.match(code,/!preview&&submissionsEnabled&&allowed&&<OrganizationRequestsPanel/);
});
