import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const header = readFileSync(new URL("../components/public/SiteHeader.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const compiled = ts.transpileModule(header, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true }}).outputText;
const LinkContext = React.createContext(null);
function Link({href, children, ...props}) {
  return React.createElement(LinkContext.Provider, {value: href}, React.createElement("a", {...props, href}, children));
}
function render(pendingHref) {
  const mod = {exports:{}};
  new Function("require", "module", "exports", compiled)(name => {
    if(name === "next/link") return {__esModule:true, default:Link, useLinkStatus:()=>({pending:React.useContext(LinkContext) === pendingHref && pendingHref !== null})};
    if(name === "next/navigation") return {usePathname:()=>"/"};
    if(name === "next/image") return {__esModule:true, default:()=>null};
    if (name === "./native-account-navigation") return {showNativeAccountNavigation:()=>{}};
    return require(name);
  }, mod, mod.exports);
  return renderToStaticMarkup(React.createElement(mod.exports.default));
}

test("pending markers are absent at rest and only present inside matching public links", () => {
  const idle = render(null);
  assert.doesNotMatch(idle, /data-il-nav-pending/);
  assert.match(idle, /class="il-nav-progress" aria-hidden="true"/);
  const busy = render("/matches");
  const markers = busy.match(/<span hidden="" aria-hidden="true" data-il-nav-pending=""><\/span>/g) || [];
  assert.equal(markers.length, 2); // desktop and the still-mounted mobile navigation
  assert.equal((render("/account").match(/data-il-nav-pending/g)||[]).length,0);
  assert.match(idle, /<a href="\/account"/);
  assert.doesNotMatch(header, /setTimeout|setInterval|preventDefault|router\.push|window\./);
});

test("progress is layout-independent and only animates while pending, with reduced motion support", () => {
  assert.match(css, /\.il-public-navigation > \.il-nav-progress\s*\{[^}]*position: absolute;[^}]*height: 2px;[^}]*pointer-events: none;/s);
  assert.match(css, /\.il-public-navigation:has\(\[data-il-nav-pending\]\) > \.il-nav-progress::before\s*\{\s*animation: il-nav-progress 1100ms 160ms ease-in-out infinite;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation: il-nav-progress-static 1ms 160ms forwards;/s);
  assert.match(css, /@keyframes il-nav-progress-static\s*\{\s*to \{ opacity: 1; \}/);
});
