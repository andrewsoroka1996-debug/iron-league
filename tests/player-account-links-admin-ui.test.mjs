import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (relative) => readFileSync(join(root, relative), "utf8");

// These are static guardrails; still run TypeScript, build and end-to-end tests.
test("new admin page stays behind PLAYER_ACCOUNTS_ENABLED", () => {
  const page = read("app/admin/player-accounts/page.tsx");
  assert.match(page, /playerAccountsEnabled\(process\.env\.PLAYER_ACCOUNTS_ENABLED\)/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /PlayerAccountLinksAdminPanel/);
});

test("admin navigation links are opt-in in both responsive menus", async () => {
  const workspace = read("components/admin/AdminWorkspace.tsx");
  assert.match(workspace, /NEXT_PUBLIC_PLAYER_ACCOUNT_LINKS_ADMIN_MENU === 'true' && playerAccountsEnabled/);
  const { adminNavigation } = await import('../components/admin/admin-navigation.ts');
  const flags = { results: false, draw: false, interseason: false, accounts: false };
  assert.equal(adminNavigation(flags).some(item => item.href === '/admin/player-accounts'), false);
  assert.equal(adminNavigation({...flags, accounts:true}).some(item => item.href === '/admin/player-accounts'), true);
});

test("admin UI uses the password checked POST API without browser persistence", () => {
  const panel = read("components/admin/PlayerAccountLinksAdminPanel.tsx");
  assert.match(panel, /"\/api\/admin\/player-account-links"/);
  assert.match(panel, /method: "POST"/);
  assert.match(panel, /body: JSON\.stringify\(\{ password, \.\.\.body \}\)/);
  assert.doesNotMatch(panel, /localStorage|sessionStorage|document\.cookie|SUPABASE_SECRET_KEY/);
  assert.match(panel, /"approve" \| "reject"/);
  assert.match(panel, /window\.confirm\(/);
  assert.match(panel, /\^\\d\{17,20\}\$/);
});

test("existing server API retains admin authentication and atomic RPC", () => {
  const api = read("lib/player-account-link-server.ts");
  assert.match(api, /adminPasswordValid\(input\.password\)/);
  assert.match(api, /admin_decide_player_discord_link/);
  assert.match(api, /if \(!dynamicLinkFeatureEnabled\(\)\) return featureDisabledResponse\(\)/);
});

test("new profile request panel is embedded without automatic account creation", () => {
  const panel = read("components/admin/PlayerAccountLinksAdminPanel.tsx");
  assert.match(panel, /<NewProfileRequestsAdminPanel password=\{password\} allowApprovals=\{allowApprovals\} \/>/);
  const page = read("app/admin/player-accounts/page.tsx");
  assert.match(page, /allowApprovals=\{playerApprovalEnabled\(\)\}/);
  assert.doesNotMatch(panel, /\.from\("players"\)|createPlayer|insertPlayer/);
});


test("interseason links use separate fail-closed server gates after admin authorization", () => {
  const page = read("app/admin/page.tsx");
  assert.ok(page.indexOf("await requireAdminPage()") < page.indexOf("return <AdminWorkspace"));
  const workspace = read("components/admin/AdminWorkspace.tsx");
  assert.match(workspace, /draw: interseasonWriteEnabled\(process\.env\)/);
  assert.match(workspace, /interseason: interseasonResultsEnabled\(process\.env\)/);
  const client = read("components/admin/AdminWorkspaceClient.tsx");
  assert.doesNotMatch(client, /process\.env/);
});

test("both responsive menus include the same gated links and keep existing account opt-in", async () => {
  const { adminNavigation } = await import('../components/admin/admin-navigation.ts');
  const flags = { results:false, draw:false, interseason:false, accounts:false };
  for(const id of ['draw','interseason','accounts','results']) {
    assert.equal(adminNavigation(flags).some(item => item.id === id), false);
    assert.equal(adminNavigation({...flags,[id]:true}).some(item => item.id === id), true);
  }
  const client = read("components/admin/AdminWorkspaceClient.tsx");
  assert.match(client, /navigation\.filter/);
  assert.match(client, /\{links\(false\)\}/);
  assert.match(client, /\{links\(true\)\}/);
});
