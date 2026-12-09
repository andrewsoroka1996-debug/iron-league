'use client';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { cabinetImageForm, cabinetImageReply, validCabinetImageFile, type CabinetImages } from '../../../lib/player-cabinet-images.mjs';
import { encodeAdminImagePassword, parseAdminImageCatalog, parseAdminImageInventory, type AdminImagePlayer } from '../../../lib/player-image-admin-read.mjs';
import type { ImageSlot } from '../../../lib/player-image-operation.mjs';

type Inventory=Extract<CabinetImages,{kind:'ready'}>;
type Choice={playerId:string;slot:ImageSlot;action:'replace';file:File;preview:string}|{playerId:string;slot:ImageSlot;action:'delete'};
const labels:Record<ImageSlot,string>={emblem:'Емблема',game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};
const button='rounded-lg border border-blue-300/30 bg-blue-500/15 px-3 py-2 text-sm font-semibold text-blue-100 hover:bg-blue-500/25 disabled:opacity-40';
const secondary='rounded-lg border border-white/20 px-3 py-2 text-sm text-white/80 hover:bg-white/10 disabled:opacity-40';
const field='w-full rounded-lg border border-white/20 bg-[#0a1a2b] p-2 text-white disabled:opacity-40';
const readErrors:Record<number,string>={400:'Некоректний запит.',401:'Невірний пароль адміністратора.',403:'Потрібен дозволений Discord-акаунт.',404:'Керування зображеннями недоступне або профіль не знайдено.',429:'Є інший активний запит. Спробуйте оновити дані пізніше.'};
async function readData(query:string,encoded:string):Promise<unknown>{
  const response=await fetch(`/api/admin/player-images-read?${query}`,{
    method:'POST',headers:{'Content-Type':'application/json','x-admin-password-encoded':encoded},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',
  });
  if(response.status!==200)throw Error(readErrors[response.status]??'Не вдалося перевірити дані.');
  return await response.json();
}

export default function AdminImagesClient(){
  const [password,setPassword]=useState('');
  const [catalog,setCatalog]=useState<AdminImagePlayer[]|null>(null);
  const [filter,setFilter]=useState('');
  const [playerId,setPlayerId]=useState('');
  const [inventory,setInventory]=useState<Inventory|null>(null);
  const [choice,setChoice]=useState<Choice|null>(null);
  const [busy,setBusy]=useState(false);
  const [uncertain,setUncertain]=useState(false);
  const [uncertainMessage,setUncertainMessage]=useState('');
  const [message,setMessage]=useState('');
  const lock=useRef(false);
  // Unknown outcomes lock all mutations for this mounted session, even when
  // selecting another player or refreshing the catalogue/inventory.
  const mutationBlocked=useRef(false);
  const preview=choice?.action==='replace'?choice.preview:null;
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  const selected=catalog?.find(p=>p.id===playerId);
  const term=filter.trim().toLowerCase();
  const visible=catalog?.filter(p=>p.id===playerId||p.id.includes(term)||p.nickname.toLowerCase().includes(term))??[];
  const disabled=busy||uncertain||!selected||!inventory?.canWrite;
  function begin(){if(lock.current)return false;lock.current=true;setBusy(true);return true;}
  function end(){lock.current=false;setBusy(false);}
  function markUncertain(operationId:string|null){
    mutationBlocked.current=true;setUncertain(true);
    setUncertainMessage('Результат запису невідомий. Повторний запис заблоковано. Оновлення даних лише читає стан і не підтверджує завершення запиту. Не перезавантажуйте сторінку для обходу блокування; потрібна перевірка Recovery.'+(operationId?` Код операції: ${operationId}`:''));
  }
  function changePassword(value:string){
    if(lock.current)return;
    setPassword(value);setCatalog(null);setInventory(null);setPlayerId('');setChoice(null);setMessage('');
  }
  async function loadCatalog(){
    const encoded=encodeAdminImagePassword(password);
    if(!encoded){setMessage('Введіть коректний пароль адміністратора.');return;}
    if(!begin())return;
    setCatalog(null);setInventory(null);setChoice(null);setPlayerId('');setMessage('');
    try{
      const data=parseAdminImageCatalog(await readData('view=catalog',encoded));
      if(!data)throw Error('Сервер не підтвердив повний каталог.');
      setCatalog(data);setFilter('');setMessage(`Каталог перевірено: ${data.length} гравців.`);
    }catch(error){setMessage(error instanceof Error?error.message:'Не вдалося завантажити каталог.');}
    finally{end();}
  }
  function choosePlayer(id:string){
    if(lock.current)return;
    setPlayerId(catalog?.some(p=>p.id===id)?id:'');setInventory(null);setChoice(null);setMessage('');
  }
  async function refreshInventory(id:string,encoded:string){
    const data=parseAdminImageInventory(id,await readData(`playerId=${encodeURIComponent(id)}`,encoded));
    if(!data)throw Error('Сервер не підтвердив чинний стан зображень.');
    setInventory(data);
  }
  async function loadInventory(){
    const encoded=encodeAdminImagePassword(password);
    if(!selected||!encoded||!begin())return;
    setInventory(null);setChoice(null);setMessage('');
    try{await refreshInventory(selected.id,encoded);setMessage('Поточний стан отримано із сервера.');}
    catch(error){setMessage(error instanceof Error?error.message:'Не вдалося перевірити зображення.');}
    finally{end();}
  }
  function selectFile(slot:ImageSlot,event:ChangeEvent<HTMLInputElement>){
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';
    if(lock.current||mutationBlocked.current||disabled||!file||!inventory?.slots.some(s=>s.slot===slot&&!s.pending))return;
    setChoice(null);setMessage('');
    if(!validCabinetImageFile(file)){setMessage('Оберіть PNG, JPEG або WebP до 3 МіБ.');return;}
    try{setChoice({playerId,slot,action:'replace',file,preview:URL.createObjectURL(file)});}catch{setMessage('Не вдалося відкрити попередній перегляд.');}
  }
  function selectDelete(slot:ImageSlot){
    if(lock.current||mutationBlocked.current||disabled||!inventory?.slots.some(s=>s.slot===slot&&!s.pending&&s.url))return;
    setChoice({playerId,slot,action:'delete'});setMessage('');
  }
  async function submit(){
    if(lock.current||mutationBlocked.current||disabled||!choice||choice.playerId!==playerId||!inventory?.slots.some(s=>s.slot===choice.slot&&!s.pending&&(choice.action!=='delete'||s.url)))return;
    const encoded=encodeAdminImagePassword(password);
    const form=cabinetImageForm(choice.slot,choice.action,choice.action==='replace'?choice.file:undefined);
    if(!encoded||!form){setMessage('Некоректний пароль, файл або дія.');return;}
    if(!begin())return;
    const id=choice.playerId;setMessage('');
    // No optimistic pointer. Even known failures require an authoritative read.
    setInventory(null);setChoice(null);
    try{
      let result;
      try{
        const response=await fetch(`/api/admin/player-images?playerId=${encodeURIComponent(id)}`,{
          method:'POST',headers:{'x-admin-password-encoded':encoded},body:form,credentials:'same-origin',cache:'no-store',redirect:'error',
        });
        result=cabinetImageReply(response.status,await response.json());
      }catch{markUncertain(null);return;}
      if(result.kind==='uncertain'){markUncertain(result.operationId);return;}
      const outcome=result.kind==='committed'?'Зміну підтверджено сервером.':result.kind==='aborted'?'Операцію скасовано, зміну не збережено.':result.kind==='rejected'?(readErrors[result.status]??'Запит відхилено.'):'Запит відхилено.';
      // Separate the outcome of the mutation from the outcome of the follow-up read.
      try{await refreshInventory(id,encoded);setMessage(`${outcome} Поточний стан отримано із сервера.`);}
      catch{setMessage(`${outcome} Не вдалося оновити дані; нові зміни недоступні до успішної перевірки.`);}
    }finally{end();}
  }
  return <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5 text-white" aria-busy={busy}>
    <header><h1 className="text-2xl font-bold">Зображення гравців</h1><p className="mt-1 text-sm text-white/70">Емблема, ігровий профіль та основний склад. Доступ лише для адміністратора.</p></header>
    <p className="rounded-lg border border-amber-300/25 p-3 text-sm text-amber-100">Зображення публічні. Не завантажуйте особисті дані. PNG, JPEG, WebP до 3 МіБ. Добових квот немає.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-sm">Пароль адміністратора<input type="password" autoComplete="off" maxLength={1024} value={password} disabled={busy} onChange={e=>changePassword(e.target.value)} className={field}/></label>
      <button type="button" className={button} disabled={busy||!password} onClick={loadCatalog}>{catalog?'Оновити каталог':'Завантажити каталог'}</button>
    </div>
    {catalog&&<div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm">Пошук за ніком або ID<input value={filter} disabled={busy} onChange={e=>setFilter(e.target.value)} className={field}/></label>
      <label className="text-sm">Гравець<select value={playerId} disabled={busy} onChange={e=>choosePlayer(e.target.value)} className={field}><option value="">Оберіть гравця</option>{visible.map(p=><option key={p.id} value={p.id}>{p.nickname} · {p.id} · {p.source==='legacy'?'історичний':'новий'}</option>)}</select></label>
    </div>}
    {selected&&<div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">{selected.nickname}</h2><p className="text-xs text-white/65">{selected.id}</p></div><button type="button" disabled={busy} className={secondary} onClick={loadInventory}>{inventory?'Оновити стан із сервера':'Отримати стан зображень'}</button></div>}
    {uncertain&&<p role="alert" className="break-words rounded-lg border border-amber-400/40 p-3 text-sm text-amber-100">{uncertainMessage}</p>}
    {inventory&&<div className="grid gap-3 lg:grid-cols-3">
      {inventory.slots.map(card=><article key={card.slot} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/5 p-4">
        <h3 className="font-bold">{labels[card.slot]}</h3>
        <p className="text-xs text-white/65">До {card.slot==='emblem'?'512 × 512':'1920 × 1920'} · WebP</p>
        <div className="aspect-video w-full rounded-lg bg-black/30">
          {card.url?<a href={card.url} target="_blank" rel="noopener noreferrer" aria-label={`Відкрити ${labels[card.slot]}`} className="block h-full"><img src={card.url} alt={labels[card.slot]} className="h-full w-full object-contain" referrerPolicy="no-referrer"/></a>:<div className="flex h-full items-center justify-center text-xs text-white/50">Не завантажено</div>}
        </div>
        {card.pending&&<p role="status" className="text-sm text-amber-200">Є незавершена операція. Зміни цього слота заблоковано.</p>}
        <label className="block text-xs text-blue-100">{card.url?'Вибрати новий файл':'Вибрати файл'} · {labels[card.slot]}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||card.pending} onChange={e=>selectFile(card.slot,e)} className="w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-500/20 file:px-2 file:py-2 file:text-blue-100 disabled:opacity-40"/></label>
        {card.url&&<button type="button" className={secondary} disabled={disabled||card.pending} onClick={()=>selectDelete(card.slot)}>Видалити</button>}
        {choice?.slot===card.slot&&choice.playerId===playerId&&<div className="space-y-2 rounded-lg border border-blue-300/25 p-3">
          <p className="text-sm font-semibold">{choice.action==='replace'?'Попередній перегляд — ще не збережено':'Видалити це зображення?'}</p>
          {choice.action==='replace'&&<img src={choice.preview} alt="Попередній перегляд" className="max-h-64 w-full object-contain"/>}
          <p className="text-xs">Гравець: {selected?.nickname} · {playerId}</p>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={disabled||card.pending} className={button} onClick={submit}>{choice.action==='replace'?'Підтвердити збереження':'Підтвердити видалення'}</button><button type="button" className={secondary} disabled={busy} onClick={()=>{if(!lock.current)setChoice(null);}}>Скасувати</button></div>
        </div>}
      </article>)}
    </div>}
    {busy&&<p role="status" className="text-sm text-blue-200">Виконується запит. Не закривайте сторінку.</p>}
    {message&&<p role="status" className="break-words text-sm text-amber-100">{message}</p>}
  </section>;
}
