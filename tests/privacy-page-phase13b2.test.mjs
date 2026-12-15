import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const jsx = (type, props) => ({type, props});
const common = {'react/jsx-runtime': {jsx, jsxs: jsx}, 'next/link': 'Link'};
function load(path, stubs) {
  const {outputText, diagnostics} = ts.transpileModule(read(path), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true},
    reportDiagnostics: true,
  });
  assert.deepEqual(diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error), []);
  const module = {exports: {}};
  new Function('require', 'module', 'exports', outputText)(name => {
    assert.ok(Object.hasOwn(stubs, name), `Unexpected dependency: ${name}`);
    return stubs[name];
  }, module, module.exports);
  return module.exports;
}
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  return [value, ...nodes(value.props?.children)];
}
function text(value) {
  if (Array.isArray(value)) return value.map(text).join(' ');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return value?.props ? text(value.props.children) : '';
}
const policy = () => load('app/privacy/page.tsx', {...common,
  '../../components/public/SiteHeader': 'Header', '../../components/public/SiteFooter': 'Footer',
});

test('13B2 public policy renders without auth, database or request dependencies; canonical is stable', () => {
  const mod = policy(), tree = mod.default(), all = nodes(tree);
  assert.equal(mod.metadata.alternates.canonical, '/privacy');
  assert.equal(all.filter(n => n.type === 'main').length, 1);
  assert.equal(all.filter(n => n.type === 'h1').length, 1);
  assert.equal(all.filter(n => n.type === 'Header').length, 1);
  assert.equal(all.filter(n => n.type === 'Footer').length, 1);
  assert.match(text(tree), /За організацію обробки та захист персональних даних відповідає власник платформи Iron League\./);
  assert.match(text(tree), /З питань персональних даних можна звернутися до власника платформи Iron League через адміністрацію\./);
  assert.ok(all.some(n => n.props.href === 'https://t.me/andrew_sm_ef'));
  assert.doesNotMatch(read('app/privacy/page.tsx'), /['"]use client['"]|\bnotFound\(|\bredirect\(|process\.env|\bfetch\(/);
});

test('13B2 all 14 policy sections have unique reachable anchors and labeled headings', () => {
  const all = nodes(policy().default());
  const sections = all.filter(n => n.type === 'section');
  const ids = sections.map(n => n.props.id);
  assert.equal(ids.length, 14);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(all.filter(n => n.type === 'a' && n.props.href.startsWith('#')).map(n => n.props.href.slice(1)), ids);
  for (const section of sections) {
    assert.ok(nodes(section).some(n => n.type === 'h2' && n.props.id === section.props['aria-labelledby']));
    assert.match(section.props.className, /scroll-mt-28/);
  }
});

test('13B2 policy contains confirmed scope, minors, backup caveat and individual deletion requests', () => {
  const body = text(policy().default());
  for (const pattern of [/електронну адресу/, /eu-central-1/, /Vercel Web Analytics/, /приблизно за сім днів/, /від 13 років/, /до 18 років/, /згодою батьків/, /автоматичного видалення через особистий кабінет наразі немає/, /Збереження спортивної історії саме по собі не є підставою/]) assert.match(body, pattern);
});

test('13B2 shared footer link is rendered outside responsive-hidden navigation', () => {
  const footer = load('components/public/SiteFooter.tsx', {...common, 'next/image': 'Image'}).default();
  const all = nodes(footer), links = all.filter(n => n.props.href === '/privacy');
  assert.equal(links.length, 1);
  assert.equal(text(links[0]), 'Політика конфіденційності');
  assert.doesNotMatch(links[0].props.className, /\bhidden\b/);
  assert.ok(!nodes(all.find(n => n.type === 'nav')).includes(links[0]));
});

test('13B2 login notice precedes OAuth button for player and admin without invoking auth', () => {
  let calls = 0;
  const client = load('app/auth/discord/PublicDiscordLogin.tsx', {...common,
    react: {useState: value => [value, () => {}], useEffect: () => {}},
    '@supabase/ssr': {createBrowserClient: () => {calls++; throw Error('unexpected auth');}},
    '../../../lib/player-public-oauth-policy': {PUBLIC_ORIGIN: 'https://ironleague.com.ua', PUBLIC_SUPABASE_ORIGIN: 'https://example.invalid'},
    '../../../lib/admin-login-return': {adminReturnCookieHeader: () => '', adminLoginPath: () => '/admin/login'},
  }).default;
  for (const props of [{}, {adminReturnTo: '/admin', adminState: 'login'}]) {
    const tree = client(props), all = nodes(tree);
    const index = all.findIndex(n => n.props.href === '/privacy');
    assert.ok(index >= 0 && index < all.findIndex(n => n.type === 'button'));
    assert.match(text(tree), /електронну адресу/);
    assert.match(text(tree), /до 18 років потрібна згода/);
    assert.equal(all.filter(n => n.type === 'input').length, 0);
    assert.equal(all.find(n => n.type === 'button').props.disabled, false);
  }
  assert.equal(calls, 0);
});

test('13B2 public policy is discoverable in sitemap and outside private proxy matcher', () => {
  assert.match(read('app/sitemap.ts'), /const staticRoutes = \[[\s\S]*?"\/privacy"/);
  assert.match(read('proxy.ts'), /matcher: \['\/account', '\/admin\/:path\*'\]/);
});
