import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToString } from "react-dom/server";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/public/SiteHeader.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;

function render() {
  const m = {exports:{}};
  new Function("require","module","exports",compiled)(name=>{
    if(name==="next/link") return {__esModule:true,default:({children,href,...props})=>React.createElement("a",{href,...props},children),useLinkStatus:()=>({pending:false})};
    if(name==="next/navigation") return {usePathname:()=>"/"};
    if (name === "./native-account-navigation") return {showNativeAccountNavigation:()=>{}};
    return require(name);
  },m,m.exports);
  return renderToString(React.createElement(m.exports.default));
}

test("full screen overlay is a decorative sibling and reuses the existing optimized logo candidate without another preload",()=>{
  const html=render();
  assert.match(html, /<\/header><div class="il-nav-overlay" aria-hidden="true">/);
  assert.doesNotMatch(html,/data-il-nav-pending=/);
  const imgs=html.match(/<img\b[^>]*>/g)||[];
  const logos=imgs.filter(tag=>tag.includes("iron-league-logo.jpg"));
  assert.equal(logos.length,2);
  const srcset=tag=>tag.match(/srcSet="([^"]+)"/i)?.[1];
  assert.ok(srcset(logos[0]));
  assert.equal(srcset(logos[0]),srcset(logos[1]));
  assert.match(logos[1],/loading="lazy"/);
  assert.match(logos[1],/alt=""/);
  const preloads=(html.match(/<link\b[^>]*>/g)||[]).filter(tag=>tag.includes("iron-league-logo.jpg") && tag.includes('rel="preload"'));
  assert.equal(preloads.length,1);
});

test("effect is non-blocking, viewport-fixed, inactive at rest and disabled under reduced motion",()=>{
  assert.match(css,/\.il-nav-overlay\s*\{[^}]*display: none;[^}]*position: fixed;[^}]*inset: 0;[^}]*pointer-events: none;[^}]*visibility: hidden;[^}]*opacity: 0;/s);
  assert.match(css,/\.il-public-navigation:has\(\[data-il-nav-pending\]\) \+ \.il-nav-overlay\s*\{\s*display: grid;\s*animation: il-nav-overlay-reveal 120ms 160ms ease-out forwards;/);
  assert.match(css,/animation: il-nav-overlay-wave 1050ms 160ms ease-in-out infinite;/);
  assert.match(css,/animation: il-nav-overlay-pulse 1150ms 160ms ease-in-out infinite;/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.il-public-navigation:has\(\[data-il-nav-pending\]\) \+ \.il-nav-overlay\s*\{\s*display: none;\s*animation: none;/s);
  assert.doesNotMatch(source,/setTimeout|setInterval|preventDefault|router\.push|window\./);
});
