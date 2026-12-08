'use client';
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {cabinetImageForm,cabinetImageReply,validCabinetImageFile,type CabinetImages} from '../../lib/player-cabinet-images.mjs';
import type {ImageSlot} from '../../lib/player-image-operation.mjs';

const labels:Record<ImageSlot,string>={emblem:'Емблема гравця',game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};
const descriptions:Record<ImageSlot,string>={emblem:'Емблема відображатиметься на сайті біля вашого профілю.',game_profile:'Скриншот вашого ігрового профілю.',main_squad:'Скриншот вашого основного складу.'};
const button='rounded-lg border border-blue-300/30 bg-blue-500/15 px-3 py-2 text-sm font-semibold text-blue-100 hover:bg-blue-500/25 disabled:opacity-40';
const secondary='rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-40';
type Choice={slot:ImageSlot;action:'replace';file:File;preview:string}|{slot:ImageSlot;action:'delete'};
const rejection:Record<number,string>={400:'Файл або дія некоректні.',401:'Сесія завершилася. Оновіть сторінку.',403:'Немає доступу до цієї дії.',404:'Керування зображеннями зараз недоступне.',413:'Файл завеликий.',415:'Непідтримуваний формат.',429:'Зачекайте завершення поточного запиту. Перевірте актуальний стан перед повторною дією.'};

export default function PlayerCabinetImages({playerId,images}:{playerId:string;images:CabinetImages}){
  const [choice,setChoice]=useState<Choice|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [uncertain,setUncertain]=useState(false);
  const lock=useRef(false);
  const preview=choice?.action==='replace'?choice.preview:null;
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  if(images.kind==='not-ready')return null;
  if(images.kind!=='ready')return <section id="my-profile" className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><h2 className="text-xl font-bold">Мій профіль</h2><p role="status" className="mt-2 text-sm text-amber-200">Не вдалося перевірити чинні зображення. Оновіть сторінку. Зміни недоступні.</p></section>;
  const disabled=!images.canWrite||busy||uncertain;
  function select(slot:ImageSlot,event:ChangeEvent<HTMLInputElement>){
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';
    if(lock.current||disabled||!file)return;
    setChoice(null);setMessage('');
    if(!validCabinetImageFile(file)){setMessage('Оберіть PNG, JPEG або WebP розміром до 3 МіБ.');return;}
    try{setChoice({slot,action:'replace',file,preview:URL.createObjectURL(file)});}catch{setMessage('Не вдалося відкрити попередній перегляд.');}
  }
  async function submit(){
    if(disabled||lock.current||!choice||images.kind!=='ready'||!images.slots.some(s=>s.slot===choice.slot&&!s.pending&&(choice.action!=='delete'||s.url)))return;
    const form=cabinetImageForm(choice.slot,choice.action,choice.action==='replace'?choice.file:undefined);
    if(!form){setMessage('Некоректний файл або дія.');return;}
    lock.current=true;setBusy(true);setMessage('');
    let reload=false;
    try{
      const response=await fetch(`/api/player-account/images?playerId=${encodeURIComponent(playerId)}`,{method:'POST',body:form,credentials:'same-origin',cache:'no-store',redirect:'error'});
      const result=cabinetImageReply(response.status,await response.json());
      if(result.kind==='committed'){setChoice(null);setMessage('Зміну підтверджено. Оновлюємо дані…');reload=true;window.location.reload();return;}
      if(result.kind==='aborted'){setChoice(null);setMessage('Зміну не збережено. Попереднє зображення не замінено.');return;}
      if(result.kind==='rejected'){setMessage(rejection[result.status]??'Запит відхилено.');if(result.status!==400&&result.status!==413&&result.status!==415){setChoice(null);setUncertain(true);}return;}
      setChoice(null);setUncertain(true);setMessage('Стан операції невідомий. Не повторюйте запит до перевірки адміністратором.'+(result.kind==='uncertain'&&result.operationId?` Код операції: ${result.operationId}`:''));
    }catch{setChoice(null);setUncertain(true);setMessage('Відповідь не отримано. Не повторюйте запит до перевірки адміністратором.');}
    finally{if(!reload){lock.current=false;setBusy(false);}}
  }
  return <section id="my-profile" className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5" aria-busy={busy}>
    <header><h2 className="text-xl font-bold">Мій профіль</h2><p className="mt-1 text-sm text-white/70">Керуйте трьома зображеннями вашого публічного профілю.</p></header>
    <p className="rounded-lg border border-amber-300/25 bg-amber-500/5 p-3 text-sm text-amber-100">Зображення доступні всім відвідувачам. Не завантажуйте особисті дані. PNG, JPEG, WebP до 3 МіБ. Добових лімітів немає.</p>
    {!images.canWrite&&<p role="status" className="text-sm text-amber-200">Зміни тимчасово недоступні. Можна переглядати чинні зображення.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      {images.slots.map(card=><article key={card.slot} className={`min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/5 p-4 ${card.slot==='emblem'?'md:col-span-2':''}`}>
        <h3 className="font-bold">{labels[card.slot]}</h3><p className="text-sm text-white/65">{descriptions[card.slot]}</p>
        <div className={card.slot==='emblem'?'h-32 w-32 rounded-lg bg-black/30':'aspect-video w-full rounded-lg bg-black/30'}>
          {card.url?<a href={card.url} target="_blank" rel="noopener noreferrer" aria-label={`Відкрити ${labels[card.slot]} у новій вкладці`} className="block h-full w-full"><img src={card.url} alt={labels[card.slot]} className="h-full w-full rounded-lg object-contain" referrerPolicy="no-referrer" /></a>:<div className="flex h-full items-center justify-center p-2 text-center text-xs text-white/50">Не завантажено</div>}
        </div>
        {card.pending&&<p role="status" className="text-sm text-amber-200">Є незавершена операція. Зверніться до адміністратора, якщо вона не завершується.</p>}
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-col gap-1 text-xs text-blue-100">{card.url?'Вибрати новий файл':'Вибрати файл'} · {labels[card.slot]}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||card.pending} onChange={e=>select(card.slot,e)} className="w-full max-w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-500/20 file:px-3 file:py-2 file:text-blue-100 disabled:opacity-40" /></label>
          {card.url&&<button type="button" className={secondary} disabled={disabled||card.pending} onClick={()=>{if(lock.current)return;setMessage('');setChoice({slot:card.slot,action:'delete'});}}>Видалити</button>}
        </div>
        {choice?.slot===card.slot&&<div className="space-y-2 rounded-lg border border-blue-300/25 p-3">
          {choice.action==='replace'?<><p className="text-sm font-semibold">Попередній перегляд нового файлу — ще не збережено</p><img src={choice.preview} alt="Попередній перегляд" className="max-h-64 w-full object-contain" /></>:<p className="text-sm text-amber-100">Видалити це зображення з профілю? Підтвердьте дію.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={disabled||card.pending} onClick={submit}>{busy?'Обробка…':choice.action==='replace'?'Зберегти зображення':'Підтвердити видалення'}</button><button type="button" className={secondary} disabled={busy} onClick={()=>{if(!lock.current)setChoice(null);}}>Скасувати</button></div>
        </div>}
      </article>)}
    </div>
    {busy&&<p role="status" className="text-sm text-blue-200">Зображення обробляється. Не закривайте сторінку.</p>}
    {message&&<p role="status" className="break-words text-sm text-amber-100">{message}</p>}
    {uncertain&&<button type="button" className={secondary} onClick={()=>window.location.reload()}>Оновити стан (не повторює запит)</button>}
  </section>;
}
