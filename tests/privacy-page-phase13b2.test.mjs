import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const jsx = (type, props) => ({type, props});
const common = {'react/jsx-runtime': {jsx, jsxs: jsx}, 'next/link': 'Link', './PublicNavigationLink': 'Link'};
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

test('18E8 all 13 policy sections have unique reachable anchors and labeled headings', () => {
  const all = nodes(policy().default());
  const sections = all.filter(n => n.type === 'section');
  const ids = sections.map(n => n.props.id);
  assert.equal(ids.length, 13);
  assert.ok(!ids.includes('email'));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(all.filter(n => n.type === 'a' && n.props.href.startsWith('#')).map(n => n.props.href.slice(1)), ids);
  for (const section of sections) {
    assert.ok(nodes(section).some(n => n.type === 'h2' && n.props.id === section.props['aria-labelledby']));
    assert.match(section.props.className, /scroll-mt-28/);
  }
});

test('13B2 policy contains confirmed scope, minors, backup caveat and individual deletion requests', () => {
  const body = text(policy().default());
  for (const pattern of [/Електронна адреса не потрібна/, /тимчасово надходити від Discord/, /видаляється з активних записів авторизації/, /службових облікових записів адміністрації електронні адреси можуть зберігатися/, /раніше виданих токенах/, /eu-central-1/, /Vercel Web Analytics/, /приблизно за сім днів/, /від 13 років/, /до 18 років/, /згодою батьків/, /самостійно видалити обліковий запис через налаштування особистого кабінету/, /Редакція 1\.2/, /адміністративними повноваженнями/, /Дані, отримані від Discord, підлягають оперативному видаленню/, /Збереження спортивної історії саме по собі не є підставою/]) assert.match(body, pattern);
});

test('13B2 shared footer link is rendered outside responsive-hidden navigation', () => {
  const footer = load('components/public/SiteFooter.tsx', {...common, 'next/image': 'Image'}).default();
  const all = nodes(footer), links = all.filter(n => n.props.href === '/privacy');
  assert.equal(links.length, 1);
  const terms = all.filter(n => n.props.href === '/terms');
  assert.equal(terms.length, 1);
  assert.equal(text(terms[0]), 'Умови користування');
  assert.doesNotMatch(terms[0].props.className, /\bhidden\b/);
  assert.ok(!nodes(all.find(n => n.type === 'nav')).includes(terms[0]));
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
    const termsIndex = all.findIndex(n => n.props.href === '/terms');
    assert.ok(termsIndex >= 0 && termsIndex < all.findIndex(n => n.type === 'button'));
    if (props.adminReturnTo) {
      assert.match(text(tree), /Для службових акаунтів/);
      assert.doesNotMatch(text(tree), /Авторизація без запиту email/);
    } else {
      assert.match(text(tree), /Авторизація без запиту email/);
      assert.match(text(tree), /система запропонує оновити дозволи Discord/);
    }
    assert.match(text(tree), /до 18 років потрібна згода/);
    assert.equal(all.filter(n => n.type === 'input').length, 0);
    assert.equal(all.find(n => n.type === 'button').props.disabled, false);
  }
  assert.equal(calls, 0);
});

test('13B2 public policy is discoverable in sitemap and outside private proxy matcher', () => {
  assert.match(read('app/sitemap.ts'), /const staticRoutes = \[[\s\S]*?"\/privacy"/);
  assert.match(read('app/sitemap.ts'), /const staticRoutes = \[[\s\S]*?"\/terms"/);
  assert.match(read('proxy.ts'), /matcher: \['\/account', '\/admin\/:path\*'\]/);
});


const termsPage = () => load('app/terms/page.tsx', {...common,
  '../../components/public/SiteHeader': 'Header', '../../components/public/SiteFooter': 'Footer',
});

test('16B terms are public and self-contained, with canonical metadata and shared layout', () => {
  const mod = termsPage(), all = nodes(mod.default());
  assert.equal(mod.metadata.alternates.canonical, '/terms');
  for (const type of ['main', 'h1', 'Header', 'Footer']) assert.equal(all.filter(n => n.type === type).length, 1);
  assert.doesNotMatch(read('app/terms/page.tsx'), /['"]use client['"]|\bnotFound\(|\bredirect\(|process\.env|\bfetch\(/);
  assert.match(text(mod.default()), /Редакція 1\.1/);
  assert.ok(all.some(n => n.props.href === '/privacy'));
  assert.ok(all.some(n => n.props.href === 'https://t.me/andrew_sm_ef'));
});

test('16B all ten approved terms sections have unique reachable anchors and accessible headings', () => {
  const all = nodes(termsPage().default());
  const sections = all.filter(n => n.type === 'section');
  const ids = sections.map(n => n.props.id);
  assert.deepEqual(ids, ['general', 'use', 'account', 'competitions', 'results', 'materials', 'administration', 'deletion', 'availability', 'final']);
  assert.deepEqual(all.filter(n => n.type === 'a' && n.props.href.startsWith('#')).map(n => n.props.href.slice(1)), ids);
  for (const section of sections) {
    assert.ok(nodes(section).some(n => n.type === 'h2' && n.props.id === section.props['aria-labelledby']));
    assert.match(section.props.className, /scroll-mt-28/);
  }
});

test('16B terms retain agreed sports, minors, integrity, access and erasure rules', () => {
  const body = text(termsPage().default());
  for (const pattern of [/від 13 років/, /до 18 років/, /згодою батьків/, /не є офіційним представником KONAMI/, /регламентом відповідного змагання/, /фальсифікувати результати/, /перегляду відповідного рішення/, /не означає автоматичного припинення участі/, /не призводить до видалення облікового запису Discord/]) assert.match(body, pattern);
});

test('16B privacy no longer claims self-service deletion is unavailable and preserves history and backups', () => {
  const body = text(policy().default());
  assert.doesNotMatch(body, /автоматичного видалення через особистий кабінет наразі немає/);
  for (const pattern of [/після додаткового підтвердження особи через Discord/, /адміністративними повноваженнями/, /зображення ігрового профілю та складу команди/, /Ігровий нікнейм, емблема, спортивна історія/, /приблизно за сім днів/, /Збереження спортивної історії саме по собі не є підставою/]) assert.match(body, pattern);
});

test('18E8 terms describe permission renewal without changing player binding and without email-specific language', () => {
  const body = text(termsPage().default());
  assert.match(body, /Для оновлення дозволів Discord може знадобитися повторний вхід/);
  assert.match(body, /не потребує повторної прив’язки ігрового профілю/);
  assert.doesNotMatch(body, /email|електронн[а-яієї’]+ (?:адрес|пошт)/i);
});

test('18E8 renewal is displayed as status, errors remain alerts, admin route does not show player renewal', () => {
  const originalWindow = globalThis.window;
  try {
    for (const [query, props, expectedRole] of [
      ['?oauth=renew', {}, 'status'],
      ['?oauth=error', {}, 'alert'],
      ['?oauth=renew', {adminReturnTo: '/admin'}, null],
      ['', {}, null],
    ]) {
      globalThis.window = {location: {search: query}};
      let state = '';
      let effects = [];
      let count = 0;
      const render = load('app/auth/discord/PublicDiscordLogin.tsx', {
        ...common, 'react/jsx-runtime': {...common['react/jsx-runtime'], Fragment: 'Fragment'},
        react: {
          useState(initial) {
            const index = count++;
            return index === 0 ? [initial, () => {}] : [state, value => {state=value;}];
          },
          useEffect(effect) {effects.push(effect);},
        },
        '@supabase/ssr': {createBrowserClient: () => {throw Error('unexpected auth');}},
        '../../../lib/player-public-oauth-policy': {},
        '../../../lib/admin-login-return': {},
      }).default;
      render(props);
      effects.forEach(effect => effect());
      count = 0;
      effects = [];
      const tree = render(props);
      const notice = nodes(tree).find(n => n.props.role === 'status' || n.props.role === 'alert');
      assert.equal(notice?.props.role ?? null, expectedRole);
      if (expectedRole === 'status') {
        assert.match(text(notice), /Попередній дозвіл успішно відкликано/);
        assert.match(notice.props.className, /emerald/);
        assert.match(text(notice), /ще раз/);
      } else if (expectedRole === 'alert') {
        assert.match(notice.props.className, /rose/);
        assert.match(text(notice), /Не вдалося завершити Discord-вхід/);
      }
    }
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
