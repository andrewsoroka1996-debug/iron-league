import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {buildInterseasonBracket,evaluateInterseasonBracket} from '../lib/interseason-double-elimination.mjs';
import {preparePublishedInterseasonView} from '../lib/interseason-public-bracket.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const jsx=(type,props)=>({type,props});
function expand(n){if(Array.isArray(n))return n.map(expand);if(!n||typeof n!=='object')return n;if(typeof n.type==='function')return expand(n.type(n.props));return {...n,props:{...n.props,children:expand(n.props?.children)}};}
function find(n,p){if(Array.isArray(n))return n.flatMap(x=>find(x,p));if(!n||typeof n!=='object')return [];return [...(p(n)?[n]:[]),...find(n.props?.children,p)];}
const by=(n,t)=>find(n,x=>x.type===t),attr=(n,k,v)=>find(n,x=>Object.hasOwn(x.props??{},k)&&(v===undefined||x.props[k]===v));
function text(n){if(Array.isArray(n))return n.map(text).join('');if(n==null||typeof n==='boolean')return '';if(typeof n==='object')return text(n.props?.children);return String(n);}
function compile(path,stubs){const {outputText,diagnostics}=ts.transpileModule(read(path),{compilerOptions:{target:ts.ScriptTarget.ES2017,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const module={exports:{}};new Function('require','module','exports',outputText)(n=>{assert.ok(Object.hasOwn(stubs,n),n);return stubs[n]},module,module.exports);return module.exports.default;}
function fixture(count,scenario='partial'){
  let i=0;const pairs=Array.from({length:32},(_,index)=>[`p-${++i}`,count===48&&index%2===0?null:`p-${++i}`]);
  const bracket=buildInterseasonBracket({participantCount:count,firstRoundPairs:pairs});
  const participants=bracket.participantIds.map(id=>({player_id:id,display_name_snapshot:`Player ${id}`}));
  const source=(s,side)=>({[`source_${side}_kind`]:s.kind,[`source_${side}_player_id`]:s.playerId??null,[`source_${side}_tie_key`]:s.tieId??null});
  const ties=bracket.nodes.map(n=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,...source(n.sourceA,'a'),...source(n.sourceB,'b')}));
  const games=[],results={};
  if(scenario==='partial'){
    for(const [j,{a,b,index}] of pairs.map(([a,b],index)=>({a,b,index})).filter(p=>p.b).entries()){
      for(const leg of [1,2]){const approved=j<2||j===2&&leg===2;games.push({tie_key:`U1-${index+1}`,leg_number:leg,player_a_id:leg===1?a:b,player_b_id:leg===1?b:a,goals_a:approved?(leg===1?3:2):null,goals_b:approved?(leg===1?1:3):null,status:approved?'approved':'scheduled'});}
    }
  }else{
    for(const n of bracket.nodes){const s=evaluateInterseasonBracket(bracket,results).ties.find(x=>x.id===n.id);if(s.status!=='ready'||n.id==='G2-1'&&scenario==='reset-ready')continue;const a=n.id==='G1-1'&&scenario!=='upper-champion'?1:3,b=a===1?3:1;results[n.id]={playerA:s.playerA,playerB:s.playerB,legs:Array.from({length:n.legs},()=>({goalsA:a,goalsB:b,approved:true}))};for(let l=1;l<=n.legs;l++)games.push({tie_key:n.id,leg_number:l,player_a_id:l===1?s.playerA:s.playerB,player_b_id:l===1?s.playerB:s.playerA,goals_a:l===1?a:b,goals_b:l===1?b:a,status:'approved'});}
  }
  return {...preparePublishedInterseasonView({participant_count:count},participants,ties,games),games};
}
function harness(view,evidenceByTie={},preview=false,canvas=null){
  let i=0;const states=[],refs=[],effects=[];let refIndex=0,opened=0;
  const dialog={open:false,showModal(){this.open=true;opened++},close(){this.open=false}};
  const root={querySelectorAll:()=>[]},button={focused:0,focus(){this.focused++}};
  const react={useState(v){const k=i++;if(!(k in states))states[k]=v;return [states[k],x=>{states[k]=x}]},useRef:v=>refs[refIndex++]??(refs[refIndex-1]={current:refIndex===1?dialog:refIndex===2?root:refIndex===3?button:refIndex===5&&canvas?canvas:v}),useId:()=>':test:',useEffect(f){effects.push(f)}};
  const Component=compile('components/InterseasonDoubleEliminationBracket.tsx',{'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':'Link','./PlayerTableEmblem':'Emblem','./PublicMatchEvidence':'Proof'});
  return {dialog,root,button,effects,opened:()=>opened,render(){i=0;refIndex=0;effects.length=0;return expand(Component({...view,emblems:{'p-1':'emblem'},evidenceByTie,preview}));}};
}
const cards=n=>attr(n,'data-tie');const mobile=n=>attr(n,'data-mobile-bracket')[0];const desktops=n=>attr(n,'data-desktop-bracket');const allDesktop=n=>desktops(n).flatMap(cards);const modal=n=>by(n,'dialog')[0];
function choose(h,tree,b){by(attr(tree,'aria-label','Вигляд сітки на ПК')[0],'button').find(x=>text(x)===({U:'Верхня сітка',L:'Нижня сітка',G:'Гранд-фінал'})[b]).props.onClick();return h.render();}
function open(h,tree,id){if(!allDesktop(tree).some(x=>x.props['data-tie']===id))tree=choose(h,tree,id[0]);allDesktop(tree).find(x=>x.props['data-tie']===id).props.onClick();return h.render();}
test('9D6D both modes render all 127 real engine nodes and every internal connection, preserving BYE and actual crossover sources',()=>{
  for(const count of [48,64]){const v=fixture(count),h=harness(v),initial=h.render();const tree=count===48?initial:['U','L','G'].map(b=>choose(h,h.render(),b));assert.equal(allDesktop(tree).length,127);assert.equal(new Set(allDesktop(tree).map(c=>c.props['data-tie'])).size,127);
    const expected=[];for(const n of v.nodes)for(const s of [n.sourceA,n.sourceB])if(s.tieId&&v.nodes.find(x=>x.id===s.tieId).bracket===n.bracket&&!expected.includes(`${s.tieId}>${n.id}`))expected.push(`${s.tieId}>${n.id}`);
    assert.deepEqual(desktops(tree).flatMap(d=>by(d,'path').map(p=>`${p.props['data-from']}>${p.props['data-to']}`)).sort(),expected.sort());
    for(const n of v.nodes){const c=allDesktop(tree).find(x=>x.props['data-tie']===n.id);assert.ok(c);if(n.status==='bye')assert.match(text(c),/Автопрохід/);if(n.id==='L2-1')assert.match(text(c),/Програв U2-2/);if(n.status==='conditional')assert.match(text(c),/За потреби/);}
  }
});
test('9D6D desktop and mobile switches expose exact rounds and final/reset without horizontal mobile bracket',()=>{
  const v=fixture(64),h=harness(v);let tree=h.render();for(const b of ['U','L','G']){attr(tree,'data-mobile-tab',b)[0].props.onClick();tree=h.render();for(let r=1;r<=({U:6,L:10,G:2})[b];r++){by(mobile(tree),'select')[0].props.onChange({target:{value:String(r)}});tree=h.render();assert.deepEqual(cards(mobile(tree)).map(c=>c.props['data-tie']),v.nodes.filter(n=>n.bracket===b&&n.round===r).map(n=>n.id));}}
  tree=choose(h,tree,'L');assert.deepEqual(desktops(tree).map(d=>d.props['data-desktop-bracket']),['L']);assert.equal(allDesktop(tree).length,62);
});
test('9D6D search uses real participant identity, highlights and jumps to exact bracket and round',()=>{
  const h=harness(fixture(64));let t=h.render();by(t,'input')[0].props.onChange({target:{value:'PLAYER P-1'}});t=h.render();const hits=attr(t,'data-search-tie');assert.ok(hits.some(x=>x.props['data-search-tie']==='U1-1'));assert.ok(hits.some(x=>x.props['data-search-tie']==='U2-1'));hits.find(x=>x.props['data-search-tie']==='U2-1').props.onClick();t=h.render();assert.equal(mobile(t).props['data-mobile-bracket'],'U');assert.equal(by(mobile(t),'select')[0].props.value,2);assert.match(cards(mobile(t)).find(x=>x.props['data-tie']==='U2-1').props.className,/ring-amber/);
});
test('9D6D detail dialog independently renders approved and scheduled real legs with reversed orientation and exact optional proof binding',()=>{
  const v=fixture(64);const card={key:'real-key',participantType:'player',a:'p-2',b:'p-1',goalsA:2,goalsB:3};const proof={card,nameA:'Player p-2',nameB:'Player p-1',label:'Матч 2'};
  for(const preview of [false,true]){const h=harness(v,{'U1-1':[proof,{...proof,label:'Матч 1'}]},preview);let t=open(h,h.render(),'U1-1');assert.equal(h.dialog.open,true);const d=modal(t),games=attr(d,'data-game');assert.equal(games.length,2);assert.equal(text(by(games[0],'strong')[0]),'3 : 1');assert.equal(text(by(games[1],'strong')[0]),'2 : 3');assert.match(text(games[1]),/Player p-2.*2 : 3.*Player p-1/);assert.equal(by(games[0],'Proof').length,0);assert.equal(by(games[1],'Proof').length,preview?0:1);assert.equal(by(d,'Link').length,preview?0:2);by(d,'button')[0].props.onClick();d.props.onClose();t=h.render();assert.equal(attr(modal(t),'data-game').length,0);t=open(h,t,'U1-3');assert.match(text(modal(t)),/Проміжний сумарний рахунок/);assert.equal(text(by(attr(modal(t),'data-game')[0],'strong')[0]),'—');assert.equal(attr(modal(t),'data-game').length,2);assert.equal(by(modal(t),'Proof').length,0);}
});
test('9D6D grand final, reset required and not-needed display exact engine state; BYE has no fabricated game',()=>{
  for(const scenario of ['upper-champion','reset-ready','reset-complete']){const v=fixture(64,scenario),h=harness(v);let t=open(h,h.render(),'G2-1');const d=modal(t);assert.equal(v.nodes.find(x=>x.id==='G2-1').status,scenario==='upper-champion'?'not-needed':scenario==='reset-ready'?'ready':'complete');assert.equal(attr(d,'data-game').length,scenario==='reset-complete'?1:0);}
  const h=harness(fixture(48));const t=open(h,h.render(),'U1-1');assert.equal(attr(modal(t),'data-game').length,0);assert.match(text(modal(t)),/Матчі не проводяться/);
});
test('9D6D actual local fixture is closed in production, on Vercel, without opt-in or off localhost; real component receives no proof or DB writes',async()=>{
  const live=read('app/interseason/[slug]/page.tsx');assert.match(live,/names=\{\{\.\.\.view.names\}\}/);assert.match(live,/const games = data.games.map/);assert.match(live,/games=\{games\}/);
  const old={...process.env};let host='127.0.0.1:3000',forward=null;const stop=()=>{throw new Error('not-found')};const Component=compile('app/interseason-preview/page.tsx',{'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/headers':{headers:async()=>({get:k=>k==='host'?host:k==='x-forwarded-host'?forward:null})},'next/navigation':{notFound:stop},'../../components/InterseasonDoubleEliminationBracket':'LiveBracket','../../lib/interseason-double-elimination.mjs':{buildInterseasonBracket},'../../lib/interseason-public-bracket.mjs':{preparePublishedInterseasonView}});
  try{delete process.env.VERCEL;delete process.env.VERCEL_ENV;process.env.NODE_ENV='production';process.env.IRON_LEAGUE_INTERSEASON_UI_PREVIEW='true';const call=format=>Component({searchParams:Promise.resolve({format})});await assert.rejects(call('64'),/not-found/);process.env.NODE_ENV='development';process.env.VERCEL_ENV='preview';await assert.rejects(call('64'),/not-found/);delete process.env.VERCEL_ENV;delete process.env.IRON_LEAGUE_INTERSEASON_UI_PREVIEW;await assert.rejects(call('64'),/not-found/);process.env.IRON_LEAGUE_INTERSEASON_UI_PREVIEW='true';host='ironleague.com.ua';await assert.rejects(call('64'),/not-found/);host='127.0.0.1:3000';forward='ironleague.com.ua';await assert.rejects(call('64'),/not-found/);forward=null;for(const format of ['48','64']){const t=await call(format),p=by(t,'LiveBracket')[0].props;assert.equal(p.nodes.length,127);assert.equal(Object.keys(p.names).length,Number(format));assert.equal(Object.getPrototypeOf(p.names),Object.prototype);assert.deepEqual(p.evidenceByTie,{});assert.equal(p.preview,true);assert.ok(p.nodes.some(n=>n.status==='in-progress'));}}
  finally{for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);}
});

// Native fullscreen is modeled explicitly; the rendered bracket still uses the real tournament data.
async function fullscreenHarness(h,run){
  const oldDocument=globalThis.document,oldWindow=globalThis.window,events=new Map(),restored=[];
  const doc={fullscreenEnabled:true,fullscreenElement:null,addEventListener(k,f){events.set(k,f)},removeEventListener(k,f){if(events.get(k)===f)events.delete(k)},async exitFullscreen(){this.fullscreenElement=null;events.get('fullscreenchange')?.()}};
  globalThis.document=doc;globalThis.window={scrollX:13,scrollY:570,scrollTo(x,y){restored.push([x,y])}};
  h.root.requestFullscreen=async()=>{doc.fullscreenElement=h.root;events.get('fullscreenchange')?.()};
  try{
    const tree=h.render(),cleanup=h.effects[0]();h.effects[1]();
    await run({tree,doc,events,restored});cleanup();assert.equal(events.size,0);
  }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
}
const toggle=tree=>attr(tree,'data-fullscreen-toggle')[0];
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('12D.3 fullscreen uses one real desktop bracket, sticky opaque headings, keeps search and details, restores page and focus on explicit exit',async()=>{
  const h=harness(fixture(64));await fullscreenHarness(h,async({tree,doc,restored})=>{
    assert.equal(allDesktop(tree).length,63);assert.match(toggle(tree).props.className,/hidden lg:inline-flex/);assert.match(text(toggle(tree)),/Розгорнути сітку/);
    toggle(tree).props.onClick();await settle();let t=h.render();h.effects[1]();assert.equal(doc.fullscreenElement,h.root);assert.equal(t.props['data-bracket-fullscreen'],'active');assert.match(t.props.className,/overflow-hidden/);assert.equal(attr(t,'data-bracket-scroll').length,1);assert.equal(allDesktop(t).length,63);assert.equal(attr(t,'data-round-headings').length,1);assert.match(attr(t,'data-round-headings')[0].props.className,/sticky.*bg-\[#07101d\]/);assert.match(attr(t,'data-bracket-scroll')[0].props.className,/min-h-0 flex-1 overscroll-contain/);assert.doesNotMatch(attr(t,'data-bracket-scroll')[0].props.className,/max-h-/);assert.match(text(toggle(t)),/Esc/);assert.equal(mobile(t).props.className,'hidden');
    const group=()=>attr(t,'aria-label','Вигляд сітки на ПК')[0];assert.equal(by(group(),'button').length,3);by(group(),'button')[1].props.onClick();t=h.render();assert.equal(allDesktop(t).length,62);assert.equal(attr(t,'data-bracket-scroll','L').length,1);by(group(),'button')[2].props.onClick();t=h.render();assert.equal(allDesktop(t).length,2);
    by(t,'input')[0].props.onChange({target:{value:'PLAYER P-1'}});t=h.render();attr(t,'data-search-tie','U2-1')[0].props.onClick();t=h.render();assert.equal(attr(t,'data-bracket-scroll','U').length,1);assert.match(allDesktop(t).find(c=>c.props['data-tie']==='U2-1').props.className,/ring-amber/);
    t=open(h,t,'U1-1');assert.equal(h.dialog.open,true);assert.equal(attr(modal(t),'data-game').length,2);by(modal(t),'button')[0].props.onClick();modal(t).props.onClose();t=h.render();
    toggle(t).props.onClick();await settle();t=h.render();h.effects[1]();assert.equal(doc.fullscreenElement,null);assert.equal(t.props['data-bracket-fullscreen'],'inactive');assert.equal(by(t,'input')[0].props.value,'PLAYER P-1');assert.equal(attr(t,'data-bracket-scroll','U').length,1);assert.match(attr(t,'data-bracket-scroll')[0].props.className,/h-\[min/);assert.deepEqual(restored,[[13,570]]);assert.equal(h.button.focused,1);
  });
});
test('12D.3 external fullscreen exit restores all original brackets when no selection changed, for both 48 and 64',async()=>{
  for(const count of [48,64]){const h=harness(fixture(count));await fullscreenHarness(h,async({tree,doc,events,restored})=>{
    toggle(tree).props.onClick();await settle();let t=h.render();h.effects[1]();assert.equal(allDesktop(t).length,63);doc.fullscreenElement=null;events.get('fullscreenchange')();t=h.render();h.effects[1]();assert.equal(allDesktop(t).length,count===48?127:63);assert.equal(t.props['data-bracket-fullscreen'],'inactive');assert.deepEqual(restored,[[13,570]]);assert.equal(h.button.focused,1);
  });}
});
test('12D.3 unavailable or rejected browser fullscreen leaves regular bracket usable, no fake active state',async()=>{
  const h=harness(fixture(64));await fullscreenHarness(h,async({tree,doc,restored})=>{
    doc.fullscreenEnabled=false;toggle(tree).props.onClick();await settle();let t=h.render();assert.equal(t.props['data-bracket-fullscreen'],'inactive');assert.equal(allDesktop(t).length,63);assert.match(text(attr(t,'role','status')[0]),/Не вдалося/);
    doc.fullscreenEnabled=true;h.root.requestFullscreen=async()=>{throw new Error('denied')};toggle(t).props.onClick();await settle();t=h.render();assert.equal(t.props['data-bracket-fullscreen'],'inactive');assert.equal(toggle(t).props.disabled,false);assert.deepEqual(restored,[]);
    const dialogTree=open(h,t,'U1-1');assert.equal(attr(modal(dialogTree),'data-game').length,2);
  });
});

function pickHalf(h,t,side){attr(t,'data-bracket-half',side)[0].props.onClick();return h.render();}
const getPositions=t=>attr(t,'data-panorama-card').map(c=>({id:c.props['data-panorama-card'],...c.props.style}));
test('12D.3 R2 both mirrored halves have exact nodes, real directed links and nonoverlapping cards, central finals shared',()=>{
 const v=fixture(64),h=harness(v);let t=h.render();
 for(const b of ['U','L']){t=choose(h,t,b);const nodes=v.nodes.filter(n=>n.bracket===b),central=b==='U'?6:9;const expectedEdges=nodes.flatMap(n=>[...new Set([n.sourceA.tieId,n.sourceB.tieId])].filter(id=>nodes.some(x=>x.id===id)).map(id=>`${id}>${n.id}`));
 for(const side of ['all','left','right']){t=pickHalf(h,t,side);const visible=nodes.filter(n=>side==='all'||n.round>=central||(n.index<=nodes.filter(x=>x.round===n.round).length/2)===(side==='left'));const ids=new Set(visible.map(n=>n.id));const positions=getPositions(t);assert.deepEqual(positions.map(p=>p.id).sort(),[...ids].sort());assert.equal(positions.length,new Set(positions.map(p=>p.id)).size);assert.deepEqual(by(desktops(t)[0],'path').map(p=>`${p.props['data-from']}>${p.props['data-to']}`).sort(),expectedEdges.filter(e=>e.split('>').every(x=>ids.has(x))).sort());
 for(const a of positions)for(const c of positions)if(a.id!==c.id)assert.ok(a.left+a.width<=c.left||c.left+c.width<=a.left||a.top+a.height<=c.top||c.top+c.height<=a.top,`${a.id} overlaps ${c.id}`);
 const final=positions.find(p=>p.id===`${b}${b==='U'?6:10}-1`);assert.ok(final);if(side==='all'){const left=positions.find(p=>p.id===`${b}1-1`),right=positions.find(p=>p.id===`${b}1-${b==='U'?32:16}`);assert.ok(left.left<final.left&&final.left<right.left);}if(b==='L'&&side==='all')assert.equal(positions.find(p=>p.id==='L9-1').left,final.left);
 }
 }
});
test('12D.3 R2 lower all has 100% and no zoom; halves and normal upper support zoom, ordinary layout and final shortcut',()=>{
 const h=harness(fixture(64));let t=choose(h,h.render(),'L');assert.equal(attr(t,'data-scroll-only')[0].props['data-scroll-only'],'true');assert.equal(attr(t,'data-panorama')[0].props.style.zoom,1);assert.equal(attr(t,'aria-label','Збільшити масштаб').length,0);
 t=pickHalf(h,t,'right');assert.equal(attr(t,'data-scroll-only')[0].props['data-scroll-only'],'false');attr(t,'aria-label','Збільшити масштаб')[0].props.onClick();t=h.render();assert.ok(attr(t,'data-panorama')[0].props.style.zoom>1);t=pickHalf(h,t,'all');assert.equal(attr(t,'data-panorama')[0].props.style.zoom,1);
 attr(t,'data-bracket-layout')[0].props.onClick();t=h.render();assert.equal(attr(t,'data-bracket-half').length,0);assert.equal(getPositions(t).length,62);assert.equal(attr(t,'data-round-headings')[0].props.children.length,10);assert.equal(attr(t,'data-scroll-only')[0].props['data-scroll-only'],'true');
 t=choose(h,t,'U');assert.equal(attr(t,'data-scroll-only')[0].props['data-scroll-only'],'false');by(t,'button').find(b=>text(b)==='До фіналу').props.onClick();t=h.render();assert.ok(allDesktop(t).some(c=>c.props['data-tie']==='U6-1'));
});
test('12D.3 R2 search selects real right half, central search exposes both; 48 keeps previous geometry and mobile round view',()=>{
 const h=harness(fixture(64));let t=h.render();by(t,'input')[0].props.onChange({target:{value:'Player p-64'}});t=h.render();attr(t,'data-search-tie','U1-32')[0].props.onClick();t=h.render();assert.equal(attr(t,'data-bracket-half','right')[0].props['aria-pressed'],true);assert.equal(allDesktop(t).length,32);assert.ok(allDesktop(t).some(x=>x.props['data-tie']==='U1-32'&&x.props.className.includes('ring-amber')));assert.equal(by(mobile(t),'select')[0].props.value,1);
 const old=harness(fixture(48)).render();assert.equal(attr(old,'data-panorama').length,0);assert.equal(attr(old,'data-bracket-half').length,0);assert.equal(allDesktop(old).length,127);
});
test('12D.3 R2 dragging only free mouse background uses pointer capture and stops after release',()=>{
 const h=harness(fixture(64)),t=h.render(),s=attr(t,'data-bracket-scroll','U')[0].props;let captured=0,prevented=0;
 const viewport={clientWidth:600,clientHeight:400,scrollLeft:150,scrollTop:100,getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture:id=>{captured=id},focus(){}};
 const start={button:0,pointerType:'mouse',pointerId:7,clientX:300,clientY:200,currentTarget:viewport,target:{closest:()=>null},preventDefault:()=>prevented++};
 s.onPointerDown({...start,target:{closest:()=>({})}});assert.equal(captured,0);s.onPointerDown({...start,clientX:610});assert.equal(captured,0);s.onPointerDown(start);assert.equal(captured,7);assert.equal(prevented,1);
 s.onPointerMove({pointerId:7,clientX:250,clientY:160,currentTarget:viewport});assert.equal(viewport.scrollLeft,200);assert.equal(viewport.scrollTop,140);s.onPointerUp();s.onPointerMove({pointerId:7,clientX:100,clientY:100,currentTarget:viewport});assert.equal(viewport.scrollLeft,200);assert.equal(viewport.scrollTop,140);
});

test('12D.3 R3 64-player canvases have no native bars in all six views; keyboard pans without stealing card keys',()=>{
 const h=harness(fixture(64));let t=h.render();
 for(const b of ['U','L']){t=choose(h,t,b);for(const side of ['all','left','right']){t=pickHalf(h,t,side);const p=attr(t,'data-panorama-viewport')[0].props;assert.equal(p.style.overflow,'hidden');assert.equal(p.style.scrollbarWidth,'none');assert.doesNotMatch(p.className,/overflow-auto/);assert.equal(p.tabIndex,0);}}
 const p=attr(t,'data-panorama-viewport')[0].props,el={scrollLeft:400,scrollTop:400};let prevented=0;const e={target:el,currentTarget:el,preventDefault:()=>prevented++};p.onKeyDown({...e,key:'ArrowRight'});p.onKeyDown({...e,key:'ArrowDown',shiftKey:true});assert.deepEqual([el.scrollLeft,el.scrollTop],[480,720]);p.onKeyDown({...e,key:'ArrowLeft',target:{}});p.onKeyDown({...e,key:'ArrowUp',ctrlKey:true});p.onKeyDown({...e,key:'Tab'});assert.equal(prevented,2);assert.deepEqual([el.scrollLeft,el.scrollTop],[480,720]);
 const old=harness(fixture(48)).render();assert.equal(attr(old,'data-panorama-viewport').length,0);assert.match(attr(old,'data-bracket-scroll')[0].props.className,/overflow-auto/);
});
test('12D.3 R3 wheel belongs to page normally, canvas in fullscreen; lower full stays 100%',async()=>{
 let wheel,prevented=0;const canvas={clientWidth:600,clientHeight:400,scrollLeft:100,scrollTop:100,addEventListener(k,f,o){assert.equal(k,'wheel');assert.equal(o.passive,false);wheel=f;},removeEventListener(k,f){assert.equal(k,'wheel');assert.equal(f,wheel);}};
 const h=harness(fixture(64),{},false,canvas);await fullscreenHarness(h,async({tree})=>{
  let t=tree;const e={deltaX:0,deltaY:120,deltaMode:0,preventDefault:()=>prevented++};let cleanup=h.effects[4]();wheel(e);assert.deepEqual([canvas.scrollLeft,canvas.scrollTop,prevented],[100,100,0]);wheel({...e,ctrlKey:true,deltaY:-100});assert.equal(prevented,1);cleanup();t=h.render();assert.ok(attr(t,'data-panorama')[0].props.style.zoom>1);
  t=choose(h,t,'L');cleanup=h.effects[4]();wheel({...e,ctrlKey:true});assert.equal(prevented,1);assert.equal(attr(t,'data-panorama')[0].props.style.zoom,1);cleanup();
  toggle(t).props.onClick();await settle();t=h.render();assert.equal(t.props['data-bracket-fullscreen'],'active');cleanup=h.effects[4]();wheel(e);wheel({...e,shiftKey:true,deltaY:50});assert.deepEqual([canvas.scrollLeft,canvas.scrollTop,prevented],[150,220,3]);assert.equal(attr(t,'data-panorama-viewport')[0].props.style.overflow,'hidden');cleanup();
 });
});
test('12D.3 R3 jump centers only the canvas and can be repeated after manual panning',()=>{
 let focused=0,revealed=0;const canvas={clientWidth:600,clientHeight:400,scrollLeft:100,scrollTop:100,getBoundingClientRect:()=>({left:50,top:80}),scrollIntoView(o){assert.equal(o.block,'nearest');revealed++},querySelectorAll:()=>[card]};
 const card={dataset:{tie:'U6-1'},getClientRects:()=>[{}],getBoundingClientRect:()=>({left:750,top:580,width:100,height:100}),focus(o){assert.equal(o.preventScroll,true);focused++}};
 const h=harness(fixture(64),{},false,canvas);let t=h.render();for(let i=0;i<2;i++){by(t,'button').find(b=>text(b)==='До фіналу').props.onClick();t=h.render();h.effects[5]();assert.deepEqual([canvas.scrollLeft,canvas.scrollTop],[550,450]);h.effects[2]();t=h.render();canvas.scrollLeft=100;canvas.scrollTop=100;}assert.equal(focused,2);assert.equal(revealed,2);
});
