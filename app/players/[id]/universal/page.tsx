import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {catalogPage} from '../../../../lib/universal-catalog.mjs';
import {readCatalog} from '../../../../lib/universal-catalog-server';
import {CatalogShell,HistoryContent,Pages,playerUrl,playerHistoryUrl,card} from '../../../../components/UniversalCatalogUI';
export const dynamic='force-dynamic';
export const revalidate=0;
export const metadata:Metadata={title:'Турніри організацій — Iron League',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string|string[]}>}){
 const {id}=await params,page=catalogPage((await searchParams).page);
 const result=await readCatalog({op:'player',playerId:id,page});if(!result)notFound();
 return <CatalogShell preview={result.mode==='preview'}><Link href={playerUrl(id)} className="text-sm text-blue-300">← Профіль гравця</Link><section className={card+' space-y-4'}><h1 className="break-words text-2xl font-black">{result.view.nickname} — турніри організацій</h1>
 <p className="text-sm text-slate-400">Турнірів: {result.view.total}. Окрема статистика, без об'єднання з історією сезонів Iron League.</p>
 <HistoryContent view={result.view}/><Pages page={page} more={result.view.more} href={p=>playerHistoryUrl(id)+'?page='+(p+1)}/></section></CatalogShell>;
}
