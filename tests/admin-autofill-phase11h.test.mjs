import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADMIN_SECTIONS} from '../components/admin/admin-navigation.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('components/admin/admin-workspace.css');
const section=css.split('/* Phase 11H.5:')[1];
test('11H5 password autofill styling stays inside the guarded workspace only',()=>{
  assert.ok(section);
  const selectors=[...section.matchAll(/(?:^|\n)\s*(\.il-admin-shell[^\n{]+)\s*\{/g)].map(x=>x[1].trim());
  assert.deepEqual(selectors,[
    '.il-admin-shell input[type="password"]',
    '.il-admin-shell input[type="password"]:is(:autofill, :-webkit-autofill)',
    '.il-admin-shell input[type="password"]:is(:autofill, :-webkit-autofill):focus-visible',
  ]);
  assert.match(section,/color-scheme:dark/);
  assert.match(section,/@media \(forced-colors:none\)/);
  assert.match(section,/box-shadow:0 0 0 1000px #050b16 inset !important/);
  assert.match(section,/-webkit-text-fill-color:#f8fafc !important/);
  assert.match(section,/outline:2px solid #93c5fd/);
  assert.doesNotMatch(section,/appearance:|display:none|pointer-events|transition:|animation:/);
});
test('11H5 shared stylesheet is reached by all eleven guarded admin pages, not login',()=>{
  assert.equal(ADMIN_SECTIONS.length,11);
  assert.match(read('components/admin/AdminWorkspace.tsx'),/import ['"]\.\/admin-workspace\.css['"]/);
  for(const {href,id} of ADMIN_SECTIONS){
    const s=read('app'+href+'/page.tsx');
    assert.ok(s.indexOf('await requireAdminPage(')>=0,href);
    assert.ok(s.indexOf('await requireAdminPage(')<s.indexOf('<AdminWorkspace'),href);
    assert.ok(s.includes(`current="${id}"`),href);
  }
  assert.doesNotMatch(read('app/admin/login/page.tsx'),/AdminWorkspace/);
});
