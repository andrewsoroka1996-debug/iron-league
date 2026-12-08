import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = n => readFileSync(new URL('../'+n,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const sql=read('sql/REVIEW-ONLY-production-phase5f4-interseason-schema.sql');
const names=['tournaments','participants','ties','games','awards','audit_events'].map(n=>'il_interseason_'+n);
test('5F4 review guard precedes all DDL; no commit or data writes',()=>{
  assert.match(sql,/BEGIN;\s*DO \$review_only\$ BEGIN\s*RAISE EXCEPTION/);
  assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
  assert.match(sql,/ROLLBACK;\s*$/);
  assert.doesNotMatch(sql,/^\s*(COMMIT;|INSERT INTO|UPDATE public\.|DELETE FROM|DROP |CREATE (?:OR REPLACE )?FUNCTION|CREATE POLICY)/mi);
});
test('5F4 exactly six new tables and only interseason DDL',()=>{
  assert.deepEqual([...sql.matchAll(/^CREATE TABLE public\.(\w+)/gm)].map(m=>m[1]),names);
  for(const m of sql.matchAll(/^ALTER TABLE public\.(\w+)/gm)) assert.ok(names.includes(m[1]));
  for(const n of names){assert.ok(sql.includes(`ALTER TABLE public.${n} ENABLE ROW LEVEL SECURITY;`));assert.ok(sql.includes(`ALTER TABLE public.${n} FORCE ROW LEVEL SECURITY;`));}
});
test('5F4 original schema retained except explicit active state and revision changes',()=>{
  const original=read('sql/REVIEW-ONLY-interseason-phase3a-schema.sql');
  const body=original.slice(original.indexOf('CREATE TABLE public.il_interseason_tournaments'),original.indexOf('-- Supabase roles might not exist')).trimEnd()
    .replace("status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed')),","status text NOT NULL CHECK (status IN ('active', 'completed')),")
    .replace('  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version >= 1),','  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version >= 1),\n  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),')
    .replace("OR (status <> 'completed' AND completed_at IS NULL)","OR (status = 'active' AND completed_at IS NULL AND champion_player_id IS NULL AND finalist_player_id IS NULL)");
  assert.ok(sql.includes(body));
  assert.doesNotMatch(body,/'draft'/);
  assert.match(body,/revision integer NOT NULL DEFAULT 0 CHECK \(revision >= 0\)/);
});
test('5F4 least privileges cover every existing RPC table write',()=>{
  const granted=new Map([...sql.matchAll(/^GRANT ([A-Z, ]+) ON TABLE public\.(\w+) TO service_role;$/gm)].map(m=>[m[2],m[1].split(', ')]));
  assert.equal(granted.size,6);
  for(const n of names){assert.ok(sql.includes(`REVOKE ALL PRIVILEGES ON TABLE public.${n} FROM PUBLIC, anon, authenticated, service_role, supabase_auth_admin;`)); assert.ok(granted.get(n).includes('SELECT'));}
  for(const f of ['phase3b-publish-rpc','phase4b2-results','phase4d1-revert','phase4d2-replace']){
    for(const m of read('sql/REVIEW-ONLY-interseason-'+f+'.sql').matchAll(/\b(INSERT INTO|UPDATE|DELETE FROM) public\.(il_interseason_\w+)/g)) assert.ok(granted.get(m[2]).includes(m[1].split(' ')[0]),`${f}: ${m[0]}`);
  }
  for(const n of ['awards','audit_events']) assert.deepEqual(granted.get('il_interseason_'+n),['SELECT','INSERT']);
  assert.deepEqual([...granted].filter(([,p])=>p.includes('DELETE')).map(([n])=>n),['il_interseason_participants','il_interseason_games']);
});
test('5F4 pre/post read-only checks embedded and verify empty schema and ACL',()=>{
  for(const stage of ['preflight','postflight']){
    const s=read('sql/READ_ONLY-production-phase5f4-'+stage+'.sql').split('\n').slice(2).join('\n').trim().replace(/;$/,'');
    assert.ok(sql.includes(s.split('\n').map(l=>'    '+l).join('\n')));
    assert.doesNotMatch(s,/^\s*(ALTER|CREATE|DROP|UPDATE|DELETE|INSERT|GRANT|REVOKE|DO)\b/mi);
    assert.match(s,/all_ok/);assert.match(s,/1878d40a25fa21a10055cb7fb4ac0aea/);
  }
  assert.match(sql,/aclexplode\(c.relacl\)/);assert.match(sql,/has_any_column_privilege/);
  for(const n of names) assert.ok(sql.includes(`NOT EXISTS (SELECT 1 FROM public.${n})`));
});
