'use client';

import { useRef,useState } from 'react';
import type { PublicPlayerImage,PublicPlayerImages } from '../lib/player-public-images.mjs';

const titles:Record<PublicPlayerImage['slot'],string>={game_profile:'Ігровий профіль eFootball',main_squad:'Основний склад'};

export default function PlayerPublicImages({images}:{images:PublicPlayerImages}){
  const [failed,setFailed]=useState<string[]>([]);
  const [selected,setSelected]=useState<PublicPlayerImage|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const cards=images.kind==='ready'?images.images.filter(image=>!failed.includes(image.url)):[];
  if(cards.length===0)return null;
  function open(image:PublicPlayerImage){
    const element=dialog.current;
    if(!element||element.open)return;
    setSelected(image);
    element.showModal();
  }
  return <section aria-label="Ігрові зображення гравця" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8">
    <div className="space-y-3 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-4 sm:p-5">
      <h2 className="text-xl font-black text-white">Ігровий профіль</h2>
      <div className={`grid gap-3 ${cards.length===2?'sm:grid-cols-2':'sm:max-w-2xl'}`}>
        {cards.map(image=><button key={image.slot} type="button" onClick={()=>open(image)} aria-label={`Збільшити: ${titles[image.slot]}`} className="group min-w-0 overflow-hidden rounded-xl border border-blue-400/20 bg-[#07101d] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300">
          <div className="flex aspect-video items-center justify-center bg-[#06101d]">
            <img src={image.url} alt={titles[image.slot]} loading="lazy" decoding="async" className="h-full w-full object-contain" onError={()=>setFailed(previous=>previous.includes(image.url)?previous:[...previous,image.url])}/>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"><span className="text-sm font-bold text-white">{titles[image.slot]}</span><span className="text-xs font-semibold text-blue-300 group-hover:text-blue-100">Збільшити ↗</span></div>
        </button>)}
      </div>
    </div>
    <dialog ref={dialog} onClose={()=>setSelected(null)} aria-label="Збільшений перегляд зображення" className="fixed inset-0 m-auto max-h-[92dvh] w-[min(96vw,1200px)] max-w-none overflow-auto rounded-2xl border border-blue-400/30 bg-[#07101d] p-3 text-white backdrop:bg-black/85 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold sm:text-xl">{selected?titles[selected.slot]:'Зображення'}</h3>
        <button type="button" onClick={()=>dialog.current?.close()} className="min-h-10 rounded-lg border border-white/20 px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-300">Закрити</button>
      </div>
      {selected&&<>
        <img src={selected.url} alt={titles[selected.slot]} className="mx-auto max-h-[72dvh] w-full object-contain" onError={()=>dialog.current?.close()}/>
        <a href={selected.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-blue-300 underline">Відкрити повний розмір у новій вкладці</a>
      </>}
    </dialog>
  </section>;
}
