import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStageRules,parseGameResult,resultEffects,DEFAULT_STAGE_RULES,DEFAULT_TABLE_RULES,canonicalPlayerReference,canManageOrganization,universalGameKey} from '../lib/universal-tournament-contract.mjs';
import {legacyGameReference,uniqueGameReferences} from '../lib/universal-legacy-provenance.mjs';
import {parseResultTargetKey} from '../lib/player-result-v2-contract.mjs';
const A='10000000-0000-4000-8000-000000000001', B='10000000-0000-4000-8000-000000000002', U='20000000-0000-4000-8000-000000000001';
const D='123456789012345678';
const table={version:1,format:'league',participantCount:16,circles:2,points:{win:3,draw:1,loss:0},tieBreaks:['goal_difference','goals_for']};
for(let n=4;n<=64;n++)test('SE accepts exact participant count '+n,()=>assert.deepEqual(parseStageRules({...DEFAULT_STAGE_RULES,participantCount:n}),{...DEFAULT_STAGE_RULES,participantCount:n}));
test('SE rejects out-of-range, noninteger, arbitrary config and unknown series',()=>{
 for(const n of [0,2,3,65,4.5,'8',null,Infinity])assert.equal(parseStageRules({...DEFAULT_STAGE_RULES,participantCount:n}),null);
 for(const v of [{...DEFAULT_STAGE_RULES,extra:true},{...DEFAULT_STAGE_RULES,version:2},{...DEFAULT_STAGE_RULES,series:'best_of_seven'},{...DEFAULT_STAGE_RULES,thirdPlace:1},{...DEFAULT_STAGE_RULES,format:'double_elimination'}])assert.equal(parseStageRules(v),null);
 for(const series of ['single','aggregate_two','best_of_three','best_of_five'])assert.ok(parseStageRules({...DEFAULT_STAGE_RULES,series,finalSeries:series}));
});
test('league 2..64 and circles 1..4',()=>{for(let n=2;n<=64;n++)for(let circles=1;circles<=4;circles++)assert.ok(parseStageRules({...table,participantCount:n,circles}));});
test('league rejects invalid points, duplicate or unsupported criteria',()=>{
 for(const v of [{...table,circles:0},{...table,circles:5},{...table,points:{win:3,draw:1,loss:-1}},{...table,tieBreaks:['wins','wins']},{...table,tieBreaks:['alphabetical']},{...table,tieBreaks:Array(2)},{...table,points:{win:3,draw:1,loss:0,extra:1}}])assert.equal(parseStageRules(v),null);
 assert.ok(parseStageRules({...table,tieBreaks:['head_to_head','wins']}));
 assert.deepEqual(DEFAULT_TABLE_RULES.points,{win:3,draw:1,loss:0});
});
test('group sizes may differ; total and bounds must match',()=>{
 for(const sizes of [[3,4,5],[2,2],[2,62],Array(32).fill(2)])assert.ok(parseStageRules({...table,format:'groups',participantCount:sizes.reduce((a,b)=>a+b),groupSizes:sizes}));
 for(const sizes of [[1,15],[16],[8,7],[8,8,0],Array(2),[8,8.1]])assert.equal(parseStageRules({...table,format:'groups',groupSizes:sizes}),null);
});
test('parsed snapshot cannot mutate input or defaults',()=>{const raw=structuredClone(table),parsed=parseStageRules(raw);parsed.points.win=7;parsed.tieBreaks.push('wins');assert.deepEqual(raw,table);assert.equal(DEFAULT_TABLE_RULES.points.win,3);});
const empty=status=>({status,goalsA:null,goalsB:null,decider:null,winnerSide:null});
const score=(status,a,b,winnerSide,decider=null)=>({status,goalsA:a,goalsB:b,decider,winnerSide});
test('actual game, official technical score and closed status have distinct effects',()=>{
 assert.deepEqual(resultEffects(score('played',3,1,'A')),{table:true,realGame:true,terminal:true,gameWinner:'A'});
 assert.deepEqual(resultEffects(score('technical_score',3,0,'A')),{table:true,realGame:false,terminal:true,gameWinner:'A'});
 for(const status of ['closed_unplayed','cancelled'])assert.deepEqual(resultEffects(empty(status)),{table:false,realGame:false,terminal:true,gameWinner:null});
 assert.deepEqual(resultEffects(empty('scheduled')),{table:false,realGame:false,terminal:false,gameWinner:null});
 assert.equal(parseGameResult(empty('bye')),null);
});
test('actual tied score remains unchanged when decider identifies winner',()=>{
 for(const decider of ['penalties','golden_goal','organizer_rule'])assert.deepEqual(parseGameResult(score('played',2,2,'B',decider)),score('played',2,2,'B',decider));
 assert.equal(resultEffects(score('played',0,0,null)).gameWinner,null);
});
test('malformed official result fails closed',()=>{
 for(const v of [score('played',3,1,'B'),score('played',3,1,null),score('played',2,2,'A'),score('played',2,2,null,'penalties'),score('played',2,1,'A','penalties'),score('technical_score',2,2,null),score('technical_score',-1,0,'B'),score('played',100,0,'A'),score('played','3',0,'A'),score('closed_unplayed',0,0,null),{...empty('scheduled'),actor:U}]) {
   assert.equal(parseGameResult(v),null);assert.throws(()=>resultEffects(v));
 }
});
test('global card reference uses exact existing ID and no mutable/player private fields',()=>{
 assert.deepEqual(canonicalPlayerReference('andrew-sm',[{id:'andrew-sm',nickname:'Andrew_SM',source:'legacy',account:'ignored'}]),{playerId:'andrew-sm',source:'legacy'});
 assert.deepEqual(canonicalPlayerReference('il-123',[{id:'il-123',source:'dynamic'}]),{playerId:'il-123',source:'dynamic'});
 assert.equal(canonicalPlayerReference('andrew-sm',[{id:'andrew-sm',source:'legacy'},{id:'andrew-sm',source:'dynamic'}]),null);
 assert.equal(canonicalPlayerReference('andrew-sm',[]),null);
 assert.equal(canonicalPlayerReference('andrew-sm\n',[{id:'andrew-sm\n',source:'legacy'}]),null);
});
const scope={actor:{userId:U,discordId:D,verified:true,erasureAllowed:true},organization:{id:A,status:'active'},membership:{organizationId:A,userId:U,discordId:D,role:'admin',revoked:false}};
test('scoped role grants only the matching active org',()=>{
 assert.equal(canManageOrganization(scope),true);
 assert.equal(canManageOrganization({...scope,ownerOnly:true}),false);
 assert.equal(canManageOrganization({...scope,ownerOnly:true,membership:{...scope.membership,role:'owner'}}),true);
 for(const invalid of [null,{}, {...scope,organization:{id:B,status:'active'}},{...scope,organization:{id:A,status:'suspended'}},{...scope,organization:{id:A,status:'archived'}},{...scope,membership:{...scope.membership,userId:B}},{...scope,membership:{...scope.membership,revoked:true}},{...scope,membership:{...scope.membership,role:'platform_owner'}},{...scope,actor:{...scope.actor,discordId:'987654321098765432'}},{...scope,actor:{...scope.actor,verified:false}},{...scope,actor:{...scope.actor,erasureAllowed:false}},{...scope,actor:{...scope.actor,erasureAllowed:undefined}}])assert.equal(canManageOrganization(invalid),false);
});
test('provenance distinguishes all sources and denies universal writes through legacy parser',()=>{
 const season=legacyGameReference('season:fixture-1'), interseason=legacyGameReference('interseason:'+A+':U1-1:2');
 const universal={source:'universal',key:universalGameKey(A,B)};
 assert.equal(season.source,'season');assert.equal(interseason.source,'interseason');
 assert.equal(parseResultTargetKey(universal.key),null);assert.equal(legacyGameReference(universal.key),null);
 assert.deepEqual(uniqueGameReferences([season,interseason,universal]),[season,interseason,universal]);
 assert.throws(()=>uniqueGameReferences([season,season]));
 assert.throws(()=>uniqueGameReferences([{source:'universal',key:'universal:invalid'}]));
 assert.throws(()=>uniqueGameReferences([{source:'season',key:'interseason:'+A+':U1-1:2'}]));
 assert.throws(()=>universalGameKey('wrong',B));
});
