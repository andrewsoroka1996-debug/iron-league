import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(resolve(root,p),'utf8');
test('production admin editor only reachable after write gate and verified Discord',()=>{
  const page=src('app/admin/interseason-draw-preview/page.tsx');
  assert.match(page,/interseasonWriteEnabled\(process\.env\)/);
  assert.match(page,/await requireAdminPage\(!isLocal, "\/admin\/interseason-draw-preview"\)/);
  const guard=src("lib/admin-access-page-server.ts");
  assert.match(guard,/adminDiscordIdentityAllowed\(getDiscordProviderId\(identity\), process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS\)/);
  assert.match(guard,/getUser\(\)/);
  assert.match(page,/notFound\(\)/);
});
test('browser publication only on complete draw, requests existing API, never saves passwords',()=>{
  const editor=src('app/admin/interseason-draw-preview/InterseasonDrawEditor.tsx');
  assert.match(editor,/publishingEnabled && summary\.readyForPreview && previewState\.preview/);
  assert.match(editor,/\/api\/admin\/interseason-publish/);
  assert.match(editor,/window\.confirm/);
  assert.match(editor,/import\s*\{[^}]*\btype ChangeEvent\b[^}]*\}\s*from "react";/);
  assert.match(editor,/setAdminPassword\(""\)/);
  assert.doesNotMatch(editor,/localStorage|sessionStorage/);
});
test('public pages use server-only Supabase reads, no write methods or user-provided SQL',()=>{
  const server=src('lib/interseason-public-data.ts');
  assert.match(server,/import 'server-only'/);
  assert.match(server,/\.in\('status', PUBLISHED\)/);
  assert.doesNotMatch(server,/\.insert\(|\.update\(|\.delete\(/);
  assert.equal((server.match(/\.rpc\(/g) || []).length, 1);
  assert.match(server,/\.rpc\('il_interseason_snapshot_v1'/);
  const page=src('app/interseason/[slug]/page.tsx');
  assert.match(page,/preparePublishedInterseasonView/);
  assert.match(page,/tournament\.kind !== 'double_elimination'/);
});

 test('editor has no file or database draft persistence; publication follows preview',()=>{
  const editor=src('app/admin/interseason-draw-preview/InterseasonDrawEditor.tsx');
  assert.doesNotMatch(editor,/exportDraft|importDraft|uploadRef|createObjectURL|localStorage|sessionStorage|indexedDB|interseason-drafts|restoreDrawDraft|type="file"/);
  assert.equal((editor.match(/\bfetch\s*\(/g) || []).length, 1);
  assert.ok(editor.indexOf('Попередній перегляд повної сітки') < editor.indexOf('Публікація турніру'));
  assert.match(editor,/fieldset disabled=\{publishing \|\| Boolean\(publishedSlug\)\}/);
 });
 test('retired draft API and SQL are absent; publish validation remains',()=>{
  for (const path of ['app/api/admin/interseason-drafts/route.ts','lib/interseason-draft-api-contract.mjs','sql/REVIEW-ONLY-interseason-phase3b2a-drafts.sql']) assert.equal(existsSync(resolve(root,path)),false,path);
  const publish=src('lib/interseason-publish-draw.mjs');
  assert.match(publish,/restoreDrawDraft\(input\.draft/);
  assert.match(publish,/prepareBracketPreview\(draft\)/);
 });
