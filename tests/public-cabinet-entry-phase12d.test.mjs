import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('components/public/SiteHeader.tsx');
const jsx=(type,props)=>({type,props});
function harness(pathname='/') {
  let open=false;
  const {outputText,diagnostics}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
  assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const stubs={'./native-account-navigation':{showNativeAccountNavigation:()=>{}},'react/jsx-runtime':{jsx,jsxs:jsx},'next/image':'Image','next/link':'Link','next/navigation':{usePathname:()=>pathname},react:{useState:()=>[open,value=>{open=typeof value==='function'?value(open):value}]}};
  const module={exports:{}};
  new Function('require','module','exports',outputText)(name=>{assert.ok(Object.hasOwn(stubs,name),`Unexpected dependency: ${name}`);return stubs[name]},module,module.exports);
  return {render:()=>module.exports.default()};
}
function find(node,pred){if(Array.isArray(node))return node.flatMap(n=>find(n,pred));if(!node||typeof node!=='object')return [];return [...(pred(node)?[node]:[]),...find(node.props?.children,pred)];}
const byType=(tree,type)=>find(tree,n=>n.type===type);
const cabinet=tree=>find(tree,n=>n.props?.href==='/account');
const links=['/','/matches','/divisions','/#tournaments','/interseason','/players','/coefficients','/history','/news'];
test('12D one accessible public cabinet link, independent of mobile menu, with both responsive labels',()=>{
  const h=harness();const tree=h.render();const [entry]=cabinet(tree);
  assert.equal(cabinet(tree).length,1);assert.equal(entry.type,'a');assert.equal(entry.props['aria-label'],'Мій кабінет');
  assert.match(entry.props.className,/min-h-11/);assert.match(entry.props.className,/border-il-gold/);assert.match(entry.props.className,/focus-visible:outline/);
  assert.deepEqual(byType(entry,'span').map(n=>n.props.children),['Кабінет','Мій кабінет']);
  assert.match(byType(entry,'span')[0].props.className,/xl:hidden/);assert.match(byType(entry,'span')[1].props.className,/hidden.*xl:inline/);
  const menu=byType(tree,'button')[0];assert.equal(menu.props['aria-expanded'],false);menu.props.onClick();
  const opened=h.render();assert.equal(cabinet(opened).length,1);assert.equal(byType(opened,'button')[0].props['aria-expanded'],true);
  cabinet(opened)[0].props.onClick();assert.equal(byType(h.render(),'button')[0].props['aria-expanded'],false);
});
test('12D both original public menus preserve all routes and current-page semantics',()=>{
  const tree=harness('/news/article').render();const navs=byType(tree,'nav');assert.equal(navs.length,2);
  for(const nav of navs){const items=byType(nav,'Link');assert.deepEqual(items.map(n=>n.props.href),links);assert.equal(items.filter(n=>n.props['aria-current']==='page')[0].props.href,'/news');assert.equal(cabinet(nav).length,0);}
  assert.match(navs[0].props.className,/hidden.*xl:flex/);assert.match(navs[1].props.className,/xl:hidden/);
});
test('12D explicit navigation only, no auth, network or storage side effects in public header',()=>{
  assert.doesNotMatch(source,/\b(?:fetch|createClient|useEffect|router\.prefetch)\b|supabase|\/api\/|document\.cookie|localStorage|sessionStorage/i);
  assert.doesNotMatch(source,/href="\/auth\/discord"/);
  assert.match(read('app/account/page.tsx'),/if \(!playerAccountsEnabled\(process\.env\.PLAYER_ACCOUNTS_ENABLED\)\) notFound\(\)/);
  assert.match(read('app/account/page.tsx'),/client\.auth\.getUser\(\)/);
  assert.match(read('app/account/page.tsx'),/publicLoginAvailable \? \(/);
});
