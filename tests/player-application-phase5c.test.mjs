import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseAdminLinkAction } from "../lib/player-account-link-policy.ts";
import { applicationWriteFailure, confirmedApplicationDiscord } from "../lib/player-application-decision-policy.ts";
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const id = "123456789012345678";
const command = {action:"approve", requestId:"b0136af4-f070-4bd5-b015-70d8c30ee4e3", expectedDiscordId:id, expectedPlayerId:"andrew-sm"};
const sql = read("sql/REVIEW-ONLY-iron-league-player-accounts-prepared-v5_3.sql");
const old = read("sql/REVIEW-ONLY-iron-league-player-accounts-prepared-v5_2.sql");
const links = read("lib/player-account-link-server.ts");
const profiles = read("lib/player-profile-request-server.ts");
test("historical approval requires exact Discord and target confirmation; rejection remains possible", () => {
  assert.equal(parseAdminLinkAction(command)?.expectedDiscordId,id);
  for(const invalid of [undefined,null,1234,"1234567890123456","123456789012345678901",`${id} `]) assert.equal(parseAdminLinkAction({...command,expectedDiscordId:invalid}),null);
  for(const invalid of [undefined,null,1,"","x".repeat(129)]) assert.equal(parseAdminLinkAction({...command,expectedPlayerId:invalid}),null);
  assert.equal(parseAdminLinkAction({...command,action:"reject",expectedDiscordId:null,expectedPlayerId:null,reason:"Недостатньо даних"})?.action,"reject");
});
test("submitted, verified current and admin-confirmed Discord IDs must all be identical", () => {
  assert.equal(confirmedApplicationDiscord(id,id,id),true);
  for(const invalid of [null,undefined,"",`${id}0`,1234,"1234567890123456"]) {
    assert.equal(confirmedApplicationDiscord(invalid,id,id),false);
    assert.equal(confirmedApplicationDiscord(id,invalid,id),false);
    assert.equal(confirmedApplicationDiscord(id,id,invalid),false);
  }
});
test("rate errors and conflicts are safe, missing schema fails closed", () => {
  assert.equal(applicationWriteFailure("PIL01").status,429);
  for(const code of ["PIL02","23505"]) assert.equal(applicationWriteFailure(code).status,409);
  for(const code of ["42703","PGRST204",null,undefined,"private DB data"]) {
    const result=applicationWriteFailure(code); assert.equal(result.status,503); assert.doesNotMatch(result.error,/private DB data/);
  }
});
test("both API writes persist only server-verified Discord; approval list suppresses changed identity", () => {
  for(const server of [links,profiles]) {
    assert.match(server,/const verifiedDiscordId = getDiscordProviderId\(discordIdentity\)/);
    assert.match(server,/\.insert\(\{ auth_user_id: auth\.user\.id,[^\n]*discord_user_id: verifiedDiscordId/);
    assert.match(server,/discordId: confirmedApplicationDiscord\(row\.discord_user_id, getDiscordProviderId\(discord\), row\.discord_user_id\)/);
    assert.match(server,/applicationWriteFailure\(error\.code\)/);
  }
  assert.match(links,/action\.expectedPlayerId !== pendingRequest\.player_id/);
  assert.match(links,/confirmedApplicationDiscord\(pendingRequest\.discord_user_id, current, action\.expectedDiscordId\)/);
  assert.match(profiles,/confirmedApplicationDiscord\(pending\.discord_user_id, verifiedDiscordId, expectedDiscordId\)/);
  assert.match(profiles,/legacyNameSet\.has\(nickname\.toLowerCase\(\)\)/);
  assert.match(links,/admin\.rpc\("admin_decide_player_discord_link_v53"/);
  assert.match(profiles,/APPROVAL_RPC = "admin_approve_new_player_profile_v53"/);
});
test("review SQL is blocked before DDL and preserves exact legacy seed, six tables and four RLS policies", () => {
  assert.match(sql,/BEGIN;\s*DO \$\$ BEGIN RAISE EXCEPTION 'STOP: Phase 5C review only/);
  const seed = s=>s.slice(s.indexOf("INSERT INTO public.il_legacy_players"),s.indexOf("CREATE TABLE public.player_profiles"));
  assert.equal(seed(sql).replace(/\r\n/g,"\n"),seed(old).replace(/\r\n/g,"\n"));
  // The review-only seed is historical; panbot is the approved later rename of the same ID.
  const current = read("data/players.ts");
  const renamed = /id: "gv1don-14",\s+nickname: "panbot",/g;
  assert.equal([...current.matchAll(renamed)].length, 1);
  const historical = current.replace(renamed, entry => entry.replace('nickname: "panbot"', 'nickname: "Gv1dOn_14"'));
  const normalized = historical.replace(/\r\n/g,"\n");
  assert.ok([normalized, normalized.replace(/\n/g,"\r\n")].some(source => sql.includes(createHash("sha256").update(source).digest("hex"))));
  assert.equal((sql.match(/CREATE TABLE public\./g)||[]).length,6);
  assert.equal((sql.match(/CREATE POLICY /g)||[]).length,4);
  assert.doesNotMatch(sql,/GRANT (?:INSERT|UPDATE|DELETE|ALL) [^;]* TO (?:anon|authenticated)\b/);
});
test("SQL intake acquires shared slot before link, rolling quota and occupied target checks", () => {
  const start=sql.indexOf("IF TG_OP = 'INSERT'"); const end=sql.indexOf("ELSIF TG_OP = 'UPDATE'",start);
  const insert=sql.slice(start,end);
  const slot=insert.indexOf("INSERT INTO public.il_pending_player_request_slots");
  assert.ok(slot>=0);
  for(const marker of ["PERFORM public.il_verified_request_discord_v53","FROM public.player_discord_links","NEW.created_at := clock_timestamp()","FROM public.player_discord_link_requests","FROM public.player_profile_creation_requests","FROM public.il_legacy_players","FROM public.player_profiles"]) assert.ok(insert.indexOf(marker)>slot,marker);
  assert.match(insert,/interval '24 hours'/); assert.match(insert,/>= 3/); assert.match(insert,/ERRCODE = 'PIL01'/);
  assert.match(insert,/current_setting\('transaction_isolation'\) <> 'read committed'/);
  assert.match(sql,/auth_user_id uuid PRIMARY KEY REFERENCES auth\.users/);
});
test("SQL verifies canonical provider row under lock, freezes request identity and payload, binds both approvals", () => {
  assert.doesNotMatch(sql,/\{15,22\}/);
  assert.match(sql,/INTO STRICT v_id, v_metadata[\s\S]*?FROM auth\.identities[\s\S]*?FOR SHARE/);
  assert.match(sql,/v_metadata->'sub' IS DISTINCT FROM to_jsonb\(v_id\)/);
  for(const field of ["discord_user_id","created_at","player_id","desired_nickname","note"]) assert.ok(sql.includes(`NEW.${field} IS DISTINCT FROM OLD.${field}`));
  const approve=sql.slice(sql.indexOf("CREATE FUNCTION public.admin_approve_new_player_profile_v53"));
  assert.equal((approve.match(/v_request\.discord_user_id IS DISTINCT FROM p_expected_discord_id/g)||[]).length,2);
  assert.equal((approve.match(/v_discord_id := public\.il_verified_request_discord_v53/g)||[]).length,2);
  assert.match(approve,/v_request\.player_id IS DISTINCT FROM p_expected_player_id/);
  assert.match(approve,/INSERT INTO public\.player_discord_links[\s\S]*?UPDATE public\.player_profile_creation_requests/);
  assert.match(approve,/REVOKE ALL ON FUNCTION public\.admin_decide_player_discord_link_v53\(uuid,text,text,text,text\)\s+FROM PUBLIC, anon, authenticated/);
  assert.match(approve,/GRANT EXECUTE ON FUNCTION public\.admin_approve_new_player_profile_v53\(uuid,text,text\[\],text\[\]\)\s+TO service_role/);
});
test("admin submits confirmed historical target and both UI checks require 17–20 digits", () => {
  const ui=read("components/admin/PlayerAccountLinksAdminPanel.tsx");
  assert.match(ui,/expectedDiscordId: action === "approve" \? request\.discordId : null/);
  assert.match(ui,/expectedPlayerId: action === "approve" \? request\.playerId : null/);
  for(const text of [ui,read("components/admin/NewProfileRequestsAdminPanel.tsx")]) { assert.match(text,/\^\\d\{17,20\}\$/); assert.doesNotMatch(text,/\{15,22\}/); }
});
