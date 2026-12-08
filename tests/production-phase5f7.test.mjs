import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {interseasonWriteEnabled} from '../lib/interseason-write-gate.mjs';
import {interseasonResultsEnabled} from '../lib/interseason-result-contract.mjs';
import {interseasonRevertEnabled} from '../lib/interseason-revert-plan.mjs';
import {interseasonReplacementEnabled} from '../lib/interseason-replacement-plan.mjs';
import {accountWriteEnabled} from '../lib/player-account-request-policy.ts';
import {adminAccessMode} from '../lib/admin-access-policy.ts';
import {productionSessionConfig} from '../lib/player-session-policy.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const c=JSON.parse(read('docs/PRODUCTION_PHASE5F7_COMPATIBILITY.json'));
const final=read(c.checkpoints[3].checks[0]);
const [f1,f23,f45]=c.forward_order.map(read);
const [r45,r23,r1]=c.reverse_order.map(read);
const hash=(s,a='sha256')=>createHash(a).update(s).digest('hex');
const stripped=s=>s.trim().replace(/;$/,'').split('\n').filter(l=>!l.startsWith('--')).join('\n');
const phase=(n,side)=>read(`sql/READ_ONLY-production-phase5f${n}-${side}flight.sql`);
test('5F7 pinned source SQL, forward/reverse order and checkpoint counts',()=>{
 assert.equal(Object.keys(c.source_hashes).length,17);
 for(const [path,h] of Object.entries(c.source_hashes)) assert.equal(hash(read(path)),h,path);
 assert.deepEqual(c.checkpoints.map(x=>[x.id,x.tables,x.routines]),[['S0',20,21],['S1',20,21],['S2',20,24],['S3',26,29]]);
 assert.equal(c.legacy_table_names.length,20);assert.equal(c.new_table_names.length,6);assert.equal(c.legacy_function_names.length,21);assert.equal(c.new_function_names.length,8);
 assert.equal(new Set([...c.legacy_function_names,...c.new_function_names]).size,29);
 assert.equal(c.actual_runtime_verified,false);assert.equal(c.execution_approved,false);
 for(const f of [f1,f23,f45,r45,r23,r1]){assert.match(f,/^BEGIN;\s*DO \$review_only\$\s*BEGIN\s*RAISE EXCEPTION/m);assert.match(f,/ROLLBACK;\s*$/);assert.doesNotMatch(f,/^\s*COMMIT\s*;/mi);}
 assert.ok(f23.indexOf('DO $phase5f3_preflight$')<f23.indexOf('DO $migration$'));
 assert.ok(f23.indexOf('DO $migration$')<f23.indexOf('CREATE FUNCTION public.il_verified_request_discord_v53'));
 assert.ok(f45.indexOf('DO $postflight$')<f45.indexOf('CREATE FUNCTION public.il_interseason_publish_draw_v1'));
 assert.ok(f45.indexOf('DO $phase5f5_postflight$')>f45.indexOf('CREATE FUNCTION public.il_interseason_replace_player_v1'));
 assert.match(r23,/STOP: later migration exists/);assert.match(r1,/<>21/);
 assert.deepEqual([...f45.matchAll(/^CREATE TABLE public\.(il_interseason_\w+) \(/gm)].map(m=>m[1]).sort(),c.new_table_names);
});
test('5F7 final postflight excludes only the three superseded 5F1 expectations and preserves later checks',()=>{
 const changed=['admin_approve_new_player_profile','admin_decide_player_discord_link','il_guard_pending_player_request_slot'];
 const remaining=stripped(phase(1,'post')).split('\n').filter(l=>!changed.some(n=>l.trim().startsWith(`('public.${n}(`))).join('\n');
 assert.equal((remaining.match(/^\s*\('public\./gm)||[]).length,18);
 assert.ok(final.includes(`WITH security_remaining AS (\n${remaining}\n)`));
 for(const n of [2,3,5]) assert.ok(final.includes(stripped(phase(n,'post'))),`5F${n}`);
 for(const n of changed) assert.ok(final.includes(`('${n}', 'public.${n}(`));
 assert.match(phase(4,'post'),/NOT EXISTS \(SELECT 1 FROM pg_proc/);assert.match(phase(5,'post'),/left\(p\.proname,15\)='il_interseason_'\)=5/);
 assert.match(final,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
 assert.match(final,/ROLLBACK;\s*$/);assert.doesNotMatch(final,/^\s*(DO|CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE|COMMIT|LOCK)\b/mi);
 assert.match(final,/AND account_contracts\.ok AND inventory\.ok AND baseline_status\.ok,false/);
});
test('5F7 all nine modified/new SQL routines have exact source signatures and body hashes',()=>{
 const defs=[...(`${f23}\n${f45}`).matchAll(/^CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\(([\s\S]*?)\)\s+RETURNS (\w+)\s+([\s\S]*?)\bAS (\$\w*\$)([\s\S]*?)\5;/gm)];
 assert.equal(defs.length,9);assert.equal(Object.keys(c.functions).length,9);
 for(const [,name,args,ret,header,,body] of defs){const expected=c.functions[name];assert.ok(expected,name);assert.deepEqual(args.split(',').filter(a=>a.trim()).map(a=>{const [name,type]=a.trim().split(/\s+/);return {name,type};}),expected.args,name);assert.equal(ret,expected.returns);assert.equal(hash(body,'md5'),expected.body_md5);assert.equal(header.includes('SECURITY DEFINER')?'definer':'invoker',expected.security);assert.ok(final.includes(expected.body_md5));}
});
test('5F7 seven API RPC contracts cover ten actual call sites; no fallback to obsolete account RPC',()=>{
 let total=0;for(const [rpc,paths] of Object.entries(c.application_rpc_callers)){
  for(const path of paths){let source=read(path);if(rpc==='admin_approve_new_player_profile_v53'){assert.match(source,/const APPROVAL_RPC = "admin_approve_new_player_profile_v53"/);source=source.replace(/\.rpc\(APPROVAL_RPC,/g,`.rpc("${rpc}",`);}
   const matches=[...source.matchAll(new RegExp(`\\.rpc\\(['"]${rpc}['"],\\s*\\{([\\s\\S]*?)\\}\\)`, 'g'))];assert.equal(matches.length,1,path+rpc);
   const keys=[...matches[0][1].matchAll(/\b(p_\w+)\s*:/g)].map(m=>m[1]).sort();assert.deepEqual(keys,c.functions[rpc].args.map(a=>a.name).sort(),path+rpc);total++;
   assert.doesNotMatch(source,/\.rpc\(['"](?:admin_approve_new_player_profile|admin_decide_player_discord_link)['"]/);
  }
 }assert.equal(Object.keys(c.application_rpc_callers).length,7);assert.equal(total,10);
});
test('5F7 data postflight retains exact projection and all 35 stable audited rows',()=>{
 assert.ok(final.includes(stripped(read('sql/READ_ONLY-production-phase5f6-data-baseline.sql'))));
 assert.equal(c.baseline_stable_rows.length,35);assert.equal(new Set(c.baseline_stable_rows.map(r=>r.section+':'+r.object_key)).size,35);
 for(const r of c.baseline_stable_rows){assert.ok(final.includes(`('${r.section}', '${r.object_key}', '${JSON.stringify(r.evidence)}'::jsonb)`),r.object_key);}
 const digest=c.baseline_stable_rows.filter(r=>r.section==='01_data_digest');assert.equal(digest.length,25);
 const season=c.baseline_stable_rows.filter(r=>r.section==='02_matches_by_season');assert.deepEqual(season.map(r=>r.evidence.row_count),[1220,1618,1463]);assert.equal(season.reduce((a,r)=>a+r.evidence.row_count,0),4301);
 assert.match(final,/FULL JOIN/);assert.match(final,/e\.evidence IS DISTINCT FROM a\.evidence/);assert.match(final,/NOT EXISTS \(SELECT 1 FROM baseline_diff\)/);
 assert.match(final,/has_any_column_privilege/);assert.match(final,/a\.grantee=0 AND a\.privilege_type='EXECUTE'/);
});
test('5F7 interseason gate combinations remain independent and fail closed outside production',()=>{
 const flags=['WRITE_ENABLED','SCHEMA_VERIFIED','RESULTS_ENABLED','REVERT_ENABLED','REPLACEMENT_ENABLED'];
 for(let mask=0;mask<32;mask++){const env={NODE_ENV:'production',VERCEL_ENV:'production'};flags.forEach((k,i)=>env['IRON_LEAGUE_INTERSEASON_'+k]=(mask&(1<<i))?'true':'false');const write=(mask&3)===3,result=write&&(mask&4)!==0;assert.equal(interseasonWriteEnabled(env),write);assert.equal(interseasonResultsEnabled(env),result);assert.equal(interseasonRevertEnabled(env),result&&(mask&8)!==0);assert.equal(interseasonReplacementEnabled(env),result&&(mask&16)!==0);assert.equal(interseasonWriteEnabled({...env,VERCEL_ENV:'preview'}),false);assert.equal(interseasonResultsEnabled({...env,NODE_ENV:'development'}),false);}
});
test('5F7 account and admin boundaries are not schema activation or maintenance gates',()=>{
 const env={NODE_ENV:'production',VERCEL_ENV:'production',PLAYER_ACCOUNTS_ENABLED:'true',IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'https://mrihbcbmpzenhepaglcm.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'offline-test'};
 assert.equal(accountWriteEnabled(env),true);assert.equal(accountWriteEnabled(env,true),false);assert.equal(accountWriteEnabled({...env,IRON_LEAGUE_PLAYER_RESULT_WRITES_ENABLED:'true'},true),true);
 assert.equal(accountWriteEnabled({...env,VERCEL_ENV:'preview'}),false);assert.equal(accountWriteEnabled({...env,IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED:'true'}),false);
 assert.ok(productionSessionConfig(env,'ironleague.com.ua','https'));assert.equal(productionSessionConfig(env,'old-deploy.vercel.app','https'),null);
 assert.equal(adminAccessMode(env),'legacy');assert.equal(adminAccessMode({...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'false'}),'legacy');assert.equal(adminAccessMode({...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true'}),'required');assert.equal(adminAccessMode({...env,IRON_LEAGUE_ADMIN_DISCORD_REQUIRED:'true',PLAYER_ACCOUNTS_ENABLED:'false'}),'blocked');
 const d=read('docs/PRODUCTION_PHASE5F7_COMPATIBILITY_UK.md');assert.match(d,/НЕ maintenance lock/);assert.match(d,/Phase 10/);assert.match(d,/Практичний restore\/reverse не виконано/);assert.match(d,/Старий GET читає/);
});
