import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import test from "node:test";
import ts from "typescript";

const page = readFileSync("app/players/[id]/page.tsx", "utf8");
const panel = readFileSync("components/player-account/PlayerAccountPanel.tsx", "utf8");
const shortcut = readFileSync("components/player-account/PlayerCabinetOwnerLink.tsx", "utf8");
const ownershipApi = readFileSync("app/api/player-account/ownership/route.ts", "utf8");
const api = readFileSync("app/api/player-account/matches/route.ts", "utf8");

test("profile mounts only the owner shortcut behind server feature gate", () => {
  assert.match(page, /playerAccountsEnabled\(process\.env\.PLAYER_ACCOUNTS_ENABLED\)/);
  assert.match(page, /playerAccountsEnabled\(process\.env\.PLAYER_ACCOUNTS_ENABLED\) && \(\s*<PlayerCabinetOwnerLink key=\{playerId\} playerId=\{playerId\}/);
  assert.doesNotMatch(page, /PlayerAccountPanel|player-account\/matches/);
});

test("real panel does not use a locally editable owner flag", () => {
  assert.doesNotMatch(panel, /setIsOwner|useState\(true\)|Гість.*Власник/s);
  assert.match(panel, /if \(state\.kind !== "verified"\) return null/);
  assert.match(panel, /credentials: "same-origin"/);
});

test("server route checks ownership before loading matches", () => {
  const auth = api.indexOf("await checkPlayerOwnershipForRequest");
  const load = api.indexOf("await loadSeason4DirectPlayerMatchGroups");
  assert.ok(auth >= 0 && load > auth);
  assert.match(api, /case "owner":/);
  assert.match(api, /"Cache-Control", "private, no-store"/);
});

test("no result submission or database mutation added", () => {
  assert.doesNotMatch(api, /\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
  assert.doesNotMatch(panel, /method:\s*"POST"/);
});


// Execute the actual component with controlled hooks and network responses.
function mountShortcut(request) {
  let state = null;
  let effect;
  const react = {
    useState: () => [state, value => { state = value; }],
    useEffect: callback => { effect = callback; },
  };
  const jsx = (type, props) => ({ type, props });
  const compiled = ts.transpileModule(shortcut, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    reportDiagnostics: true,
  });
  assert.equal(compiled.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = { exports: {} };
  new Function("require", "module", "exports", "fetch", compiled.outputText)(
    name => {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      throw new Error(`Unexpected import ${name}`);
    }, mod, mod.exports, request,
  );
  const render = playerId => mod.exports.default({ playerId });
  return { render, start: () => effect() };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test("actual shortcut starts hidden and exposes only /account for verified owner", async () => {
  let calls = 0;
  const h = mountShortcut(async (url, opts) => {
    calls++;
    assert.equal(url, "/api/player-account/ownership?playerId=andrew-sm");
    assert.equal(opts.credentials, "same-origin");
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.method, undefined);
    assert.ok(opts.signal instanceof AbortSignal);
    return { ok: true, json: async () => ({ isOwner: true }) };
  });
  assert.equal(h.render("andrew-sm"), null);
  const cleanup = h.start();
  await flush();
  const tree = h.render("andrew-sm");
  assert.equal(tree.type, "section");
  assert.equal(tree.props.children.type, "a");
  assert.equal(tree.props.children.props.href, "/account");
  assert.equal(calls, 1);
  assert.equal(h.render("valdemar"), null);
  cleanup();
});

test("actual shortcut remains hidden on denial, bad JSON, invalid owner value and network errors", async () => {
  for (const response of [
    async () => ({ ok: false, json: async () => ({ isOwner: true }) }),
    async () => ({ ok: true, json: async () => ({ isOwner: false }) }),
    async () => ({ ok: true, json: async () => ({ isOwner: "true" }) }),
    async () => ({ ok: true, json: async () => null }),
    async () => ({ ok: true, json: async () => { throw Error("invalid JSON"); } }),
    async () => { throw Error("network"); },
  ]) {
    const h = mountShortcut(response);
    assert.equal(h.render("valdemar"), null);
    const cleanup = h.start();
    await flush();
    assert.equal(h.render("valdemar"), null);
    cleanup();
  }
});

test("actual shortcut aborts stale verification and cannot transfer ownership between profiles", async () => {
  const pending = [];
  const h = mountShortcut((url, opts) => new Promise(resolve => pending.push({ resolve, signal: opts.signal })));
  assert.equal(h.render("andrew-sm"), null);
  const oldCleanup = h.start();
  oldCleanup();
  assert.equal(pending[0].signal.aborted, true);
  assert.equal(h.render("valdemar"), null);
  const cleanup = h.start();
  pending[0].resolve({ ok: true, json: async () => ({ isOwner: true }) });
  pending[1].resolve({ ok: true, json: async () => ({ isOwner: false }) });
  await flush();
  assert.equal(h.render("valdemar"), null);
  assert.equal(h.render("andrew-sm"), null);
  cleanup();
});

test("shortcut uses existing server authorization and exposes no private match data or writes", () => {
  assert.match(ownershipApi, /await checkPlayerOwnershipForRequest\(request, playerId\)/);
  assert.match(ownershipApi, /isOwner: result\.decision === "owner"/);
  assert.match(ownershipApi, /"Cache-Control", "private, no-store"/);
  assert.doesNotMatch(shortcut, /PlayerAccountMatches|PlayerAccountPanel|player-account\/matches|method:\s*"POST"|localStorage|sessionStorage|supabase/i);
  assert.match(shortcut, /href="\/account"/);
});
