import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/public/HomeCommunityLinks.tsx", import.meta.url), "utf8");

test("homepage community links use the six exact approved destinations", () => {
  assert.deepEqual([...component.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]), [
    "https://discord.gg/XdNgrUhM8Q",
    "https://www.youtube.com/@IRONLEAGUE_26",
    "https://t.me/ironleague",
    "https://t.me/iron_league_chat",
    "https://t.me/andrew_sm_ef",
    "https://t.me/ValdemaR1408",
  ]);
  assert.equal((component.match(/target="_blank" rel="noopener noreferrer"/g) || []).length, 2);
  assert.ok(!component.includes("use client"));
});

test("mobile and desktop placements are mutually exclusive and precede recent results", () => {
  assert.match(page, /<MobileHomeHero[^>]*\/>\s*<div className="min-w-0 lg:hidden">\s*<HomeCommunityLinks \/>/);
  assert.match(page, /<div className="relative mt-4 hidden lg:block">\s*<HomeCommunityLinks \/>/);
  assert.equal((page.match(/<HomeCommunityLinks \/>/g) || []).length, 2);
  assert.ok(page.indexOf("relative mt-4 hidden lg:block") > page.indexOf("5 матчів тижня"));
  assert.ok(page.indexOf("relative mt-4 hidden lg:block") < page.indexOf('id="matches"'));
  assert.match(component, /grid grid-cols-2/);
});
