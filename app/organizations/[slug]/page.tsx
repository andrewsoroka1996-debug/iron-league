import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {catalogPage} from '../../../lib/universal-catalog.mjs';
import {readCatalog} from '../../../lib/universal-catalog-server';
import {CatalogShell,TournamentCards,Pages,orgUrl,statusName,card} from '../../../components/UniversalCatalogUI';
export const dynamic='force-dynamic';
export const revalidate=0;
export const metadata:Metadata={title:'Організація — Iron League',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{page?:string|string[]}>}){
 const {slug}=await params,page=catalogPage((await searchParams).page);
 const result=await readCatalog({op:'org',org:slug,page});if(!result)notFound();
 const {organization,tournaments,more}=result.view;
 return <CatalogShell preview={result.mode==='preview'}><header className={card}><p className="text-sm text-blue-300">{statusName(organization.status)}</p><h1 className="mt-2 break-words text-3xl font-black">{organization.name}</h1></header>
 <h2 className="text-xl font-bold">Турніри</h2>
 {tournaments.length?<TournamentCards organization={organization} tournaments={tournaments}/>:<p className={card}>На цій сторінці немає турнірів.</p>}
 <Pages page={page} more={more} href={p=>orgUrl(slug)+'?page='+(p+1)}/></CatalogShell>;
}
