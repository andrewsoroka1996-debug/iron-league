'use client';
import {useRef,useState} from 'react';
import {parsePublicResultCard,proofGeneration,type PublicResultCard} from '../../lib/public-result-evidence.mjs';
import {parseResultTargetKey,resultUuid} from '../../lib/player-result-v2-contract.mjs';
import {prepareResultEvidenceFile} from '../../lib/result-evidence-browser';
type Item={card:PublicResultCard;nameA:string;nameB:string;label:string};
type Snapshot={card:PublicResultCard;generation:string;attachment:'empty'|'reserved'|'ready'};
const btn='min-h-11 rounded-md border border-blue-400/40 px-3 py-2 text-sm text-blue-200 disabled:opacity-50';
const field='w-full rounded-md border border-white/15 bg-[#14243a] p-2 text-white';
const same=(a:PublicResultCard,b:PublicResultCard)=>a.key===b.key&&a.participantType===b.participantType&&a.a===b.a&&a.b===b.b&&a.goalsA===b.goalsA&&a.goalsB===b.goalsB;
export default function ManualResultEvidenceAdmin(){
 const [password,setPassword]=useState(''),[scope,setScope]=useState<'season'|'interseason'>('season'),[query,setQuery]=useState('');
 const [items,setItems]=useState<Item[]|null>(null),[after,setAfter]=useState<string|null>(null),[selected,setSelected]=useState<Item|null>(null),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[file,setFile]=useState<File|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<string|null>(null);
 const lock=useRef(false);
 const clearSelection=()=>{setSelected(null);setSnapshot(null);setFile(null);};
 const resetList=()=>{setItems(null);setAfter(null);clearSelection();};
 async function call(command:Record<string,unknown>|FormData){
  const multipart=command instanceof FormData;
  const res=await fetch('/api/admin/manual-result-evidence',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'x-admin-password-encoded':encodeURIComponent(password),...(multipart?{}:{'Content-Type':'application/json'})},body:multipart?command:JSON.stringify(command)});
  return {ok:res.ok,result:await res.json()};
 }
 async function run(task:()=>Promise<void>){if(lock.current||!password)return;lock.current=true;setBusy(true);try{await task();}catch{setNote('Не вдалося підтвердити запит. Перевірте стан перед повторною дією.');}finally{lock.current=false;setBusy(false);}}
 async function list(cursor:string|null){
  clearSelection();setItems(null);setAfter(null);const {ok,result}=await call({mode:'list',scope,query:query.trim(),after:cursor});
  if(!ok||result?.status!=='list'||!Array.isArray(result.items)||result.items.length>60)throw new Error('List unavailable');
  const next:Item[]=[];let previous=cursor??'';
  for(const r of result.items){const card=parsePublicResultCard(r?.card);if(!card||parseResultTargetKey(card.key)?.kind!==scope||card.key<=previous||typeof r.nameA!=='string'||typeof r.nameB!=='string'||typeof r.label!=='string')throw new Error('Invalid list');next.push({card,nameA:r.nameA,nameB:r.nameB,label:r.label});previous=card.key;}
  if(result.nextAfter!==null&&(next.length!==60||result.nextAfter!==next.at(-1)?.card.key))throw new Error('Invalid cursor');
  setItems(next);setAfter(result.nextAfter);setNote(next.length?'':'Матчів за цим запитом немає.');
 }
 async function choose(item:Item){
  setSelected(item);setSnapshot(null);setFile(null);const {ok,result}=await call({mode:'snapshot',key:item.card.key});const card=parsePublicResultCard(result?.card);
  if(!ok||result?.status!=='snapshot'||!card||!same(card,item.card)||!proofGeneration(result.generation)||!['empty','ready','reserved'].includes(result.attachment)){setNote('Результат змінився або недоступний. Оновіть список.');return;}
  setSnapshot({card,generation:result.generation,attachment:result.attachment});setNote('');
 }
 function attach(){
  if(!selected||!snapshot||snapshot.attachment!=='empty'||!same(snapshot.card,selected.card)||!file||busy)return;
  if(!window.confirm(`Додати публічний скриншот до матчу ${selected.nameA} ${selected.card.goalsA}:${selected.card.goalsB} ${selected.nameB}?`))return;
  const form=new FormData();form.set('draft',JSON.stringify({card:snapshot.card,generation:snapshot.generation}));form.set('file',file);
  void run(async()=>{
   setSnapshot(null);setFile(null);setReceipt(null);setNote('Надсилаємо скриншот…');
   try{const {ok,result}=await call(form);const id=resultUuid(result?.receiptId)?result.receiptId:null;setReceipt(id);
    setNote(ok&&result.status==='ready'&&id?'Скриншот додано.':'Додавання не підтверджено. Перевірте поточний стан; не повторюйте завантаження автоматично.');
   }catch{setNote('Відповідь втрачено. Перевірте стан матчу перед повторним завантаженням.');}
  });
 }
 return <section className="space-y-4 rounded-2xl border border-blue-400/25 bg-[#0a1a2b] p-4 sm:p-6">
  <h2 className="text-xl font-black">Додати скриншот до зіграного матчу</h2><p className="text-sm text-white/70">Рахунок не змінюється. Оберіть офіційний результат без скриншота. Заміна або приховування вже доданого доказу не передбачені.</p>
  <label className="block text-sm">Пароль адміністратора<input type="password" autoComplete="off" value={password} className={field} maxLength={512} disabled={busy} onChange={e=>{setPassword(e.target.value);resetList();setReceipt(null);setNote('');}}/></label>
  <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Змагання<select value={scope} className={field} disabled={busy} onChange={e=>{setScope(e.target.value==='interseason'?'interseason':'season');resetList();}}><option value="season">Сезон 4 (всі змагання)</option><option value="interseason">Міжсезонні турніри</option></select></label><label className="text-sm">Пошук за учасником / змаганням<input value={query} className={field} maxLength={100} disabled={busy} onChange={e=>{setQuery(e.target.value);resetList();}}/></label></div>
  <button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(()=>list(null))}>Знайти / оновити матчі</button>
  {items&&<div className="max-h-96 space-y-2 overflow-y-auto">{items.map(item=><button key={item.card.key} type="button" aria-pressed={selected?.card.key===item.card.key} className="block w-full rounded-lg border border-white/15 p-3 text-left aria-pressed:border-blue-400 disabled:opacity-50" disabled={busy} onClick={()=>void run(()=>choose(item))}><span className="block text-xs text-slate-400">{item.label}</span><span className="block break-words font-bold">{item.nameA} {item.card.goalsA} : {item.card.goalsB} {item.nameB}</span></button>)}</div>}
  {after&&<button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(()=>list(after))}>Наступні матчі</button>}
  {selected&&<div className="space-y-3 rounded-lg border border-white/15 p-3"><p className="font-bold">{selected.nameA} {selected.card.goalsA} : {selected.card.goalsB} {selected.nameB}</p><p className="text-sm text-white/70">{snapshot?.attachment==='ready'?'Скриншот уже додано.':snapshot?.attachment==='reserved'?'Незавершене додавання. Потрібна перевірка стану.':snapshot?.attachment==='empty'?'Скриншота немає.':'Потрібна перевірка поточного стану.'}</p>
   <button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(()=>choose(selected))}>Перевірити стан</button>
   {snapshot?.attachment==='empty'&&<><label className="block text-sm">Скриншот<input key={snapshot.generation} type="file" accept="image/png,image/jpeg,image/webp" className={field} disabled={busy} onChange={e=>{const f=e.target.files?.[0];setFile(null);if(f)void run(async()=>{try{setFile(await prepareResultEvidenceFile(f));setNote('Скриншот підготовлено.');}catch(err){setNote(err instanceof Error?err.message:'Не вдалося підготувати скриншот.');}});}}/></label><button type="button" className={btn} disabled={busy||!file||!password} onClick={attach}>Додати скриншот</button></>}
  </div>}
  {receipt&&<div className="space-y-2"><button type="button" className={btn} disabled={busy||!password} onClick={()=>void run(async()=>{const {ok,result}=await call({mode:'inspect',id:receipt});if(!ok||result?.status!=='receipt'||result.id!==receipt)throw new Error('Unknown receipt');setNote(result.state==='ready'&&result.current===true&&result.metadataReady===true?'Вкладення підтверджено.':result.current===false?'Результат уже змінився. Доказ не публічний.':'Вкладення не завершено. Не повторюйте завантаження.');})}>Перевірити операцію</button><p className="break-all text-xs text-white/50">ID для перевірки: {receipt}</p></div>}
  {note&&<p role="status" className="text-sm text-blue-200">{note}</p>}
 </section>;
}
