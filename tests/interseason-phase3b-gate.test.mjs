import test from 'node:test';
import assert from 'node:assert/strict';
import { interseasonWriteEnabled } from '../lib/interseason-write-gate.mjs';
const ready={NODE_ENV:'production',VERCEL_ENV:'production',IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'true',IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED:'true'};
test('all four independent flags are required',()=>{
  assert.equal(interseasonWriteEnabled(ready),true);
  for (const key of Object.keys(ready)) {
    const variant={...ready};delete variant[key];
    assert.equal(interseasonWriteEnabled(variant),false,key);
  }
});
test('dev and preview can never write even when manual flags are present',()=>{
  assert.equal(interseasonWriteEnabled({...ready,NODE_ENV:'development'}),false);
  assert.equal(interseasonWriteEnabled({...ready,VERCEL_ENV:'preview'}),false);
  assert.equal(interseasonWriteEnabled({...ready,VERCEL_ENV:undefined}),false);
});
test('strict boolean flags and null are denied',()=>{
  assert.equal(interseasonWriteEnabled({...ready,IRON_LEAGUE_INTERSEASON_WRITE_ENABLED:'1'}),false);
  assert.equal(interseasonWriteEnabled(null),false);
  assert.equal(interseasonWriteEnabled({}),false);
});
