import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {catalogPage,publicStage} from '../../../../lib/universal-catalog.mjs';
import {readCatalog} from '../../../../lib/universal-catalog-server';
import {CatalogShell,StageContent,orgUrl,tournamentUrl,statusName,card} from '../../../../components/UniversalCatalogUI';
export const dynamic='force-dynamic';
export const revalidate=0;
export const metadata:Metadata={title:'Турнір — Iron League',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{slug:string;tournament:string}>;searchParams:Promise<{page?:string|string[];stage?:string|string[]}>}){
 const {slug,tournament}=await params,q=await searchParams,page=catalogPage(q.page);
 if(q.stage!==undefined&&typeof q.stage!=='string')notFound();
 const result=await readCatalog({op:'tournament',org:slug,tournament,stage:q.stage??null,page});if(!result)notFound();
 const view=result.view,stage=publicStage(view.raw,page);
 const {getPlayerEmblemUrls}=await import('../../../../lib/player-emblem-urls');
 const emblems=await getPlayerEmblemUrls();
 const base=tournamentUrl(slug,tournament);
 return <CatalogShell preview={result.mode==='preview'}><Link href={orgUrl(slug)} className="text-sm text-blue-300">← {view.organization.name}</Link>
 <header className={card}><p className="text-sm text-blue-300">{statusName(view.tournament.status)}</p><h1 className="mt-2 break-words text-3xl font-black">{view.tournament.title}</h1></header>
 <nav aria-label="Етапи турніру" className="flex flex-wrap gap-2">{view.stages.map(s=><Link key={s.id} aria-current={s.id===view.stageId?'page':undefined} href={base+'?stage='+s.id} className={'rounded-lg px-3 py-2 text-sm font-semibold '+(s.id===view.stageId?'bg-blue-700 text-white':'border border-slate-700 text-slate-300')}>{s.name}</Link>)}</nav>
 <h2 className="text-xl font-bold">{stage.name} · {statusName(stage.status)}</h2>
 <StageContent stage={stage} names={view.names} emblems={emblems} href={p=>base+'?stage='+view.stageId+'&page='+(p+1)}/></CatalogShell>;
}
