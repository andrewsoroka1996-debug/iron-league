import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {planOfficialInterseasonResult} from '../lib/interseason-result-plan.mjs';
import {prepareInterseasonAdminView} from '../lib/interseason-admin-view.mjs';
import {prepareAdminScores,submitAdminScores} from '../lib/interseason-admin-score-batch.mjs';
function fixture(format) {
  let i = 0;
  const pairs = Array.from({length:32}, (_,index) => [
    `p-${++i}`, format === 48 && index % 2 === 0 ? null : `p-${++i}`,
  ]);
  const bracket = buildInterseasonBracket({ participantCount: format, firstRoundPairs: pairs });
  const participants = bracket.participantIds.map((id) => ({player_id:id,display_name_snapshot:`Player ${id}`}));
  const source=(s,side)=>({[`source_${side}_kind`]:s.kind,
    [`source_${side}_player_id`]:s.playerId||null,[`source_${side}_tie_key`]:s.tieId||null});
  const ties=bracket.nodes.map((n)=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,
    legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,
    ...source(n.sourceA,'a'),...source(n.sourceB,'b')}));
  const games=bracket.nodes.filter(n=>n.round===1 && n.bracket==='U' && n.sourceB.kind==='seed').flatMap(n=>[1,2].map(leg=>({tie_key:n.id,leg_number:leg,player_a_id:leg===1?n.sourceA.playerId:n.sourceB.playerId,player_b_id:leg===1?n.sourceB.playerId:n.sourceA.playerId,goals_a:null,goals_b:null,status:'scheduled'})));
  return {tournament:{slug:'winter-cup',title:'Winter Cup',revision:0,participant_count:format,kind:'double_elimination',status:'active'},participants,ties,games};
}
function command(g,a,b) {return {kind:'approve-game',tieKey:g.tie_key,legNumber:g.leg_number,playerA:g.player_a_id,playerB:g.player_b_id,goalsA:a,goalsB:b};}
function apply(s,p) {
  if(p.gameUpdate) s.games=s.games.map(g=>g.tie_key===p.gameUpdate.tie_key&&g.leg_number===p.gameUpdate.leg_number?{...g,...p.gameUpdate}:g);
  if(p.tieUpdate) s.ties=s.ties.map(t=>t.tie_key===p.tieUpdate.tie_key?{...t,...p.tieUpdate}:t);
  s.games.push(...p.newGames);
}


const scores=[{leg:1,a:'3',b:'1'},{leg:2,a:'2',b:'1'}];
function setup(format){
 const s=fixture(format), view=prepareInterseasonAdminView(s),node=view.nodes.find(n=>n.matches.length),calls=[];
 const write=async body=>{calls.push(['write',body]);assert.equal(body.expectedRevision,s.tournament.revision);apply(s,planOfficialInterseasonResult(s,body.command));return ++s.tournament.revision;};
 const read=async slug=>{calls.push(['read',slug]);return prepareInterseasonAdminView(s);};
 return {s,view,node,calls,write,read};
}
for(const format of [48,64])test(`11H ${format}: two real writes, read in between, reversed orientation and fresh revision`,async()=>{
 const h=setup(format);const result=await submitAdminScores(h.view,h.node,scores,h.write,h.read);
 assert.deepEqual(result,{confirmed:2,error:null});assert.deepEqual(h.calls.map(c=>c[0]),['write','read','write']);
 const [a,b]=h.calls.filter(c=>c[0]==='write').map(c=>c[1]);assert.equal(a.expectedRevision,0);assert.equal(b.expectedRevision,1);assert.equal(a.command.playerA,b.command.playerB);assert.equal(a.command.playerB,b.command.playerA);assert.equal(a.command.legNumber,1);assert.equal(b.command.legNumber,2);
 const n=prepareInterseasonAdminView(h.s).nodes.find(n=>n.id===h.node.id);assert.equal(n.status,'complete');assert.equal(n.aggregateA,4);assert.equal(n.aggregateB,3);
});
test('11H single leg 2 first remains valid and never sends leg 1',async()=>{const h=setup(64);assert.deepEqual(await submitAdminScores(h.view,h.node,[scores[1]],h.write,h.read),{confirmed:1,error:null});assert.equal(h.calls.length,1);assert.equal(h.calls[0][1].command.legNumber,2);});
test('11H reject tied aggregate and malformed/duplicate scores before any write',async()=>{const h=setup(64);for(const ds of [[scores[0],{leg:2,a:'3',b:'1'}],[scores[0],scores[0]],[{leg:1,a:'100',b:'1'}],[]]){await assert.rejects(submitAdminScores(h.view,h.node,ds,h.write,h.read));}assert.equal(h.calls.length,0);});
test('11H wrong password, lost first reply and unexpected revision never send second',async()=>{for(const outcome of ['denied','lost','wrongRevision']){const h=setup(64);let attempts=0;const write=async b=>{attempts++;if(outcome==='denied')throw Error('denied');await h.write(b);if(outcome==='lost')throw Error('lost');return 99;};const r=await submitAdminScores(h.view,h.node,scores,write,h.read);assert.equal(r.confirmed,0);assert.ok(r.error);assert.equal(attempts,1);assert.equal(h.calls.filter(c=>c[0]==='read').length,0);}});
test('11H intervening change, unreadable state, wrong player or already approved second stops batch',async()=>{for(const mode of ['revision','error','null','score','player','approved']){const h=setup(64);const read=async slug=>{if(mode==='error')throw Error('read failed');if(mode==='null')return null;const v=await h.read(slug);const n=v.nodes.find(n=>n.id===h.node.id);if(mode==='revision')v.revision++;if(mode==='score')n.matches[0].goals_a++;if(mode==='player')n.matches[1].player_a_id='wrong';if(mode==='approved')n.matches[1].status='approved';return v;};const r=await submitAdminScores(h.view,h.node,scores,h.write,read);assert.equal(r.confirmed,1);assert.ok(r.error);assert.equal(h.calls.filter(c=>c[0]==='write').length,1);}});
test('11H lost second reply keeps first acknowledged, never retries',async()=>{const h=setup(48);const write=async b=>{const rev=await h.write(b);if(b.command.legNumber===2)throw Error('lost');return rev;};const r=await submitAdminScores(h.view,h.node,scores,write,h.read);assert.equal(r.confirmed,1);assert.ok(r.error);assert.equal(h.calls.filter(c=>c[0]==='write').length,2);});
test('11H existing approved leg and revision limit are enforced',async()=>{const h=setup(64);await h.write(prepareAdminScores(h.view,h.node,[scores[0]])[0]);const v=await h.read('winter-cup'),n=v.nodes.find(n=>n.id===h.node.id);assert.throws(()=>prepareAdminScores(v,n,scores));assert.equal(prepareAdminScores(v,n,[scores[1]]).length,1);assert.throws(()=>prepareAdminScores({...h.view,revision:2147483646},h.node,scores));});
test('11H UI only posts to existing endpoint, keeps card keys and invalidates stale forms; read failure hides data',()=>{const ui=readFileSync(new URL('../app/admin/interseason-results/InterseasonResultsManager.tsx',import.meta.url),'utf8');assert.match(ui,/key=\{view.slug\}/);assert.match(ui,/key=\{node.id\}/);assert.match(ui,/key=\{`\$\{view.revision\}:\$\{editorEpoch\}`\}/);assert.match(ui,/window.scrollBy/);assert.match(ui,/setEditorEpoch\(v=>v\+1\)/);assert.match(ui,/if\(lock.current\|\|!password\|\|data\?\.view!==current\)return/);assert.match(ui,/catch \{setData\(null\)/);assert.match(ui,/setPassword\(''\)/);assert.doesNotMatch(ui,/localStorage|sessionStorage|indexedDB|supabaseAdmin/);});

// Render the actual TSX with isolated React-like hooks and existing contract modules.
import ts from 'typescript';
import {runInNewContext} from 'node:vm';
import * as adminView from '../lib/interseason-admin-view.mjs';
import * as resultPlan from '../lib/interseason-result-plan.mjs';
import * as batch from '../lib/interseason-admin-score-batch.mjs';
function renderHarness(){
 const h=setup(64), source=readFileSync(new URL('../app/admin/interseason-results/InterseasonResultsManager.tsx',import.meta.url),'utf8');
 const output=ts.transpileModule(source+'\nexport {ScoreEditor,TieCard};',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const calls=[],states=[];let si=0;const jsx=(type,props,key)=>({type,props,key});
 const react={useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef:v=>({current:v}),useEffect(){},useLayoutEffect(){}};
 const modules={'./DQControl':'DQ','react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'../../../components/PlayerEmblem':'Emblem','../../../lib/interseason-admin-view.mjs':adminView,'../../../lib/interseason-result-plan.mjs':resultPlan,'../../../lib/interseason-admin-score-batch.mjs':batch,'./InterseasonRevertControl':'Revert','./InterseasonReplacementControl':'Replace'};
 const cjs={exports:{}};runInNewContext(output.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];},window:{confirm:()=>true}});
 const props={view:h.view,node:h.node,busy:false,emblems:{},editorEpoch:0,onSave:async(...args)=>{calls.push(args);},onRevert:async()=>{}};
 const render=(component='ScoreEditor')=>{si=0;return cjs.exports[component](props);};
 const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
 const text=v=>Array.isArray(v)?Array.from(v).map(text).join(' '):v&&typeof v==='object'&&v.props?text(v.props.children):typeof v==='string'||typeof v==='number'?String(v):'';
 const button=(tree,label)=>nodes(tree).find(n=>n.type==='button'&&text(n).includes(label));
 return {h,calls,props,render,nodes,text,button};
}
test('11H actual compact card opens editor only on demand and shows two original scores',()=>{const t=renderHarness();let card=t.render('TieCard');assert.match(t.text(card),/Матч\s+1/);assert.match(t.text(card),/Матч\s+2/);assert.equal(t.nodes(card).filter(n=>typeof n.type==='function'&&n.type.name==='ScoreEditor').length,0);t.button(card,'Внести результат').props.onClick();card=t.render('TieCard');assert.equal(t.nodes(card).filter(n=>typeof n.type==='function'&&n.type.name==='ScoreEditor').length,1);});
test('11H actual editor has one password, reversed leg labels, blocks draw and clears password after confirmation',async()=>{const t=renderHarness();const fields=()=>t.nodes(t.render()).filter(n=>n.type==='input');let f=fields();assert.equal(f.length,5);assert.equal(f.filter(n=>n.props.type==='password').length,1);const names=f.slice(0,4).map(n=>n.props['aria-label']);assert.match(names[0],new RegExp(t.h.node.playerA));assert.match(names[2],new RegExp(t.h.node.playerB));for(const [i,v] of ['3','1','3','1','dummy-test'].entries())fields()[i].props.onChange({target:{value:v}});assert.equal(t.button(t.render(),'Підтвердити обидва').props.disabled,true);fields()[2].props.onChange({target:{value:'2'}});let b=t.button(t.render(),'Підтвердити обидва');assert.equal(b.props.disabled,false);b.props.onClick();await new Promise(r=>setImmediate(r));assert.equal(t.calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(t.calls[0][2])),scores);assert.equal(fields()[4].props.value,'');});
