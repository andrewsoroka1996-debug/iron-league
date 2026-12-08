import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const reverse=n=>read(`sql/REVIEW-ONLY-production-phase5f6-reverse-${n}.sql`);
const a=reverse('5f1'), b=reverse('5f2-f3'), c=reverse('5f4-f5');
const forward=read('sql/REVIEW-ONLY-production-phase5f4-f5-interseason-migration.sql');
const account=read('sql/REVIEW-ONLY-production-phase5f2-f3-account-migration.sql');
const md5=s=>createHash('md5').update(s).digest('hex');
test('5F6 every reverse is blocked, one transaction, no commit or cascade',()=>{
 for(const s of [a,b,c]){
  assert.match(s,/^BEGIN;\nDO \$review_only\$ BEGIN\n  RAISE EXCEPTION/m);
  assert.match(s,/DO \$phase9_external_gate\$ BEGIN\n  RAISE EXCEPTION/);
  assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);
  assert.match(s,/ROLLBACK;\s*$/);
  assert.doesNotMatch(s,/^\s*(COMMIT|TRUNCATE|DROP SCHEMA)\b/mi);
  assert.doesNotMatch(s,/^\s*(DROP|ALTER TABLE).*\bCASCADE\s*;/mi);
 }
});
test('5F6 5F1 restores only audited historical grants behind separate security stop',()=>{
 const f=read('sql/REVIEW-ONLY-production-phase5f1-privileges.sql');
 const rev=[...f.matchAll(/^REVOKE TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE (public\.\w+) FROM anon, authenticated;/gm)].map(m=>m[1]);
 assert.equal(rev.length,6);
 for(const n of rev) assert.ok(a.includes(`GRANT TRUNCATE, TRIGGER, REFERENCES, MAINTAIN ON TABLE ${n} TO anon, authenticated;`));
 assert.equal((a.match(/^GRANT EXECUTE ON FUNCTION .* TO PUBLIC;/gm)||[]).length,4);
 assert.match(a,/DO \$security_regression\$ BEGIN\n  RAISE EXCEPTION/);
 assert.equal((a.match(/^ALTER FUNCTION .* SET search_path TO public;/gm)||[]).length,5);
 assert.match(a,/ALTER FUNCTION public\.sync_division_cup_winner\(\) RESET search_path;/);
 assert.match(a,/DO \$acl_after\$/);assert.match(a,/DO \$acl_before\$/);
});
test('5F6 account preserves audited guard, exact old CHECKs and restricts removal',()=>{
 const old=b.match(/^CREATE OR REPLACE FUNCTION public\.il_guard_pending_player_request_slot\(\)[\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/m);
 assert.ok(old);assert.equal(md5(old[1]),'b3d70c83434b5e477fb93d2e8e9d1db5');
 const pre=read('sql/READ_ONLY-production-phase5f2-preflight.sql');
 for(const n of ['link_decision_consistency','profile_request_decision_consistency','player_discord_links_discord_user_id_check']){
  const line=pre.split('\n').find(l=>l.includes(`'${n}', 'CHECK `));assert.ok(line,n);
  const def=line.slice(line.indexOf("'CHECK ")+1,line.lastIndexOf("')")).replace(/''/g,"'");
  assert.ok(b.includes(`ADD CONSTRAINT ${n} ${def};`),n);
 }
 assert.equal((b.match(/^DROP FUNCTION .* RESTRICT;/gm)||[]).length,3);
 assert.equal((b.match(/^ALTER TABLE .* DROP COLUMN discord_user_id RESTRICT;/gm)||[]).length,2);
 assert.equal((b.match(/^DROP INDEX .* RESTRICT;/gm)||[]).length,2);
 assert.ok(b.includes(account.slice(account.indexOf('DO $phase5f3_postflight$'),account.indexOf('-- Confirm existing binding'))));
 assert.match(b,/DO \$security_regression\$ BEGIN\n  RAISE EXCEPTION/);
});
test('5F6 account hashes guard both sides and no new account rows are written',()=>{
 const before=b.split('DO $account_hash_before$')[1].split('$account_hash_before$;')[0];
 const after=b.split('DO $account_hash_after$')[1].split('$account_hash_after$;')[0];
 assert.equal(before,after);
 assert.equal((before.match(/account baseline drift:/g)||[]).length,10);
 assert.equal((before.match(/to_jsonb\(t\) - 'discord_user_id'/g)||[]).length,2);
 assert.match(before,/auth\.users/);assert.match(before,/auth\.identities/);
 assert.ok(b.indexOf('DO $account_hash_before$')<b.indexOf('DROP FUNCTION public.'));
 assert.ok(b.indexOf('DO $account_hash_after$')>b.indexOf('DROP COLUMN discord_user_id'));
});
test('5F6 interseason removes exact new objects only when all six locked tables empty',()=>{
 const rpc=[...forward.matchAll(/^REVOKE ALL ON FUNCTION (public\.il_interseason_.*?) FROM PUBLIC,/gm)].map(m=>m[1]);
 assert.equal(rpc.length,5);assert.deepEqual([...c.matchAll(/^DROP FUNCTION (.*?) RESTRICT;/gm)].map(m=>m[1]),rpc);
 const tables=[...forward.matchAll(/^CREATE TABLE (public\.il_interseason_\w+) \(/gm)].map(m=>m[1]);
 assert.equal(tables.length,6);
 const lock=c.match(/^LOCK TABLE (.*?) IN ACCESS EXCLUSIVE MODE;/m)[1];
 const drop=c.match(/^DROP TABLE ([\s\S]*?) RESTRICT;/m)[1].split(',').map(x=>x.trim());
 assert.deepEqual(drop,tables);
 for(const t of tables){assert.ok(lock.includes(t));assert.ok(c.includes(`EXISTS (SELECT 1 FROM ${t})`));}
 assert.ok(c.includes(forward.slice(forward.indexOf('DO $phase5f5_postflight$'),forward.lastIndexOf('ROLLBACK;'))));
 assert.ok(c.indexOf('DO $empty_guard$')<c.indexOf('DROP FUNCTION public.'));
});
test('5F6 baseline is read-only and recovery limitations remain explicit',()=>{
 const s=read('sql/READ_ONLY-production-phase5f6-data-baseline.sql');
 assert.match(s,/WITH targets\(dataset\)/);assert.match(s,/sha256-jsonb-array-c-v1/);
 assert.doesNotMatch(s,/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|COMMIT)\b/mi);
 const d=read('docs/PRODUCTION_PHASE5F6_RECOVERY_UK.md');
 assert.match(d,/62\/62/);assert.match(d,/actual restore tested = NO/);assert.match(d,/6526a09212a96647938bdaaceddaeca64e069b97fc154b40dc037dfb7550f850/);
 assert.match(d,/5F4\+5F5 → 5F2\+5F3 → 5F1/);
});
