import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const expected = new Map([
  ['app/auth/discord/PublicDiscordLogin.tsx', false],
  ['app/auth/discord-pilot/DiscordPilotClient.tsx', false],
  ['app/auth-test/AuthTestClient.tsx', false],
  ['lib/account-erasure-oauth-server.ts', true],
]);
function* walk(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name).replaceAll('\\', '/');
    if (item.isDirectory()) yield* walk(path);
    else if (/\.(?:[cm]?[jt]s|[jt]sx)$/.test(path)) yield path;
  }
}
function properties(node) {
  assert.ok(node && ts.isObjectLiteralExpression(node));
  const map = new Map();
  for (const prop of node.properties) {
    assert.ok(ts.isPropertyAssignment(prop));
    assert.ok(ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name));
    assert.ok(!map.has(prop.name.text));
    map.set(prop.name.text, prop.initializer);
  }
  return map;
}
function stringValue(node) {
  assert.ok(node && ts.isStringLiteral(node));
  return node.text;
}
test('18D.1 all four OAuth initiators use an explicit identify-only scope override', () => {
  const found = new Map();
  for (const dir of ['app', 'components', 'lib']) {
    for (const path of walk(dir)) {
      const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
      function visit(node) {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'signInWithOAuth') {
          assert.ok(expected.has(path), `Unexpected OAuth initiator: ${path}`);
          found.set(path, (found.get(path) ?? 0) + 1);
          const args = properties(node.arguments[0]);
          assert.equal(stringValue(args.get('provider')), 'discord');
          const options = properties(args.get('options'));
          assert.equal(options.has('scopes'), false, path);
          const query = properties(options.get('queryParams'));
          assert.equal(stringValue(query.get('scope')), 'identify', path);
          if (expected.get(path)) {
            assert.deepEqual([...query.keys()].sort(), ['prompt', 'scope']);
            assert.equal(stringValue(query.get('prompt')), 'consent');
            assert.equal(options.get('skipBrowserRedirect').kind, ts.SyntaxKind.TrueKeyword);
          } else {
            assert.deepEqual([...query.keys()], ['scope']);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  assert.deepEqual([...found].sort(), [...expected.keys()].map(path => [path, 1]).sort());
});
