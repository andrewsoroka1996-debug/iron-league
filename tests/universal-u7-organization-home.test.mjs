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
 assert.match(page,/heroLayout: "split"/); assert.match(page,/heroLayout: "center"/);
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
