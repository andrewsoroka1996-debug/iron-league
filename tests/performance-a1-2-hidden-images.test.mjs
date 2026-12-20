import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToString } from "react-dom/server";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const mobile = readFileSync(new URL("../components/MobileHomeHero.tsx", import.meta.url), "utf8");

test("obsolete invisible mobile crest is removed, approved artwork is retained", () => {
  assert.doesNotMatch(page, /iron-league-hero-mobile-clear\.webp/);
  assert.match(page, /iron-league-hero-desktop-refined\.webp/);
  assert.match(mobile, /iron-league-mobile-concept-scene\.webp/);
});

test("desktop headline keeps the original image, while mobile selects an inline pixel", () => {
  const ast = ts.createSourceFile("page.tsx", page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const pictures = [];
  function visit(node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === "picture" &&
        node.getText(ast).includes("latestNews[0].image_url")) pictures.push(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.equal(pictures.length, 1);
  const code = ts.transpileModule("module.exports = (" + pictures[0].getText(ast) + ");", {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const mod = { exports: {} };
  new Function("React", "module", "latestNews", code)(React, mod, [{image_url:"https://example.org/news.webp", title:"News"}]);
  const html = renderToString(mod.exports);
  assert.match(html, /<picture/);
  assert.match(html, /<source media="\(width &lt; 64rem\)" srcSet="data:image\/gif;base64,/);
  assert.match(html, /<img src="https:\/\/example\.org\/news\.webp" alt="News"/);
  assert.match(html, /class="block h-auto max-h-\[520px\] w-full object-contain"/);
  assert.doesNotMatch(html, /<link\b/);
  assert.match(page, /src=\{item\.image_url\}\s+alt=\{item\.title\}\s+loading="lazy"/);
});
