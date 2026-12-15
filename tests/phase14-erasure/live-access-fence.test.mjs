import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const rpc='il_account_erasure_self_access_v1';
test('14G hub distinguishes blocked from unlinked, before private or privileged reads',()=>{
 const s=read('app/account/page.tsx');
 assert.ok(s.indexOf('client.auth.getUser()')<s.indexOf(rpc));
 assert.ok(s.indexOf(rpc)<s.indexOf('.from("player_discord_links")'));
 assert.match(s,/access\.data === false\) return \{ kind: "erasure-blocked" \}/);
 assert.match(s,/state\.kind === "erasure-blocked"/);
 assert.ok(s.indexOf('state.kind === "linked" && playerCabinetEnabled')<s.indexOf('await import("../../lib/player-cabinet-interseason-server")'));
});
test('14G owner and both intake paths deny false, malformed and failed access before queries and writes',()=>{
 for(const [path,client] of [['lib/player-account-ownership-server.ts','supabase'],['lib/player-account-link-server.ts','client'],['lib/player-profile-request-server.ts','client']]){
  const s=read(path);assert.ok(s.indexOf('.auth.getUser()')<s.indexOf(`${client}.rpc("${rpc}")`));
  assert.ok(s.indexOf(rpc)<s.indexOf(`${client}.from(`) || s.indexOf(rpc)<s.indexOf(`.from("player_discord_links")`));
  assert.match(s,/access\.error \|\| \(access\.data !== true && access\.data !== false\)/);
  assert.match(s,/if \(access\.data === false\) return/);
 }
});
test('14G public callback returns no exchanged cookies for denied access; live OAuth also requires explicit access',()=>{
 const s=read('app/auth/public-callback/route.ts');assert.ok(s.indexOf('client.auth.getUser()')<s.indexOf(rpc));assert.match(s,/if \(access\.error \|\| access\.data !== true\) return failure/);
 const o=read('lib/account-erasure-oauth-server.ts');assert.match(o,/if\(mode==='live'\)\{const access=await client.rpc\('il_account_erasure_self_access_v1'\);if\(access.error\|\|access.data!==true\)return null;/);
 assert.match(o,/const scope=await client.rpc\('il_account_erasure_pilot_access_v1'\);if\(scope.error\|\|scope.data!==true\)return null;/);
 assert.match(read('lib/account-erasure-deployment.ts'),/IRON_LEAGUE_ACCOUNT_ERASURE_AGASSI_PILOT_ENABLED === 'true'/);
});
