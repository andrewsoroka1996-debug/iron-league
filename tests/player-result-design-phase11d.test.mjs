import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as contract from '../lib/player-result-v2-contract.mjs';
import {prepareResultEvidenceFile,readResultEvidencePaste} from '../lib/result-evidence-browser.ts';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('components/player-account/PlayerResultV2.tsx');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const jsx=(type,props,key)=>({type,props,key});
const nodes=v=>Array.isArray(v)?Array.from(v).flatMap(nodes):v&&typeof v==='object'&&v.props?[v,...nodes(v.props.children)]:[];
const text=v=>Array.isArray(v)?Array.from(v).map(text).join(' '):v&&typeof v==='object'&&v.props?text(v.props.children):typeof v==='string'||typeof v==='number'?String(v):'';
const playerId='p1',nickname='Andrew_SM',opponentName='Opponent_long_nickname_123456789';
const games=[1,2].map(leg=>({source:'season',season:4,status:'scheduled',matchId:`game${leg}`,opponentId:'p2',opponentName,home:leg===1,twoLeg:true,leg}));
const receiptId='12345678-1234-1234-1234-123456789abc';
function harness({pendingOpponent=false,rejected=false,failFirst=false,confirm=()=>true,prepare=async file=>file}={}){
 const states=[],refs=[],calls=[];let si=0,ri=0;
 const hooks={useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v;}];},useRef(v){const i=ri++;return refs[i]??(refs[i]={current:v});},useEffect(){}};
 const modules={'react':hooks,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'../PlayerEmblem':'Emblem','../../lib/player-result-v2-contract.mjs':contract,'../../lib/result-evidence-browser':{prepareResultEvidenceFile:prepare,readResultEvidencePaste}};
 const fakeFetch=async(url,opts)=>{assert.match(url,/playerId=p1$/);const body=opts.body instanceof FormData?JSON.parse(opts.body.get('draft')):JSON.parse(opts.body);calls.push({body,file:opts.body instanceof FormData?opts.body.get('file'):null});let result;
  if(body.mode==='snapshot'){const g=games.find(g=>contract.resultCardKey(g)===body.key);result={status:'ready',target:{key:body.key,generation:'0',playerA:g.home?'p1':'p2',playerB:g.home?'p2':'p1',pending:pendingOpponent&&g.leg===1,busy:false,previousId:rejected&&g.leg===1?receiptId:null,ownReservedId:null}};}
  else if(body.mode==='inspect')result={status:'ready',receipt:{id:receiptId,key:'season:game1',generation:'0',state:'rejected',goalsA:2,goalsB:1,comment:'Попередній коментар'}};
  else result=failFirst?{status:'unavailable'}:{status:'pending',receiptId};
  return {ok:true,json:async()=>result};};
 const cjs={exports:{}};runInNewContext(output.outputText,{module:cjs,exports:cjs.exports,require:n=>{assert.ok(Object.hasOwn(modules,n),n);return modules[n];},fetch:fakeFetch,FormData,Error,window:{confirm}});
 const render=()=>{si=ri=0;return cjs.exports.default({games,playerId,nickname,emblems:{p1:'https://example.invalid/own.webp',p2:'https://example.invalid/other.webp'}});};
 const button=(tree,label)=>nodes(tree).find(n=>n.type==='button'&&text(n).includes(label));
 const cards=()=>nodes(render()).filter(n=>n.type==='article');
 const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));};
 const open=async()=>{button(render(),'Подати результати').props.onClick();await settle();};
 const input=(card,type)=>nodes(card).filter(n=>n.type==='input'&&n.props.type===type);
 const change=(element,value)=>element.props.onChange({target:{value}});
 function fill(index,a,b,comment){let c=cards()[index];const scores=nodes(c).filter(n=>n.type==='input'&&n.props.inputMode==='numeric');change(scores[0],a);change(scores[1],b);input(c,'checkbox')[0].props.onChange({target:{checked:true}});c=cards()[index];const areas=nodes(c).filter(n=>n.type==='textarea');change(areas[0],'Скриншот зберегти не вдалося');change(areas[1],comment);}
 return {render,cards,button,calls,open,settle,fill,input,change};
}
test('11D actual scoreboard keeps A/B orientation and exact emblem identities in both legs',async()=>{
 const h=harness();await h.open();assert.equal(h.calls.length,2);const cards=h.cards();assert.equal(cards.length,2);
 for(let i=0;i<2;i++){const emblems=nodes(cards[i]).filter(n=>n.type==='Emblem');assert.deepEqual(emblems.map(n=>n.props.nickname),i===0?[nickname,opponentName]:[opponentName,nickname]);assert.deepEqual(emblems.map(n=>n.props.src),i===0?['https://example.invalid/own.webp','https://example.invalid/other.webp']:['https://example.invalid/other.webp','https://example.invalid/own.webp']);assert.equal(nodes(cards[i]).find(n=>n.type==='details').props.open,false);assert.equal(h.button(cards[i],'Надіслати на перевірку').props.disabled,true);}
});
test('11D actual independent score, evidence reason and collapsed private comment survive combined submission',async()=>{
 const h=harness();await h.open();h.fill(0,'2','1','Перший матч');h.fill(1,'4','3','Другий матч');const b=h.button(h.render(),'Надіслати обидва результати');assert.equal(b.props.disabled,false);b.props.onClick();await h.settle();const sent=h.calls.filter(c=>!c.body.mode);assert.equal(sent.length,2);assert.deepEqual(sent.map(c=>[c.body.key,c.body.playerA,c.body.playerB,c.body.goalsA,c.body.goalsB,c.body.comment]),[['season:game1','p1','p2',2,1,'Перший матч'],['season:game2','p2','p1',4,3,'Другий матч']]);assert.ok(sent.every(c=>c.file===null));assert.ok(h.button(h.render(),'Надіслати обидва результати').props.disabled);
});
test('11D uncertain first submission still stops the second and opponent pending cannot edit',async()=>{
 const h=harness({failFirst:true});await h.open();h.fill(0,'1','0','');h.fill(1,'0','2','');h.button(h.render(),'Надіслати обидва результати').props.onClick();await h.settle();assert.equal(h.calls.filter(c=>!c.body.mode).length,1);
 const other=harness({pendingOpponent:true});await other.open();const first=other.cards()[0];assert.equal(nodes(first).filter(n=>n.type==='input').length,0);assert.match(text(first),/Заявка суперника очікує перевірки/);assert.equal(other.button(other.render(),'Надіслати обидва результати').props.disabled,true);
});
test('11D rejected own comment is restored and visible; choosing a file retains original upload contract',async()=>{
 const h=harness({rejected:true});await h.open();let c=h.cards()[0];assert.equal(nodes(c).find(n=>n.type==='details').props.open,true);assert.equal(nodes(c).find(n=>n.type==='textarea').props.value,'Попередній коментар');const file=new File(['mock'],'match.png',{type:'image/png'});h.input(c,'file')[0].props.onChange({target:{files:[file],value:'fake'}});await h.settle();c=h.cards()[0];assert.equal(h.button(c,'Надіслати на перевірку').props.disabled,false);h.button(c,'Надіслати на перевірку').props.onClick();await h.settle();const sent=h.calls.find(c=>!c.body.mode);assert.equal(sent.file.name,'match.png');assert.equal(sent.body.comment,'Попередній коментар');assert.equal(sent.body.previousId,receiptId);
});
test('11D only presentation files use scoped public emblem reads; local thumbnail never uses remote upload',()=>{
 const page=read('app/account/page.tsx');assert.ok(page.indexOf('state.kind === "linked" && playerCabinetEnabled')<page.indexOf("await import('../../lib/player-emblem-urls')"));assert.match(page,/if \(calendarGames.length\)/);assert.match(page,/const calendarGames = combineCabinetGames\(seasonal,interseason\)/);assert.match(page,/new Set\(\[state.playerId,\.\.\.calendarGames.map\(game => game.opponentId\)\]\)/);assert.match(source,/URL.createObjectURL\(file\)/);assert.match(source,/URL.revokeObjectURL\(next\)/);assert.match(source,/preview\?\.file===file/);assert.doesNotMatch(source,/localStorage|sessionStorage|supabaseAdmin/);
});


test('12B.1 native modal is lazy, only one real leg is visible, and switching retains independent drafts',async()=>{
 const h=harness();assert.equal(nodes(h.render()).some(n=>n.type==='dialog'),false);assert.equal(h.calls.length,0);await h.open();
 const dialog=nodes(h.render()).find(n=>n.type==='dialog');assert.ok(dialog);assert.match(dialog.props.className,/h-dvh/);assert.match(dialog.props.className,/sm:max-w-\[34rem\]/);
 assert.deepEqual(h.cards().map(c=>c.props.hidden),[false,true]);h.fill(0,'2','1','Перший матч');
 const select=leg=>nodes(h.render()).find(n=>n.type==='button'&&n.props['aria-pressed']!==undefined&&n.key===`season:game${leg}`);
 select(2).props.onClick();assert.deepEqual(h.cards().map(c=>c.props.hidden),[true,false]);h.fill(1,'3','4','Другий матч');select(1).props.onClick();
 assert.deepEqual(nodes(h.cards()[0]).filter(n=>n.type==='input'&&n.props.inputMode==='numeric').map(n=>n.props.value),['2','1']);assert.equal(h.calls.length,2);assert.equal(h.button(h.render(),'Надіслати обидва результати').props.disabled,false);
});
test('12B.1 close and Escape respect busy lock and warn before discarding edits; reopening checks live state',async()=>{
 let allow=false,confirmations=0;const h=harness({confirm:()=>{confirmations++;return allow;}});
 h.button(h.render(),'Подати результати').props.onClick();const busy=h.render();assert.equal(h.button(busy,'Закрити').props.disabled,true);let prevented=false;nodes(busy).find(n=>n.type==='dialog').props.onCancel({preventDefault(){prevented=true;}});assert.ok(prevented);assert.ok(nodes(h.render()).some(n=>n.type==='dialog'));await h.settle();
 h.fill(0,'2','1','Чернетка');h.button(h.render(),'Закрити').props.onClick();assert.equal(confirmations,1);assert.ok(nodes(h.render()).some(n=>n.type==='dialog'));
 allow=true;nodes(h.render()).find(n=>n.type==='dialog').props.onCancel({preventDefault(){}});assert.equal(confirmations,2);assert.equal(nodes(h.render()).some(n=>n.type==='dialog'),false);await h.open();assert.equal(h.calls.length,4);assert.equal(nodes(h.cards()[0]).find(n=>n.props.inputMode==='numeric').props.value,'');
});
test('12B.1 successful combined submission labels both legs; uncertain first stops and selects only first',async()=>{
 const h=harness();await h.open();h.fill(0,'2','1','');h.fill(1,'3','4','');h.button(h.render(),'Надіслати обидва результати').props.onClick();await h.settle();assert.deepEqual(h.cards().map(c=>c.props.hidden),[true,false]);assert.equal(nodes(h.render()).filter(n=>n.type==='button'&&n.props['aria-pressed']!==undefined&&text(n).includes('Подано')).length,2);
 const failure=harness({failFirst:true});await failure.open();failure.fill(0,'2','1','');failure.fill(1,'3','4','');failure.button(failure.render(),'Надіслати обидва результати').props.onClick();await failure.settle();assert.deepEqual(failure.cards().map(c=>c.props.hidden),[false,true]);assert.equal(failure.calls.filter(c=>!c.body.mode).length,1);assert.match(text(failure.cards()[0]),/Результат подання не підтверджено/);
});
test('12B.1 modal uses native top layer, restores body scroll and trigger focus, keeps private owner protocol',()=>{
 assert.match(source,/dialog.showModal\(\)/);assert.match(source,/if\(dialog.open\)dialog.close\(\)/);assert.match(source,/document.body.style.overflow=previousOverflow/);assert.match(source,/trigger.focus\(\{preventScroll:true\}\)/);assert.match(source,/onCancel=\{ev=>\{ev.preventDefault\(\);close\(\);\}\}/);assert.match(source,/aria-haspopup="dialog"/);assert.match(source,/if\(active.current\)return;/);
});

const clipboard=(files=[],items=files.map(file=>({kind:'file',type:file.type,getAsFile:()=>file})),types=['Files'])=>({files,items,types});
function paste(tree,data,{editable=false,defaultPrevented=false}={}){
 let prevented=false;
 const dialog=nodes(tree).find(n=>n.type==='dialog');
 assert.ok(dialog);
 dialog.props.onPaste({clipboardData:data,defaultPrevented,target:{closest:()=>editable?{}:null},preventDefault(){prevented=true;}});
 return prevented;
}
const proof=card=>nodes(card).find(n=>typeof n.type==='function'&&n.type.name==='PreparedEvidence')?.props.file;
const selectLeg=(h,leg)=>nodes(h.render()).find(n=>n.type==='button'&&n.props['aria-pressed']!==undefined&&n.key===`season:game${leg}`).props.onClick();
const fillScore=(h,index,a,b)=>{
 const scores=nodes(h.cards()[index]).filter(n=>n.type==='input'&&n.props.inputMode==='numeric');
 h.change(scores[0],a);h.change(scores[1],b);
};
test('19A paste uses existing prepared preview, only visible leg, and sends nothing until explicit submit',async()=>{
 const h=harness();await h.open();
 const first=new File(['first'],'one.png',{type:'image/png'}),second=new File(['second'],'two.webp',{type:'image/webp'});
 assert.match(text(h.cards()[0]),/Ctrl\+V/);
 assert.equal(paste(h.render(),clipboard([first])),true);
 await h.settle();
 assert.equal(proof(h.cards()[0]),first);
 assert.equal(proof(h.cards()[1]),undefined);
 assert.equal(h.calls.length,2);
 selectLeg(h,2);
 assert.equal(paste(h.render(),clipboard([second],[])),true);
 await h.settle();
 assert.equal(proof(h.cards()[1]),second);
 assert.equal(proof(h.cards()[0]),first);
 assert.equal(h.calls.length,2);
 fillScore(h,0,'2','1');fillScore(h,1,'3','4');
 h.button(h.render(),'Надіслати обидва результати').props.onClick();
 await h.settle();
 const sent=h.calls.filter(c=>!c.body.mode);
 assert.deepEqual(sent.map(c=>[c.body.key,c.file.name]),[['season:game1','one.png'],['season:game2','two.webp']]);
});
test('19A text paste, mixed content in text fields, busy, pending opponent and no-proof mode are not intercepted',async()=>{
 const file=new File(['a'],'a.png',{type:'image/png'});
 const h=harness({pendingOpponent:true});
 h.button(h.render(),'Подати результати').props.onClick();
 assert.equal(paste(h.render(),clipboard([file])),false);
 await h.settle();
 assert.equal(paste(h.render(),clipboard([file])),false);
 selectLeg(h,2);
 assert.equal(paste(h.render(),clipboard([],[],['text/plain']),{editable:true}),false);
 assert.equal(paste(h.render(),clipboard([file],undefined,['text/plain','Files']),{editable:true}),false);
 assert.equal(paste(h.render(),clipboard([file]),{defaultPrevented:true}),false);
 assert.equal(proof(h.cards()[1]),undefined);
 h.input(h.cards()[1],'checkbox')[0].props.onChange({target:{checked:true}});
 assert.equal(paste(h.render(),clipboard([file])),false);
 assert.equal(proof(h.cards()[1]),undefined);
 assert.equal(h.calls.length,2);
});
test('19A multiple or unavailable images preserve existing preview; invalid format uses original file validator',async()=>{
 const h=harness({prepare:prepareResultEvidenceFile});await h.open();
 const first=new File(['a'],'one.png',{type:'image/png'}),second=new File(['b'],'two.png',{type:'image/png'});
 assert.equal(paste(h.render(),clipboard([first])),true);await h.settle();
 assert.equal(paste(h.render(),clipboard([first,second])),true);
 assert.equal(proof(h.cards()[0]),first);
 assert.match(text(h.cards()[0]),/один скриншот за раз/);
 assert.equal(paste(h.render(),clipboard([],[{kind:'file',type:'image/png',getAsFile:()=>null}])),true);
 assert.equal(proof(h.cards()[0]),first);
 assert.match(text(h.cards()[0]),/Не вдалося прочитати/);
 const unsupported=new File(['a'],'image.gif',{type:'image/gif'});
 assert.equal(paste(h.render(),clipboard([unsupported])),true);await h.settle();
 assert.equal(proof(h.cards()[0]),undefined);
 assert.match(text(h.cards()[0]),/Оберіть PNG, JPEG або WebP/);
 assert.equal(h.calls.length,2);
});
test('19A second paste while preparing is ignored and cannot replace a different leg',async()=>{
 let finish;
 const h=harness({prepare:file=>new Promise(resolve=>{finish=()=>resolve(file);})});
 await h.open();
 const first=new File(['a'],'one.png',{type:'image/png'}),second=new File(['b'],'two.png',{type:'image/png'});
 assert.equal(paste(h.render(),clipboard([first])),true);
 assert.equal(paste(h.render(),clipboard([second])),false);
 assert.equal(h.button(h.render(),'Закрити').props.disabled,true);
 finish();await h.settle();
 assert.equal(proof(h.cards()[0]),first);
 assert.equal(proof(h.cards()[1]),undefined);
 assert.equal(h.calls.length,2);
});
