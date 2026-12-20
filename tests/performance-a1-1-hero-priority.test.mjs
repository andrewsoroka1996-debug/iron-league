import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToString } from "react-dom/server";

const require = createRequire(import.meta.url);
const Image = require("next/image").default;
const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const filename = "/backgrounds/iron-league-stadium-symmetric-v2.webp";
const ast = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const images = [];
function visit(node) {
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === "Image") {
    if (node.attributes.properties.some(attr =>
      ts.isJsxAttribute(attr) && attr.name.getText(ast) === "src" &&
      attr.initializer && ts.isStringLiteral(attr.initializer) && attr.initializer.text === filename
    )) images.push(node);
  }
  ts.forEachChild(node, visit);
}
visit(ast);

function renderHero() {
  assert.equal(images.length, 1);
  const jsx = images[0].getText(ast);
  const compiled = ts.transpileModule("module.exports = (" + jsx + ");", {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const mod = { exports: {} };
  new Function("React", "Image", "module", compiled)(React, Image, mod);
  return renderToString(mod.exports);
}

test("home stadium keeps responsive dimensions and explicit eager high priority", () => {
  assert.equal(images.length, 1);
  const attrs = images[0].attributes.properties;
  const read = name => attrs.find(a => ts.isJsxAttribute(a) && a.name.getText(ast) === name);
  assert.equal(read("loading").initializer.text, "eager");
  assert.equal(read("fetchPriority").initializer.text, "high");
  assert.equal(read("sizes").initializer.text, "100vw");
  assert.equal(read("alt").initializer.text, "");
  assert.ok(read("fill"));
  assert.equal(read("quality").initializer.expression.getText(ast), "75");
  assert.equal(read("className").initializer.text, "object-cover object-[73%_40%] sm:object-[65%_center] lg:object-center");
  assert.equal(read("preload"), undefined);
});

test("installed React and Next emit one high-priority responsive preload and eager image", () => {
  const html = renderHero();
  const links = (html.match(/<link\b[^>]*>/g) || []).filter(tag => /rel="preload"/.test(tag));
  const imgs = html.match(/<img\b[^>]*>/g) || [];
  assert.equal(links.length, 1);
  assert.equal(imgs.length, 1);
  assert.match(links[0], /fetchpriority="high"/i);
  assert.match(imgs[0], /fetchpriority="high"/i);
  assert.match(imgs[0], /loading="eager"/);
  assert.match(links[0], /imagesizes="100vw"/i);
  assert.match(imgs[0], /sizes="100vw"/);
  const srcset = tag => tag.match(/(?:image)?srcset="([^"]+)"/i)?.[1];
  assert.ok(srcset(links[0]));
  assert.equal(srcset(links[0]), srcset(imgs[0]));
  assert.ok(srcset(imgs[0]).includes(encodeURIComponent(filename)));
});
