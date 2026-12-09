'use client';
import type {CabinetImages} from '../../lib/player-cabinet-images.mjs';
import PlayerImageIntentEditor from './PlayerImageIntentEditor';
const labels={emblem:'Емблема гравця',game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};
export default function PlayerCabinetImages({playerId,images}:{playerId:string;images:CabinetImages}){
 if(images.kind==='not-ready')return null;
 return <section id="my-profile" className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5"><h2 className="text-xl font-bold">Мій профіль</h2>
 {images.kind!=='ready'?<p role="status">Не вдалося перевірити чинні зображення. Зміни недоступні.</p>:images.canWrite?<PlayerImageIntentEditor key={playerId} playerId={playerId}/>:<><p>Зміни тимчасово недоступні.</p><div className="grid gap-3 md:grid-cols-3">{images.slots.map(card=><article key={card.slot}><h3>{labels[card.slot]}</h3>{card.url?<a href={card.url} target="_blank" rel="noopener noreferrer"><img src={card.url} alt={labels[card.slot]} className="aspect-video w-full object-contain" referrerPolicy="no-referrer"/></a>:<p>Не завантажено</p>}</article>)}</div></>}
 </section>;
}
