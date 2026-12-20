import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as season from '../lib/player-cabinet-season.mjs';
import * as progress from '../lib/player-cabinet-progress.mjs';
import * as events from '../lib/player-cabinet-events.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const path=name=>`components/player-account/${name}.tsx`;
const jsx=(type,props,key)=>({type,props,key});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
function component(name,modules,globals={}){
 const out=ts.transpileModule(read(path(name)),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,name);
 const cjs={exports:{}};
 runInNewContext(out.outputText,{module:cjs,exports:cjs.exports,require:n=>{const key=Object.hasOwn(modules,n)?n:n.split('/').at(-1);if(!Object.hasOwn(modules,key))throw Error('Unexpected import: '+n);return modules[key];},...globals});
 return cjs.exports.default;
}
function nodes(v){if(Array.isArray(v))return Array.from(v).flatMap(nodes);if(!v||typeof v!=='object'||!v.props)return [];return [v,...nodes(v.props.children)];}
function text(v){if(Array.isArray(v))return v.map(text).join(' ');if(v&&typeof v==='object'&&v.props)return text(v.props.children);return ['string','number'].includes(typeof v)?String(v):'';}
const ids=['overview','matches','tournaments','results','profile','settings'];
const hash=id=>`#cabinet-section-${id}`;
function workspace(initialHash='',preview=false){
 const states=[],refs=[],deps=[],cleanups=[],pending=[],listeners=new Map();let si=0,ri=0,ei=0,changed=false;
 const browser={location:{hash:initialHash},addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:(k,v)=>{if(listeners.get(k)===v)listeners.delete(k);}};
 const hooks={createContext:()=>({Provider:'erasure-provider'}),useState(initial){const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>{const next=typeof v==='function'?v(states[i]):v;if(!Object.is(next,states[i])){states[i]=next;changed=true;}}];},useRef(initial){const i=ri++;return refs[i]??(refs[i]={current:initial});},useEffect(fn,d){const i=ei++;if(!deps[i]||d.some((v,j)=>v!==deps[i][j])){deps[i]=d;pending.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const renderComponent=component('PlayerCabinetWorkspace',{'react':hooks,'react/jsx-runtime':runtime,'next/link':'Link','PlayerEmblem':'PlayerEmblem'},{window:browser});
 const panels=Object.fromEntries(ids.map(id=>[id,jsx(`panel-${id}`,{})]));
 const focus=[];
 function render(){let tree;let rounds=0;do{assert.ok(++rounds<8);si=ri=ei=0;changed=false;tree=renderComponent({nickname:'Andrew_SM',profileHref:'/players/andrew-sm',panels,preview});for(const n of nodes(tree)){if(n.props.ref){n.props.ref.current={focus:()=>focus.push(n.type),scrollIntoView:()=>focus.push('scroll'),querySelector:()=>({focus:()=>focus.push('more-link')})};}}while(pending.length)pending.shift()();}while(changed);return tree;}
 function navigate(h){browser.location.hash=h;listeners.get('hashchange')?.();return render();}
 function visible(tree){return nodes(tree).filter(n=>n.props.id?.startsWith('cabinet-section-')&&!n.props.hidden).map(n=>n.props.id);}
 function find(tree,type,pred=()=>true){return nodes(tree).find(n=>n.type===type&&pred(n.props));}
 return {render,navigate,visible,find,panels,focus,dispose(){cleanups.forEach(fn=>fn?.());assert.equal(listeners.size,0);}};
}
test('6G actual workspace starts with overview; all six panels stay mounted and each navigation opens exactly one',()=>{
 const h=workspace();let tree=h.render();assert.deepEqual(h.visible(tree),['cabinet-section-overview']);
 for(const id of ids){tree=h.navigate(hash(id));assert.deepEqual(h.visible(tree),[`cabinet-section-${id}`]);const p=nodes(tree).filter(n=>n.props.id?.startsWith('cabinet-section-'));assert.equal(p.length,6);for(const item of p){assert.equal(item.key,item.props.id.replace('cabinet-section-',''));assert.equal(item.props.children,h.panels[item.key]);}const nav=h.find(tree,'nav',p=>p['aria-label']==='Розділи кабінету');assert.equal(nodes(nav).filter(n=>n.props['aria-current']==='location').length,1);assert.equal(nodes(nav).find(n=>n.props['aria-current']==='location').props.href,hash(id));}
 assert.ok(h.focus.includes('h2'));assert.ok(h.focus.includes('scroll'));h.dispose();
});
test('6G actual workspace supports reload deep links, back/forward hashes, old anchors and safe unknown fallback',()=>{
 const h=workspace(hash('profile'));assert.deepEqual(h.visible(h.render()),['cabinet-section-profile']);
 for(const [link,id] of [[hash('matches'),'matches'],[hash('results'),'results'],['#my-profile','profile'],['#cabinet-matches','matches'],['#arbitrary','overview'],['','overview']])assert.deepEqual(h.visible(h.navigate(link)),[`cabinet-section-${id}`]);h.dispose();
});
test('6G actual mobile disclosure exposes results and settings, selects section, and Escape returns focus',()=>{
 const h=workspace();let tree=h.render();const findMore=t=>h.find(t,'button',p=>p['aria-controls']==='cabinet-more').props;const menu=t=>h.find(t,'div',p=>p.id==='cabinet-more').props;
 assert.equal(findMore(tree)['aria-expanded'],false);assert.equal(menu(tree).hidden,true);
 findMore(tree).onClick();tree=h.render();assert.equal(findMore(tree)['aria-expanded'],true);assert.equal(menu(tree).hidden,false);assert.ok(h.focus.includes('more-link'));assert.deepEqual(nodes(menu(tree).children).filter(n=>n.type==='a').map(n=>n.props.href),[hash('results'),hash('settings')]);
 tree=h.navigate(hash('results'));assert.equal(menu(tree).hidden,true);assert.deepEqual(h.visible(tree),['cabinet-section-results']);findMore(tree).onClick();tree=h.render();h.find(tree,'nav',p=>p['aria-label']==='Мобільні розділи кабінету').props.onKeyDown({key:'Escape'});tree=h.render();assert.equal(menu(tree).hidden,true);assert.equal(h.focus.at(-1),'button');h.dispose();
});
const row=(o={})=>({id:'a',season:4,competition:'division',division:1,stage:null,group_name:null,round:1,leg:null,participant_type:'player',home_id:'p1',away_id:'p2',home_goals:null,away_goals:null,status:'scheduled',series_id:null,series_home_id:null,series_away_id:null,is_tiebreak:false,...o});
const games=season.projectSeasonGames([row({status:'finished',home_goals:3,away_goals:1}),row({id:'b'}),row({id:'c',status:'closed_unplayed'})],'p1',4);
const common={nickname:'Andrew_SM',profileHref:'/players/p1',playerId:'p1',interseason:{kind:'ready',events:[]},seasonal:{kind:'ready',season:4,games},teams:{coop:{kind:'ready',membership:null,games:[]},association:{kind:'ready',membership:null}},images:{kind:'not-ready'}};
const stubs=['PlayerCabinetWorkspace','PlayerCabinetMatches','PlayerCabinetTeams','PlayerCabinetEvents','PlayerCabinetImages','PlayerCabinetProgress','PublicDiscordSignOut','UniversalCabinetRequests'];
const home=component('PlayerCabinetHome',{'react/jsx-runtime':runtime,'next/link':'Link',...Object.fromEntries(stubs.map(n=>[n,n])),'player-cabinet-progress.mjs':progress,'player-cabinet-season.mjs':season,'player-cabinet-events.mjs':events,'PlayerResultV2':{PlayerResultHistoryV2:'PlayerResultHistoryV2'},'PlayerCabinetHistory':{HistoricalOverview:'HistoricalOverview',HistoryTabs:'HistoryTabs',HistoricalTournaments:'HistoricalTournaments'}});
test('10B.7 overview derives real counts and results panel is separate from official games',()=>{
 const t=home(common);assert.equal(t.type,'PlayerCabinetWorkspace');const p=t.props.panels;assert.deepEqual(Object.keys(p),ids);assert.deepEqual(nodes(p.overview).filter(n=>n.type==='article').slice(0,4).map(n=>text(n)),['Заплановано 1','Зіграно 1','Закрито без гри 1','Прогрес 66,7%']);assert.equal(p.matches.props.games.length,3);assert.equal(nodes(p.results).filter(n=>n.type==='PlayerCabinetMatches'||n.type==='HistoryTabs'||n.type==='PlayerResultHistoryV2').length,0);assert.match(text(p.results),/Подання результатів наразі недоступне/);assert.equal(nodes(p.tournaments).filter(n=>n.type==='PlayerCabinetTeams').length,1);assert.equal(nodes(p.settings).filter(n=>n.type==='PublicDiscordSignOut').length,1);assert.equal(nodes(p.profile).filter(n=>n.type==='PlayerCabinetImages').length,0);
});
test('6G unavailable versus empty and partial sources remain distinct; existing image gate retained',()=>{
 const none=home({...common,seasonal:{kind:'unavailable',season:4},interseason:{kind:'not-ready'}}).props.panels;assert.deepEqual(nodes(none.overview).filter(n=>n.type==='article').map(n=>text(n)),['Заплановано —','Зіграно —','Закрито без гри —','Прогрес —']);assert.equal(none.matches.type,'section');assert.match(text(none.results),/Подання результатів наразі недоступне/);
 const empty=home({...common,seasonal:{kind:'ready',season:4,games:[]}}).props.panels;assert.deepEqual(nodes(empty.overview).filter(n=>n.type==='article').map(n=>text(n)),['Заплановано 0','Зіграно 0','Закрито без гри 0','Прогрес —']);
 const partial=home({...common,interseason:{kind:'unavailable'},images:{kind:'ready',canWrite:false,slots:[]}}).props.panels;assert.equal(partial.matches.props.partial,true);assert.equal(nodes(partial.results).filter(n=>n.type==='PlayerCabinetMatches'||n.type==='HistoryTabs').length,0);assert.match(text(partial.overview),/Частина джерел недоступна/);const image=nodes(partial.profile).find(n=>n.type==='PlayerCabinetImages');assert.equal(image.props.playerId,'p1');assert.equal(image.props.images.canWrite,false);
});
test('6G actual results view hides calendar progress and status selector; regular matches preserve them',()=>{
 const hooks={useState:v=>[v,()=>{}]};const matches=component('PlayerCabinetMatches',{'react':hooks,'react/jsx-runtime':runtime,'player-cabinet-progress.mjs':progress,'PlayerCabinetProgress':'PlayerCabinetProgress','PlayerResultV2':'PlayerResultV2','PlayerEmblem':'PlayerEmblem'});
 const result=matches({games:games.filter(g=>g.status==='finished'),partial:false,resultsOnly:true});const normal=matches({games,partial:false});assert.equal(result.props.id,'cabinet-results');assert.equal(normal.props.id,'cabinet-matches');assert.equal(nodes(result).filter(n=>n.type==='select').length,1);assert.equal(nodes(normal).filter(n=>n.type==='select').length,2);assert.equal(nodes(result).filter(n=>n.type==='PlayerCabinetProgress').length,0);assert.ok(nodes(normal).some(n=>n.type==='PlayerCabinetProgress'));assert.match(text(result),/3\s+:\s+1/);assert.doesNotMatch(text(result),/Закрито без гри|Заплановано/);
});
test('6G layout scoped to verified linked branch, no new reads or writes, valid jump targets and responsive navigation',()=>{
 const page=read('app/account/page.tsx'),workspace=read(path('PlayerCabinetWorkspace')),homeSource=read(path('PlayerCabinetHome')),eventsSource=read(path('PlayerCabinetEvents'));
 assert.ok(page.indexOf('state.kind === "linked" && playerCabinetEnabled')<page.indexOf('<PlayerCabinetHome'));assert.equal((page.match(/loadVerifiedCabinet\w+\(state.playerId\)/g)||[]).length,5);
 for(const source of [workspace,homeSource,eventsSource,read(path('PlayerCabinetMatches'))])assert.doesNotMatch(source,/supabase|fetch\(|localStorage|sessionStorage|\.rpc\(|\.insert\(|\.update\(|\.delete\(/);
 assert.match(eventsSource,/href="#cabinet-section-matches"/);assert.match(homeSource,/href="#cabinet-section-tournaments"/);assert.match(workspace,/lg:sticky/);assert.match(workspace,/lg:hidden/);assert.match(workspace,/safe-area-inset-bottom/);assert.match(workspace,/hidden=\{active!==s.id\}/);
});
test('10B historical workspace keeps current match and result controls isolated, displays the owner emblem and disables preview actions',()=>{
 const historic={personal:{kind:'ready',games:[],stats:{}},coop:{kind:'ready',games:[],stats:{}},archive:{kind:'ready',games:[],stats:{},tournaments:[]}};
 const images={kind:'ready',canWrite:true,slots:[{slot:'emblem',url:'https://example.invalid/emblem.webp',pending:false}]};
 const tree=home({...common,history:historic,images,resultsEnabled:true,interseasonSubmissionEnabled:true});const p=tree.props.panels;
 assert.equal(tree.props.emblemUrl,images.slots[0].url);
 assert.equal(p.matches.type,'HistoryTabs');assert.equal(p.matches.props.history,historic);assert.equal(p.matches.props.children.type,'PlayerCabinetMatches');assert.equal(p.matches.props.children.props.games.length,3);assert.equal(p.matches.props.children.props.resultPlayerId,'p1');
 assert.equal(nodes(p.results).filter(n=>n.type==='HistoryTabs'||n.type==='PlayerCabinetMatches').length,0);assert.equal(nodes(p.results).filter(n=>n.type==='PlayerResultHistoryV2').length,1);assert.equal(nodes(p.results).find(n=>n.type==='PlayerResultHistoryV2').props.playerId,'p1');assert.ok(nodes(p.results).some(n=>n.type==='a'&&n.props.href==='#cabinet-section-matches'));
 assert.equal(nodes(p.overview).filter(n=>n.type==='HistoricalOverview').length,1);assert.equal(nodes(p.tournaments).filter(n=>n.type==='HistoricalTournaments').length,1);
 const preview=home({...common,history:historic,images,preview:true,resultsEnabled:true,interseasonSubmissionEnabled:true}).props.panels;assert.equal(nodes(preview.profile).filter(n=>n.type==='PlayerCabinetImages').length,0);assert.equal(nodes(preview.settings).filter(n=>n.type==='PublicDiscordSignOut').length,0);assert.equal(nodes(preview.results).filter(n=>n.type==='PlayerResultHistoryV2').length,0);
});

test('10B.7 active interseason appears before seasonal and completed tournaments, archives last even when no current games',()=>{
 const historic={personal:{kind:'ready',games:[],stats:{}},coop:{kind:'ready',games:[],stats:{}},archive:{kind:'ready',games:[],stats:{},tournaments:[]}};
 const event=(id,eventStatus)=>({id,slug:id,title:id,eventStatus,state:eventStatus==='active'?'playing':'eliminated',scheduled:eventStatus==='active'?2:0,approved:0,games:[],currentTies:[]});
 const p=home({...common,history:historic,interseason:{kind:'ready',events:[event('completed-event','completed'),event('active-event','active')]}}).props.panels;
 const n=nodes(p.tournaments);const iActive=n.findIndex(x=>x.type==='h3'&&text(x)==='active-event'),iSeason=n.findIndex(x=>x.type==='h2'&&text(x).includes('Мої сезонні змагання')),iCompleted=n.findIndex(x=>x.type==='h3'&&text(x)==='completed-event'),iArchive=n.findIndex(x=>x.type==='HistoricalTournaments');assert.ok(iActive>=0&&iActive<iSeason&&iSeason<iCompleted&&iCompleted<iArchive);
 const empty=nodes(home({...common,history:historic,seasonal:{kind:'ready',season:4,games:[]}}).props.panels.tournaments);assert.equal(empty.at(-1).type,'HistoricalTournaments');
});

test('12A.5 compact responsive workspace preserves profile link, desktop sidebar, mobile menu and focus heading',()=>{
 const h=workspace(hash('matches'));const t=h.render();const aside=h.find(t,'aside');const links=nodes(aside).filter(n=>n.type==='Link');assert.equal(links.length,2);assert.ok(links.every(n=>n.props.href==='/players/andrew-sm'));assert.match(links[0].props.className,/lg:hidden/);assert.match(links[1].props.className,/hidden.*lg:inline-flex/);assert.equal(nodes(aside).find(n=>n.type==='PlayerEmblem').props.variant,'workspace');assert.match(h.find(t,'header').props.className,/px-3 py-2 lg:px-5 lg:py-3/);assert.equal(text(h.find(t,'h2')),'Мої матчі');assert.equal(h.find(t,'h2').props.tabIndex,-1);assert.ok(h.focus.includes('h2'));assert.equal(h.visible(t)[0],'cabinet-section-matches');h.dispose();
});
test('12A.5 workspace emblem has independent responsive size and preserves existing public card/profile variants',()=>{
 const source=read('components/PlayerEmblem.tsx');const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.equal(output.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const cjs={exports:{}};runInNewContext(output.outputText,{module:cjs,exports:cjs.exports,require:n=>n==='react'?{useState:v=>[v,()=>{}]}:runtime});const render=variant=>cjs.exports.default({nickname:'Long_player_name',initials:'LP',src:'https://example.invalid/a.webp',variant});const own=render('workspace'),publicProfile=render('profile'),card=render('card');assert.match(own.props.className,/h-12 w-12.*lg:h-24 lg:w-24/);assert.match(publicProfile.props.className,/h-16 w-16.*sm:h-24 sm:w-24/);assert.doesNotMatch(card.props.className,/lg:h-24/);assert.equal(nodes(own).find(n=>n.type==='img').props.src,'https://example.invalid/a.webp');assert.match(text(cjs.exports.default({nickname:'Long_player_name',initials:'LP',variant:'workspace'})),/LP/);
});


test('14I acknowledged completion replaces entire workspace, including hidden panels, emblem and navigation',()=>{
 const h=workspace(hash('settings'));let t=h.render();const provider=h.find(t,'erasure-provider');assert.equal(typeof provider.props.value,'function');provider.props.value();t=h.render();
 assert.match(text(t),/Акаунт видалено/);assert.match(text(t),/Спортивна історія збережена/);assert.equal(h.find(t,'a').props.href,'/');assert.equal(nodes(t).filter(n=>n.type==='nav'||n.type==='aside'||n.type==='PlayerEmblem'||n.type?.startsWith?.('panel-')).length,0);assert.deepEqual(h.visible(t),[]);assert.doesNotMatch(text(t),/Andrew_SM|Профіль підтверджено/);assert.ok(h.focus.includes('h1'));assert.deepEqual(h.visible(h.navigate(hash('profile'))),[]);h.dispose();
 const preview=workspace('',true);assert.equal(preview.find(preview.render(),'erasure-provider').props.value,null);preview.dispose();
});

test('14I actual settings notify workspace only on successful completed response, not denial or uncertainty',async()=>{
 for(const [ok,status,throws,expected] of [[true,'completed',false,1],[false,'completed',false,0],[true,'denied',false,0],[true,'incomplete',false,0],[false,'',true,0]]){
  const states=[],effects=[];let i=0,notified=0,requests=0,first=true;
  const hooks={useContext:()=>()=>{notified++},useState(initial){const ix=i++;if(!(ix in states))states[ix]=initial;return [states[ix],v=>{states[ix]=v;}];},useEffect(fn){if(first)effects.push(fn);}};
  const browser={location:{href:'https://ironleague.com.ua/account?erasure=verified'},history:{state:null,replaceState(){}}};
  const renderComponent=component('AccountErasureSettings',{'react':hooks,'react/jsx-runtime':runtime,'PlayerCabinetWorkspace':{AccountErasureCompletedContext:{}}},{window:browser,URL,fetch:async()=>{requests++;if(throws)throw Error('network');return {ok,json:async()=>({status})};}});
  function render(){i=0;const tree=renderComponent();first=false;while(effects.length)effects.shift()();return tree;}
  render();let tree=render();nodes(tree).find(n=>n.type==='input').props.onChange({target:{value:'ВИДАЛИТИ'}});tree=render();const button=nodes(tree).find(n=>n.type==='button');assert.equal(button.props.disabled,false);button.props.onClick();await new Promise(resolve=>setImmediate(resolve));tree=render();assert.equal(notified,expected);assert.equal(requests,1);if(!expected)assert.doesNotMatch(text(tree),/Акаунт видалено/);
 }
});


test('U3 R2 actual cabinet mounts new blocks only on explicit server gate, never in preview',()=>{
 const inactive=home(common).props.panels;assert.equal(nodes(inactive.matches).filter(n=>n.type==='UniversalCabinetRequests').length,0);
 const active=home({...common,universalSubmissionsEnabled:true}).props.panels;
 assert.equal(nodes(active.matches).find(n=>n.type==='UniversalCabinetRequests').props.mode,'matches');
 assert.equal(nodes(active.results).find(n=>n.type==='UniversalCabinetRequests').props.mode,'history');
 const preview=home({...common,universalSubmissionsEnabled:true,preview:true}).props.panels;
 assert.equal(nodes(preview.matches).filter(n=>n.type==='UniversalCabinetRequests').length,0);
 assert.equal(nodes(preview.results).filter(n=>n.type==='UniversalCabinetRequests').length,0);
});

test('U4 cabinet desktop compact header is limited to matches; mobile base padding stays identical',()=>{const h=workspace(hash('matches'));const matches=h.find(h.render(),'header').props.className;assert.match(matches,/px-3 py-2 lg:px-5 lg:py-3/);const overview=h.find(h.navigate(hash('overview')),'header').props.className;assert.match(overview,/px-3 py-2 lg:p-5/);h.dispose();});
