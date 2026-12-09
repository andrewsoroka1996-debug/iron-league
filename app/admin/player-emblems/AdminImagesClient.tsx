'use client';
import {useRef,useState} from 'react';
import {encodeAdminImagePassword,parseAdminImageCatalog,type AdminImagePlayer} from '../../../lib/player-image-admin-read.mjs';
import PlayerImageIntentEditor from '../../../components/player-account/PlayerImageIntentEditor';
import AdminImageRecovery from './AdminImageRecovery';
const button='rounded-lg border border-blue-300/30 bg-blue-500/15 px-3 py-2 text-sm text-blue-100 disabled:opacity-40';
const field='w-full rounded-lg border border-white/20 bg-[#0a1a2b] p-2 text-white disabled:opacity-40';
export default function AdminImagesClient({maintenance=false,audit=false}:{maintenance?:boolean;audit?:boolean}){
 const [password,setPassword]=useState(''),[catalog,setCatalog]=useState<AdminImagePlayer[]|null>(null),[filter,setFilter]=useState(''),[playerId,setPlayerId]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false);const encoded=encodeAdminImagePassword(password);
 function setLocked(v:boolean){lock.current=v;setBusy(v);}
 async function loadCatalog(){
  if(!encoded||lock.current)return;setLocked(true);setCatalog(null);setPlayerId('');setMessage('');
  try{
   const response=await fetch('/api/admin/player-images-read?view=catalog',{method:'POST',headers:{'Content-Type':'application/json','x-admin-password-encoded':encoded},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error'});
   const data=response.status===200?parseAdminImageCatalog(await response.json()):null;
   if(!data)throw Error('unavailable');setCatalog(data);setFilter('');
  }catch{setMessage('Не вдалося перевірити каталог або доступ.');}finally{setLocked(false);}
 }
 const selected=catalog?.find(p=>p.id===playerId),term=filter.trim().toLowerCase();
 return <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5 text-white" aria-busy={busy}>
  <h1 className="text-2xl font-bold">Зображення гравців</h1>
  <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-sm">Пароль адміністратора<input type="password" autoComplete="off" maxLength={1024} value={password} disabled={busy} onChange={e=>{if(!lock.current){setPassword(e.target.value);setCatalog(null);setPlayerId('');}}} className={field}/></label><button type="button" className={button} disabled={busy||!encoded} onClick={loadCatalog}>Завантажити каталог</button></div>
  {catalog&&<div className="grid gap-3 md:grid-cols-2"><label>Пошук<input value={filter} disabled={busy} onChange={e=>setFilter(e.target.value)} className={field}/></label><label>Гравець<select value={playerId} disabled={busy} onChange={e=>{if(!lock.current)setPlayerId(catalog.some(p=>p.id===e.target.value)?e.target.value:'');}} className={field}><option value="">Оберіть гравця</option>{catalog.filter(p=>p.id===playerId||p.id.includes(term)||p.nickname.toLowerCase().includes(term)).map(p=><option key={p.id} value={p.id}>{p.nickname} · {p.id}</option>)}</select></label></div>}
  {selected&&encoded&&<><h2 className="font-bold">{selected.nickname} · {selected.id}</h2>{!maintenance&&<PlayerImageIntentEditor key={selected.id} playerId={selected.id} adminPassword={encoded} onBusy={setLocked}/>} {(maintenance||audit)&&<AdminImageRecovery key={selected.id} playerId={selected.id} password={encoded} maintenance={maintenance} onBusy={setLocked}/>}</>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
