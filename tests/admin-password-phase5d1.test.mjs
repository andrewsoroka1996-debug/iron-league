import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { compareAdminPassword } from '../lib/admin-password-policy.ts';
const read = path => readFileSync(path, 'utf8');
const routes = [
  [
    "association-advance",
    "POST",
    "password"
  ],
  [
    "association-draw-freeze",
    "POST",
    "password"
  ],
  [
    "association-draw-preview",
    "POST",
    "password"
  ],
  [
    "association-league-finalization",
    "POST",
    "password"
  ],
  [
    "association-playoff",
    "GET",
    "public-read"
  ],
  [
    "association-ranks-freeze",
    "POST",
    "password"
  ],
  [
    "association-ranks-preview",
    "POST",
    "password"
  ],
  [
    "association-series",
    "GET,POST,PUT",
    "password"
  ],
  [
    "association-squads",
    "GET",
    "public-read"
  ],
  [
    "calendar",
    "GET,POST",
    "password"
  ],
  [
    "coefficient-adjustments",
    "POST",
    "password"
  ],
  [
    "coop-playoff",
    "GET",
    "public-read"
  ],
  [
    "coop-series",
    "GET,POST",
    "password"
  ],
  [
    "coop-teams",
    "GET,POST,PATCH,DELETE",
    "password"
  ],
  [
    "european-super-cup",
    "GET",
    "password"
  ],
  [
    "featured-matches",
    "GET,POST,DELETE",
    "password"
  ],
  [
    "group-qualifiers",
    "GET",
    "public-read"
  ],
  ["interseason-dq", "POST", "discord-password"],
  [
    "interseason-publish",
    "POST",
    "discord"
  ],
  [
    "interseason-replace",
    "POST,GET",
    "discord"
  ],
  [
    "interseason-results",
    "POST",
    "discord"
  ],
  [
    "interseason-results-view",
    "GET",
    "discord"
  ],
  [
    "interseason-revert",
    "POST",
    "discord"
  ],
  [
    "manual-result-evidence",
    "POST",
    "discord-password"
  ],
  [
    "match",
    "GET,POST,PUT",
    "password"
  ],
  [
    "match-close-unplayed",
    "POST",
    "password"
  ],
  [
    "match-result-restore",
    "POST",
    "password"
  ],
  [
    "match-result-revert",
    "POST",
    "password"
  ],
  [
    "match-result-revert-preview",
    "POST",
    "password"
  ],
  [
    "news",
    "GET,POST,PUT,DELETE",
    "password"
  ],
  [
    "news-image",
    "POST",
    "password"
  ],
  [
    "player-account-links",
    "POST",
    "discord"
  ],
  [
    "player-emblems",
    "GET,POST,DELETE",
    "password"
  ],
  [
    "player-images",
    "POST",
    "discord"
  ],
  [
    "player-images-read",
    "POST",
    "discord"
  ],
  [
    "player-images-recovery",
    "POST",
    "discord"
  ],
  [
    "player-profile-requests",
    "POST",
    "discord"
  ],
  [
    "player-replacement",
    "GET,POST",
    "password"
  ],
  [
    "player-replacement-preview",
    "POST",
    "password"
  ],
  [
    "player-replacement-revert",
    "POST",
    "password"
  ],
  [
    "player-result-submissions",
    "POST",
    "discord"
  ],
  [
    "playoff-qualifiers",
    "GET",
    "public-read"
  ],
  [
    "result",
    "GET,POST",
    "password"
  ],
  [
    "seed-season3-association-quarterfinals",
    "POST",
    "password"
  ],
  [
    "seed-season3-association-ranks",
    "POST",
    "password"
  ],
  [
    "single-leg-playoff",
    "GET,POST",
    "password"
  ],
  [
    "two-leg-series",
    "GET,POST",
    "password"
  ],
  [
    "universal-constructor",
    "POST",
    "discord-password"
  ],
  [
    "weekly-featured-matches",
    "GET,POST,DELETE",
    "password"
  ]
];
const openReads = ["association-playoff", "association-series", "association-squads", "calendar", "coop-playoff", "coop-series", "coop-teams", "group-qualifiers", "match", "playoff-qualifiers", "result", "single-leg-playoff", "two-leg-series"];

test('password comparison rejects absent, blank, invalid and non-string inputs', () => {
  for (const value of [null, undefined, 1, true, {}, [], '', 'wrong']) assert.equal(compareAdminPassword(value, 'secret'), false);
  for (const expected of [null, undefined, 1, '', {}]) assert.equal(compareAdminPassword('secret', expected), false);
});
test('exact passwords, case, whitespace, Unicode and surrogate code units stay distinct', () => {
  for (const secret of ['secret', 'Пароль🔒', '  secret  ', '\ud800']) assert.equal(compareAdminPassword(secret, secret), true);
  for (const [a,b] of [['Secret','secret'],['secret ','secret'],['é','e\u0301'],['\ud800','\ud801'],['\ud800','\ufffd']]) assert.equal(compareAdminPassword(a,b),false);
});
test('old 512 and 1024 limits remain; legacy limit 4096 fails closed', () => {
  for (const limit of [512,1024,4096]) {
    const accepted='x'.repeat(limit), rejected=accepted+'x';
    assert.equal(compareAdminPassword(accepted,accepted,limit),true);
    assert.equal(compareAdminPassword(rejected,rejected,limit),false);
  }
  for (const bad of [0,-1,NaN,Infinity,1.5]) assert.equal(compareAdminPassword('a','a',bad),false);
});
test('all 49 admin routes retain 72 exported methods and use only the shared password verifier', () => {
  assert.deepEqual(readdirSync('app/api/admin').filter(name=>existsSync(`app/api/admin/${name}/route.ts`)).sort(),routes.map(r=>r[0]));
  let total=0;
  for(const [name,methods,kind] of routes){
    const s=read(`app/api/admin/${name}/route.ts`);
    const actual=[...s.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map(m=>m[1]);
    assert.equal(actual.join(','),methods,name);total+=actual.length;
    assert.doesNotMatch(s,/process\.env\.ADMIN_PASSWORD|timingSafeEqual/,name);
    if(kind==='discord'||kind==='discord-password') assert.match(s,/withPlayerAccountAdminDiscordGuard/,name);
    if(kind==='password'||kind==='discord-password') assert.match(s,/adminPasswordMatches/,name);
    if(kind==='public-read') assert.deepEqual(actual,['GET'],name);
  }
  assert.equal(total,72);
});
test('server-only wrapper owns secret access, account handlers delegate with existing cap', () => {
  const wrapper=read('lib/admin-password-server.ts');assert.match(wrapper,/import "server-only"/);assert.match(wrapper,/compareAdminPassword\(candidate, process\.env\.ADMIN_PASSWORD, maxLength\)/);
  for(const [file,param] of [['player-account-link-server.ts','input'],['player-profile-request-server.ts','value']]) {
    const s=read('lib/'+file);assert.ok(s.includes(`adminPasswordMatches(${param}, 1024)`));assert.doesNotMatch(s,/process\.env\.ADMIN_PASSWORD|timingSafeEqual/);
    assert.match(s,/adminPasswordValid\(input\.password\)/);
  }
});
test('formerly open GETs retain their password-free handler logic; public clients use separate endpoints', () => {
  for(const name of openReads){const s=read(`app/api/admin/${name}/route.ts`);const from=s.indexOf('export async function GET');const part=s.slice(from).split(/export async function (?:POST|PUT|PATCH|DELETE)\b/)[0];assert.doesNotMatch(part,/adminPasswordMatches\(|withPlayerAccountAdminDiscordGuard\(/,name);}
  const proxy=read('proxy.ts');assert.match(proxy,/matcher: \['\/account', '\/admin\/:path\*'\]/);
  for(const file of ['components/AssociationCupCalendar.tsx','components/AssociationCupPlayoffBracket.tsx']) assert.match(read(file),/\/api\/public\/association-playoff/);
});
