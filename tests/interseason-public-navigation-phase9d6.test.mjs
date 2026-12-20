import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const src = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Execute the actual component with a fake read adapter and JSX runtime.
const jsx = (type, props) => ({ type, props });
function component(path, stubs) {
  const { outputText, diagnostics } = ts.transpileModule(src(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    reportDiagnostics: true,
  });
  assert.equal(diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const module = { exports: {} };
  const require = name => {
    assert.ok(Object.hasOwn(stubs, name), `Unexpected dependency: ${name}`);
    return stubs[name];
  };
  new Function('require', 'module', 'exports', outputText)(require, module, module.exports);
  return module.exports.default;
}
const common = { 'react/jsx-runtime': { jsx, jsxs: jsx }, 'next/link': 'Link', './PublicNavigationLink': 'Link' };
function links(value) {
  if (Array.isArray(value)) return value.flatMap(links);
  if (!value || typeof value !== 'object') return [];
  return [...(value.type === 'Link' ? [value.props.href] : []), ...links(value.props?.children)];
}
test('9D6 public header shares archive link on desktop and mobile; footer keeps it visible on mobile', () => {
  const h = src('components/public/SiteHeader.tsx'), f = src('components/public/SiteFooter.tsx');
  assert.match(h, /label: "Міжсезонні", mobileLabel: "Міжсезонні турніри", href: "\/interseason"/);
  assert.equal((h.match(/navigation\.map\(/g) ?? []).length, 2);
  assert.match(h, /item\.mobileLabel \?\? item\.label/);
  assert.match(h, /pathname\.startsWith\(`\$\{href\}\/`\)/);
  assert.match(f, /item\.href === "\/interseason"\s*\? "col-span-2 sm:col-span-1"/);
  assert.match(f, /label: "Міжсезонні турніри", href: "\/interseason"/);
});
test('9D6 homepage block is separate from the unchanged seasonal card loop', () => {
  const h = src('app/page.tsx');
  assert.ok(h.indexOf('<HomeInterseason />') > h.indexOf('{tournaments.map('));
  assert.ok(h.indexOf('<HomeInterseason />') < h.indexOf('{/* NEWS */}'));
  assert.match(h, /const currentSeason = 3 as const/);
});
test('9D6 actual homepage block links the archive, does not read without schema, handles empty, errors and active publication', async () => {
  let reads = 0, events = [], fail = false;
  const render = component('components/public/HomeInterseason.tsx', { ...common, 'server-only': {}, '../../lib/interseason-public-data': { listPublishedInterseason: async () => { reads++; if (fail) throw Error('offline'); return events; } } });
  const key = 'IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED';
  const old = process.env[key];
  try {
    delete process.env[key];
    assert.deepEqual(links(await render()), ['/interseason']); assert.equal(reads, 0);
    process.env[key] = 'true';
    assert.deepEqual(links(await render()), ['/interseason']); assert.equal(reads, 1);
    events = [{ slug: 'completed', kind: 'double_elimination', status: 'completed' }, { slug: 'draft', kind: 'double_elimination', status: 'draft' }];
    assert.deepEqual(links(await render()), ['/interseason']);
    events.push({ slug: 'iron-cup-ukraine', kind: 'double_elimination', status: 'active', title: 'Iron Cup Ukraine', participant_count: 64 });
    assert.deepEqual(links(await render()), ['/interseason', '/interseason/iron-cup-ukraine']);
    fail = true; assert.deepEqual(links(await render()), ['/interseason']);
  } finally { if (old === undefined) delete process.env[key]; else process.env[key] = old; }
});
