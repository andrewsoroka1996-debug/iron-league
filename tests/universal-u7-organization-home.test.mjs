import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/OrganizationHomeTemplate.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const mod = {exports:{}};
new Function("require","module","exports",compiled)(name => name === "./OrganizationHomeTemplate.css" ? {} : require(name),mod,mod.exports);
const Template = mod.exports.default;
const brand = {name:"Example",initials:"EX",theme:{background:"#fff",surface:"#fff",raised:"#eee",text:"#111",muted:"#444",border:"#ddd",accent:"#123456",accentText:"#fff",heroText:"#111",heroShade:"none",radius:"6px",heroLayout:"center"}};
const render = props => renderToStaticMarkup(React.createElement(Template,{brand,...props}));
test("empty sections, links and account action are absent",()=>{
 const html=render({});
 assert.match(html,/Example/);
 assert.doesNotMatch(html,/id="org-(tournaments|results|news|archive|community)"|href="#org-|Мій кабінет/);
});
test("section order, visibility and unique navigation follow configuration",()=>{
 const html=render({brand:{...brand,sections:["results","tournaments","results"]},tournaments:[{id:"t",title:"Cup",href:"/cup"}],results:[{id:"r",home:"A",away:"B",score:"1 : 0",tournament:"Cup"}],news:[{id:"n",title:"Hidden"}]});
 assert.ok(html.indexOf('id="org-results"') < html.indexOf('id="org-tournaments"'));
 assert.equal((html.match(/id="org-results"/g)||[]).length,1);
 assert.doesNotMatch(html,/Hidden|id="org-news"/);
 assert.match(html,/href="\/cup"/);
});
test("branding, responsive images, theme and community are independently configurable",()=>{
 const html=render({brand:{...brand,logoSrc:"/logo.webp",desktopBackground:"/desktop.webp",mobileBackground:"/mobile.webp"},community:[{label:"Discord",href:"https://example.org/discord"}],accountHref:"/account"});
 assert.match(html,/\/logo.webp/); assert.match(html,/\/desktop.webp/); assert.match(html,/\/mobile.webp/);
 assert.match(html,/--org-accent:#123456/); assert.match(html,/id="org-community"/); assert.match(html,/href="\/account"/);
});
test("preview is opt-in, local only, with two finite themes and no data operations",()=>{
 const page=readFileSync(new URL("../app/organization-home-preview/page.tsx",import.meta.url),"utf8");
 for(const token of ["NODE_ENV","VERCEL","VERCEL_ENV","IRON_LEAGUE_ORGANIZATION_HOME_PREVIEW","localhost","127\\.0\\.0\\.1","x-forwarded-host","notFound()","?theme=arena","?theme=clean","демонстраційні дані"]) assert.ok(page.includes(token),token);
 assert.doesNotMatch(page,/fetch\(|supabase|use server/);
 const presets=readFileSync(new URL("../components/OrganizationHomeTheme.ts",import.meta.url),"utf8");
 assert.match(presets,/heroLayout: "split"/); assert.match(presets,/heroLayout: "center"/);
});

test("actual rendered class names match the scoped stylesheet without CSS module exports",()=>{
 const css=readFileSync(new URL("../components/OrganizationHomeTemplate.css",import.meta.url),"utf8");
 const html=render({brand:{...brand,logoSrc:"/logo.webp",desktopBackground:"/desktop.webp"},tournaments:[{id:"t",title:"Cup",href:"/cup"}],archive:[{id:"a",title:"Old"}],results:[{id:"r",home:"A",away:"B",score:"1 : 0",tournament:"Cup"}],news:[{id:"n",title:"News",href:"/news"}],community:[{label:"Discord",href:"https://example.org"}],contacts:[{label:"Contact",href:"https://example.net"}],accountHref:"/account"});
 assert.match(source,/import "\.\/OrganizationHomeTemplate\.css"/);
 assert.doesNotMatch(source,/module\.css/);
 assert.match(html,/class="il-oh-root"/);
 assert.match(html,/class="il-oh-heroImage"/);
 for (const [,classes] of html.matchAll(/class="([^"]+)"/g)) {
   for (const cls of classes.split(/\s+/)) assert.ok(css.includes("."+cls),cls);
 }
 assert.match(css,/\.il-oh-root \.il-oh-heroImage \{ position: absolute/);
 assert.match(css,/@media \(max-width: 640px\)/);
 for (const line of css.split("\n").filter(line=>line.trim().startsWith("."))) {
   for (const selector of line.split(" {")[0].split(",")) assert.ok(selector.trim().startsWith(".il-oh-root"),selector);
 }
});

test("private catalog homepage uses real scoped data, no demo content, and preserves paging",()=>{
 const page=readFileSync(new URL("../app/organizations/[slug]/page.tsx",import.meta.url),"utf8");
 assert.ok(page.indexOf("await readCatalog")<page.indexOf("if(result.mode==='preview')"));
 assert.ok(page.indexOf("if(!result)notFound()")<page.indexOf("<OrganizationHomeTemplate"));
 assert.match(page,/if\(result.mode==='preview'\)/);
 assert.match(page,/organizationHomeBrand\(organization.name/);
 assert.match(page,/tournamentUrl\(organization.slug,t.slug\)/);
 assert.match(page,/cards.filter\(t=>t.status==='published'\)/);
 assert.match(page,/cards.filter\(t=>t.status==='completed'\)/);
 assert.match(page,/previousHref:page>0\?href\(page-1\)/);
 assert.match(page,/nextHref:more\?href\(page\+1\)/);
 assert.match(page,/<CatalogShell/);
 assert.doesNotMatch(page,/preview-r1|Гравець 1|results=|news=|service_role|supabaseAdmin/);
});
test("empty catalog state and navigation render only when provided",()=>{
 const html=render({emptyTournamentsMessage:"No active tournaments",pageNav:{page:2,previousHref:"/org?page=1",nextHref:"/org?page=3"}});
 assert.match(html,/No active tournaments/);assert.match(html,/id="org-tournaments"/);
 assert.match(html,/href="\/org\?page=1"/);assert.match(html,/href="\/org\?page=3"/);
 assert.doesNotMatch(render({}),/Сторінки турнірів/);
});
test("actual catalog page renders owner home only after a successful read and preserves public branch",async()=>{
 const compile=(path,resolve)=>{
  const code=readFileSync(new URL(path,import.meta.url),"utf8");
  const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const m={exports:{}};
  new Function("require","module","exports",js)(resolve,m,m.exports);
  return m.exports;
 };
 const presets=compile("../components/OrganizationHomeTheme.ts",require);
 let catalog=null,called=0;
 const denied=new Error("NOT_FOUND");
 const Page=compile("../app/organizations/[slug]/page.tsx",name=>{
  if(name==="next/navigation")return {notFound:()=>{throw denied;}};
  if(name.endsWith("universal-catalog.mjs"))return {catalogPage:()=>0};
  if(name.endsWith("universal-catalog-server"))return {readCatalog:async()=>{called++;return catalog;}};
  if(name.endsWith("OrganizationHomeTemplate"))return {__esModule:true,default:Template};
  if(name.endsWith("OrganizationHomeTheme"))return presets;
  if(name.endsWith("UniversalCatalogUI"))return {CatalogShell:({children})=>React.createElement("div",{"data-legacy":true},children),TournamentCards:()=>null,Pages:()=>null,orgUrl:slug=>"/organizations/"+slug,tournamentUrl:(o,t)=>"/organizations/"+o+"/"+t,statusName:s=>s,card:"card"};
  return require(name);
 }).default;
 const input={params:Promise.resolve({slug:"partner-01"}),searchParams:Promise.resolve({theme:"clean"})};
 await assert.rejects(()=>Page(input),e=>e===denied);
 const view={organization:{slug:"partner-01",name:"Real organization",status:"active"},tournaments:[{slug:"real-cup",title:"Real completed cup",status:"completed",createdAt:"2026-12-18T00:00:00Z"}],more:true};
 catalog={mode:"preview",view};
 const html=renderToStaticMarkup(await Page(input));
 assert.match(html,/class="il-oh-root"/);assert.match(html,/Real completed cup/);
 assert.match(html,/href="\/organizations\/partner-01\/real-cup"/);
 assert.match(html,/theme=clean&amp;page=2/);
 assert.match(html,/--org-bg:#f3f4f8/);
 assert.doesNotMatch(html,/Гравець 1|data-legacy|id="org-results"|id="org-news"/);
 catalog={mode:"public",view};
 const publicHtml=renderToStaticMarkup(await Page(input));
 assert.match(publicHtml,/data-legacy/);assert.doesNotMatch(publicHtml,/il-oh-root|Закритий перегляд/);
 assert.equal(called,3);
});
