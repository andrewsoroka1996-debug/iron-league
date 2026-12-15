import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('14H default-off pilot routes return before privileged import',async()=>{
 const load=(source,require)=>{const exports={};const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;vm.runInNewContext(compiled,{exports,require,process:{env:{}}});return exports;};
 const gate=load(read('lib/account-erasure-deployment.ts'),name=>{if(name==='server-only')return {};if(name.endsWith('account-erasure-oauth-review.mjs'))return {erasureOAuthPilotEnabled:()=>false};if(name.endsWith('account-erasure-entry-review.mjs'))return {erasureReviewEnabled:()=>false};throw Error(name);});
 assert.equal(gate.accountErasureDeploymentReady(),false);assert.equal(gate.accountErasureOAuthPilotReady(),false);
 for(const [path,method] of [['start','POST'],['callback','GET'],['confirm','POST']]){
  const route=load(read(`app/api/player-account/erasure/${path}/route.ts`),name=>{if(name==='next/server')return {NextResponse:{json:(body,opts)=>({body,opts})}};if(name.endsWith('/account-erasure-deployment'))return gate;throw Error('Unexpected import: '+name);});
  const r=await route[method](null);assert.equal(r.opts.status,404);assert.equal(r.body.status,'unavailable');assert.equal(r.opts.headers['Cache-Control'],'private, no-store');
 }
});
test('14C only linked workspace can mount UI behind same source fence; preview never mounts it',()=>{
 const p=read('app/account/page.tsx'),h=read('components/player-account/PlayerCabinetHome.tsx'),s=read('lib/account-erasure-oauth-server.ts');
 assert.ok(p.indexOf('state.kind === "linked" && playerCabinetEnabled')<p.indexOf('erasureSettings={accountErasureDeploymentReady()&&state.erasurePilotEligible?'));
 assert.match(h,/!preview&&erasureSettings/);assert.match(s,/=>accountErasureDeploymentReady\(\)&&erasureReviewEnabled/);
});
