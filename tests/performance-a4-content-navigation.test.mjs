import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const src = read('components/public/PublicNavigationLink.tsx');
const compiled = ts.transpileModule(src,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
function render(pending,prefetch){
 const m={exports:{}}; let received;
 new Function('require','module','exports',compiled)(name=>name==='next/link'?{__esModule:true,default:({children,prefetch,...props})=>{received=prefetch;return React.createElement('a',props,children)},useLinkStatus:()=>({pending})}:require(name),m,m.exports);
 const html=renderToStaticMarkup(React.createElement(m.exports.default,{href:'/divisions/1?season=3',prefetch},'Сезон 3'));
 return {html,received};
}
test('public content link preserves destination and prefetch policy, marker is pending-only',()=>{
 const idle=render(false,false),active=render(true,false);
 assert.match(idle.html,/href="\/divisions\/1\?season=3"/);
 assert.doesNotMatch(idle.html,/data-il-content-pending/);
 assert.match(active.html,/hidden="" aria-hidden="true" data-il-content-pending=""/);
 assert.equal(active.received,false);assert.equal(render(false,undefined).received,undefined);
 assert.doesNotMatch(src,/setTimeout|setInterval|preventDefault|router\.push|window\.|fetch\(/);
});
test('selected public routes opt in, existing CSS effect remains delayed and respects reduced motion',()=>{
 for(const file of ['components/DivisionPage.tsx','components/GroupStagePage.tsx','app/tournaments/associations/page.tsx','app/tournaments/coop-cup/page.tsx','app/tournaments/division-cups/page.tsx','app/tournaments/qualification/page.tsx','app/tournaments/european-super-cup/page.tsx','app/players/page.tsx','app/players/[id]/page.tsx','app/divisions/page.tsx','app/page.tsx','app/history/page.tsx','components/history/HistorySeasonLayout.tsx']){
  const content=read(file);assert.match(content,/<PublicNavigationLink\b/,file);
  assert.match(content,/<SiteHeader\b|<PublicNavigationOverlay\b/,file);
 }
 const css=read('app/globals.css');
 assert.match(css,/main:has\(\[data-il-content-pending\]\) > \.il-nav-overlay\s*\{\s*display: grid;\s*animation: il-nav-overlay-reveal 120ms 160ms ease-out forwards;/);
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{\s*main:has\(\[data-il-content-pending\]\) > \.il-nav-overlay\s*\{\s*display: none;/);
});

const nativeSource=read('components/public/native-account-navigation.ts');
const nativeModule={exports:{}};
new Function('require','module','exports',ts.transpileModule(nativeSource,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(require,nativeModule,nativeModule.exports);
const show=nativeModule.exports.showNativeAccountNavigation;
function nativeEvent(overrides={},options={}){
 const attrs=new Map([['href','/account']]),listeners=new Map(),timers=new Map();let id=0;
 const view={location:{pathname:options.pathname??'/'},setTimeout(fn,ms){assert.equal(ms,8000);timers.set(++id,fn);return id;},clearTimeout(key){timers.delete(key);},addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
 const anchor={target:options.target??'',ownerDocument:{defaultView:view},getAttribute:key=>attrs.get(key)??null,hasAttribute:key=>attrs.has(key),setAttribute:(key,value)=>attrs.set(key,value),removeAttribute:key=>attrs.delete(key)};
 const event={currentTarget:anchor,button:0,defaultPrevented:false,preventDefault(){assert.fail('native navigation must not be intercepted');},...overrides};
 return {event,attrs,listeners,timers};
}
test('cabinet remains a native anchor; feedback starts only on same-tab click and clears on pagehide or timeout',()=>{
 const header=read('components/public/SiteHeader.tsx');
 assert.match(header,/<a\s+href="\/account"\s+aria-label="Мій кабінет"\s+onClick=\{\(event\) => \{\s*setMenuOpen\(false\);\s*showNativeAccountNavigation\(event\);/);
 assert.doesNotMatch(nativeSource,/\b(?:fetch|prefetch|preventDefault|pushState|replaceState)\s*\(|\b(?:router|localStorage|sessionStorage)\s*\.|location\s*=/);
 for(const override of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{defaultPrevented:true}]){
  const h=nativeEvent(override);show(h.event);assert.equal(h.attrs.has('data-il-nav-pending'),false);assert.equal(h.timers.size,0);
 }
 for(const options of [{pathname:'/account'},{target:'_blank'}]){
  const h=nativeEvent({},options);show(h.event);assert.equal(h.attrs.has('data-il-nav-pending'),false);
 }
 for(const reason of ['pagehide','timeout']){
  const h=nativeEvent();show(h.event);show(h.event);
  assert.equal(h.attrs.has('data-il-nav-pending'),true);assert.equal(h.timers.size,1);
  (reason==='pagehide'?h.listeners.get('pagehide'):[...h.timers.values()][0])();
  assert.equal(h.attrs.has('data-il-nav-pending'),false);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);
 }
});

test('active and archived tournaments, history and table profile links all use pending feedback',()=>{
 const files=['components/public/HomeInterseason.tsx','app/interseason/page.tsx','app/interseason/[slug]/page.tsx','components/HistoricalInterseason.tsx','components/HistoricalPlayoffBracket.tsx','components/InterseasonDoubleEliminationBracket.tsx','components/SeasonWinners.tsx','components/PlayerInterseasonStats.tsx','components/AssociationCupMatches.tsx','components/DivisionPage.tsx','components/GroupStagePage.tsx','components/DivisionSchedule.tsx','components/EuropeanCupCalendar.tsx','app/tournaments/associations/page.tsx','app/tournaments/coop-cup/page.tsx','app/tournaments/division-cups/page.tsx','app/tournaments/qualification/page.tsx','app/tournaments/european-super-cup/page.tsx','app/history/overall/page.tsx','app/coefficients/page.tsx'];
 for(const file of files){
  const ast=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let count=0;
  function visit(node){
   if(ts.isJsxElement(node)){
    const open=node.openingElement;const href=open.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(ast)==='href');
    if(href?.initializer&&/\/(players|interseason)\//.test(href.initializer.getText(ast))){
     assert.equal(open.tagName.getText(ast),'PublicNavigationLink',file+' '+href.initializer.getText(ast));count++;
    }
   }
   ts.forEachChild(node,visit);
  }
  visit(ast);assert.ok(count>0,file);
 }
 assert.match(read('components/public/HomeInterseason.tsx'),/<PublicNavigationLink href=\{\x60\/interseason\/\$\{active\.slug\}/);
 assert.match(read('components/DivisionPage.tsx'),/<PublicNavigationLink prefetch=\{false\}[\s\S]*?href=\{\x60\/players\//);
});
