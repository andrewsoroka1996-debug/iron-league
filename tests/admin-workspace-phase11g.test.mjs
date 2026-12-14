import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import {ADMIN_SECTIONS,adminNavigation,mobileQuickLinks} from '../components/admin/admin-navigation.ts';
import {ADMIN_RETURN_PATHS} from '../lib/admin-login-return.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const all={results:true,draw:true,interseason:true,accounts:true};
test('11G every existing guarded page is linked exactly once, all flag combinations preserve availability',()=>{
  assert.equal(ADMIN_SECTIONS.length,11);
  assert.deepEqual(ADMIN_SECTIONS.map(x=>x.href).sort(),[...ADMIN_RETURN_PATHS].sort());
  for(let mask=0;mask<16;mask++){
    const flags=Object.fromEntries(Object.keys(all).map((k,i)=>[k,Boolean(mask&(1<<i))]));
    const links=adminNavigation(flags),quick=mobileQuickLinks(links);
    assert.equal(new Set(links.map(x=>x.href)).size,links.length);
    assert.equal(links.length,7+Object.values(flags).filter(Boolean).length);
    assert.equal(quick.length,3);assert.equal(quick[0].id,'matches');
    assert.ok(quick.every(x=>links.includes(x)));
    for(const [key,on] of Object.entries(flags))assert.equal(links.some(x=>x.id===key),on);
  }
});
test('11G shell is only rendered after each original page guard, not on login',()=>{
  for(const item of ADMIN_SECTIONS){const s=read('app'+item.href+'/page.tsx');assert.ok(s.indexOf('await requireAdminPage(')<s.indexOf('<AdminWorkspace'));assert.ok(s.includes(`current="${item.id}"`));}
  const images=read('app/admin/player-emblems/page.tsx');assert.ok(images.indexOf('await requireAdminPage(true')<images.indexOf('<AdminImagesClient'));
  assert.doesNotMatch(read('app/admin/login/page.tsx'),/AdminWorkspace/);
});
const jsx=(type,props)=>({type,props});
function loadClient({collapsed=false}={}){
  const calls=[],refs=[{current:{open:false,showModal(){this.open=true;calls.push('show');},close(){this.open=false;calls.push('close');}}},{current:{focus(){calls.push('focus');}}}];
  let index=0,refIndex=0;
  const hooks={useState:v=>{const initial=index++===0?collapsed:v;return [initial,v=>calls.push(['state',v])];},useRef:()=>refs[refIndex++],useEffect:()=>{}};
  const modules={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx},'./admin-navigation':{ADMIN_SECTIONS,mobileQuickLinks}};
  const cjs={exports:{}};
  const result=ts.transpileModule(read('components/admin/AdminWorkspaceClient.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.equal(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  runInNewContext(result.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(n in modules,n);return modules[n];},sessionStorage:{setItem:(...a)=>calls.push(a)},window:{matchMedia:()=>({matches:false})}});
  return {view:cjs.exports.default,calls};
}
const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
test('11G actual component renders identical allowed sections in desktop and mobile menus, active links and unmodified child',()=>{
  for(const flags of [all,{results:false,draw:false,interseason:false,accounts:false}]){
    const nav=adminNavigation(flags),child=jsx('main',{children:'existing form'}),h=loadClient(),output=h.view({current:'matches',navigation:nav,children:child});
    const ns=nodes(output),navs=ns.filter(x=>x.type==='nav');assert.equal(navs.length,3);
    for(const n of [navs[0],navs[2]]){const anchors=nodes(n).filter(x=>x.type==='a');assert.deepEqual(anchors.map(x=>x.props.href),nav.map(x=>x.href));assert.equal(anchors.filter(x=>x.props['aria-current']==='page').length,1);}
    assert.ok(ns.includes(child));
    for(const item of ADMIN_SECTIONS.filter(x=>!nav.includes(x)))assert.ok(!ns.some(x=>x.type==='a'&&x.props.href===item.href));
  }
});
test('11G real component handlers toggle only the visual preference and close mobile dialog',()=>{
  const h=loadClient(),ns=nodes(h.view({current:'matches',navigation:adminNavigation(all),children:null}));
  ns.find(x=>x.props['aria-controls']==='il-admin-desktop-navigation').props.onClick();
  assert.deepEqual(h.calls,[['state',true],['il-admin-sidebar-collapsed-v1','1']]);
  ns.find(x=>x.props['aria-haspopup']==='dialog').props.onClick();assert.ok(h.calls.includes('show'));
  ns.find(x=>x.props['aria-label']==='Закрити меню').props.onClick();assert.ok(h.calls.includes('close'));
  ns.find(x=>x.type==='dialog').props.onClose();assert.ok(h.calls.includes('focus'));
});
test('11G scoped CSS provides desktop collapse, bottom clearance, safe area and mobile modal without API or credential logic',()=>{
  const css=read('components/admin/admin-workspace.css'),client=read('components/admin/AdminWorkspaceClient.tsx');
  assert.match(css,/grid-template-columns:242px minmax\(0,1fr\)/);assert.match(css,/grid-template-columns:72px minmax\(0,1fr\)/);
  assert.match(css,/padding-bottom:calc\(var\(--il-admin-bar\) \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(css,/\.il-admin-dialog::backdrop/);assert.doesNotMatch(css,/^\s*(?:html|body)\s*\{/m);
  assert.doesNotMatch(client,/fetch\(|\/api\/|password|document\.cookie|localStorage|supabase/i);
});
