import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {players} from '../data/players.ts';
import {validateHistoricalArchive,historicalStatsEvents} from '../lib/interseason-history.mjs';
import {summarizeInterseason,loadInterseasonStats,interseasonStatsEnabled} from '../lib/player-interseason-stats.mjs';
import {prepareInterseasonPublication} from '../lib/interseason-publish-draw.mjs';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const raw=src('data/interseason-history.json'),archive=JSON.parse(raw);
const copy=()=>structuredClone(archive);
const hash=s=>createHash('sha256').update(s).digest('hex');
test('8B archive pinned to the audited source and complete group standings',()=>{
  assert.equal(hash(raw),'5cc9b7c237ced1ac6d925c9bfe6bbf946a044866486d64f1f9bcd5c9b5780498');
  assert.equal(validateHistoricalArchive(archive,players),archive);
  assert.equal(archive.events.reduce((n,e)=>n+e.groupGames.length,0),224);
  assert.equal(archive.events.reduce((n,e)=>n+e.totals.matches,0),272);
  assert.equal(archive.events.reduce((n,e)=>n+e.totals.goals,0),1100);
  assert.equal(archive.events.reduce((n,e)=>n+e.totals.draws,0),49);
});
test('8B every one of 45 player projections matches the independently audited totals',()=>{
  const ids=[...new Set(archive.events.flatMap(e=>e.participants.map(p=>p.playerId)))].sort();assert.equal(ids.length,45);
  const rows=ids.map(id=>{const r=summarizeInterseason(historicalStatsEvents(archive,id));return [id,...['matches','wins','draws','losses','goalsFor','goalsAgainst'].map(k=>r.stats[k]),r.tournaments,r.champions,r.finalists]});
  assert.equal(hash(JSON.stringify(rows)),'9ead0a76cf57f05dfcbec06deb6bffe20343b4347892d0e136b8bb26dec450a4');
  assert.equal(rows.reduce((n,r)=>n+r[1],0),544);assert.equal(rows.reduce((n,r)=>n+r[5],0),1100);
});
test('8B original third games remain independent; Trend Cup is one game per pair',()=>{
  const [a,b]=archive.events;assert.equal(a.playoffPairs.filter(p=>p.games.length===3).length,3);assert.equal(a.playoffPairs.flatMap(p=>p.games).length,33);assert.equal(b.playoffPairs.length,15);assert.ok(b.playoffPairs.every(p=>p.games.length===1));
  assert.equal(a.thirdPlace.status,'no-result');assert.equal(b.thirdPlace.status,'no-result');
});
test('8B strict validation rejects duplicate games, wrong scores, rounds, roster and playoff progression',()=>{
  for(const change of [a=>a.events[0].groupGames[1].id=a.events[0].groupGames[0].id,a=>a.events[0].groupGames[0].homeGoals++,a=>a.events[0].groupGames[0].round=2,a=>a.events[0].participants[0].playerId='foreign',a=>a.events[0].playoffPairs[8].position=2,a=>a.events[0].playoffPairs[5].games.pop(),a=>a.events[1].championId='andrew-sm',a=>a.events[1].thirdPlace.status='approved']){const a=copy();change(a);assert.throws(()=>validateHistoricalArchive(a,players));}
});
test('8B champion and finalist awards are distinct, Jackson is archive-only, no seasonal roster mutation',()=>{
  const j=summarizeInterseason(historicalStatsEvents(archive,'jackson-ua89'));assert.deepEqual(j.stats,{matches:7,wins:3,draws:0,losses:4,goalsFor:16,goalsAgainst:17,goalDifference:-1});assert.equal(j.tournaments,1);assert.ok(!players.some(p=>p.id==='jackson-ua89'));assert.equal(players.length,105);
  for(const e of archive.events){const c=summarizeInterseason(historicalStatsEvents(archive,e.championId)),f=summarizeInterseason(historicalStatsEvents(archive,e.finalistId));assert.ok(c.awards.some(a=>a.slug===e.slug&&a.award==='champion'));assert.ok(f.awards.some(a=>a.slug===e.slug&&a.award==='finalist'));}
  assert.equal(historicalStatsEvents(archive,'not-a-player').length,0);
});
test('8B aggregate adds immutable archive to live source, refuses unavailable data and duplicate event slug',async()=>{
  const historical=historicalStatsEvents(archive,'4ydeca'),r={memberships:async()=>[],events:async()=>{throw Error('no events')},snapshot:async()=>null};
  assert.deepEqual(await loadInterseasonStats('4ydeca',true,r,historical),summarizeInterseason(historical));
  assert.deepEqual(await loadInterseasonStats('4ydeca',false,r,historical),{kind:'not-ready'});
  assert.deepEqual(await loadInterseasonStats('4ydeca',true,{...r,memberships:async()=>{throw Error('offline')}},historical),{kind:'unavailable'});
  assert.throws(()=>summarizeInterseason([historical[0],{...historical[0],id:'other',games:[]}]),/Repeated event/);
});
test('8B archived slugs cannot be reused for live publication',()=>{
  for(const slug of archive.events.map(e=>e.slug))assert.throws(()=>prepareInterseasonPublication({schemaVersion:1,slug,title:'Test'},[]),/reserved for historical archive/);
});
test('8B production opt-in remains required, public archive routes isolated, no account or SQL writes',()=>{
  assert.equal(interseasonStatsEnabled({}),false);assert.match(src('lib/player-interseason-stats.mjs'),/INTERSEASON_STATS_IMPLEMENTED = true/);
  const h=src('lib/interseason-history-server.ts');assert.match(h,/import 'server-only'/);assert.doesNotMatch(h,/supabase|\.insert\(|\.update\(|\.delete\(/);assert.match(h,/interseasonStatsEnabled\(process.env\)\?archive\(\)/);
  const event=src('app/interseason/[slug]/page.tsx');assert.ok(event.indexOf('if (historical) return <HistoricalInterseason')<event.lastIndexOf('await getPublishedInterseason(slug)'));
  const profile=src('app/players/[id]/page.tsx');assert.match(profile,/if \(historical && player\) notFound/);assert.match(profile,/getHistoricalProfileStats\(playerId\)/);
  assert.match(src('app/players/page.tsx'),/if \(!seasonMode\) \{\s*for \(const p of listHistoricalProfiles\(\)\)/);
  assert.match(src('lib/player-interseason-stats-server.ts'),/getHistoricalStatsEvents\(player.id\)/);
});
