import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {catalogPage} from '../../../lib/universal-catalog.mjs';
import {readCatalog} from '../../../lib/universal-catalog-server';
import {CatalogShell,TournamentCards,Pages,orgUrl,tournamentUrl,statusName,card} from '../../../components/UniversalCatalogUI';
import OrganizationHomeTemplate from '../../../components/OrganizationHomeTemplate';
import {organizationHomeBrand} from '../../../components/OrganizationHomeTheme';
export const dynamic='force-dynamic';
export const revalidate=0;
export const metadata:Metadata={title:'Організація — Iron League',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{page?:string|string[];theme?:string|string[]}>}){
 const {slug}=await params,query=await searchParams,page=catalogPage(query.page);
 const result=await readCatalog({op:'org',org:slug,page});if(!result)notFound();
 const {organization,tournaments,more}=result.view;
 // Only the existing verified owner preview receives the new home UI.
 // Public catalog behavior, authorization, and SQL remain unchanged.
 if(result.mode==='preview'){
  const alternate=query.theme==='clean';
  const brand=organizationHomeBrand(organization.name,
   organization.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]??'').join('').toUpperCase(),alternate);
  const href=(p:number,theme=alternate?'clean':'arena')=>orgUrl(organization.slug)+'?theme='+theme+'&page='+(p+1);
  const cards=tournaments.map(t=>({id:t.slug,title:t.title,detail:statusName(t.status)+' · '+new Date(t.createdAt).toLocaleDateString('uk-UA',{timeZone:'Europe/Kyiv'}),href:tournamentUrl(organization.slug,t.slug),status:t.status}));
  return <>
   <aside aria-label="Закритий перегляд" style={{background:'#111827',color:'#f8fafc',padding:'12px 20px',display:'flex',gap:16,alignItems:'center',flexWrap:'wrap',fontSize:14}}>
    <span>Закритий перегляд власника платформи. Публічний доступ не увімкнено.</span>
    <a href={href(page,'arena')} aria-current={!alternate?'page':undefined} style={{color:'#a5f3fc',fontWeight:!alternate?800:400}}>Темна тема</a>
    <a href={href(page,'clean')} aria-current={alternate?'page':undefined} style={{color:'#c4b5fd',fontWeight:alternate?800:400}}>Світла тема</a>
    <a href="/organization-admin" style={{color:'#cbd5e1'}}>Керування організаціями →</a>
   </aside>
   <OrganizationHomeTemplate brand={brand} accountHref="/account"
    tournaments={cards.filter(t=>t.status==='published')} archive={cards.filter(t=>t.status==='completed')}
    emptyTournamentsMessage="На цій сторінці немає активних турнірів."
    pageNav={{page:page+1,previousHref:page>0?href(page-1):undefined,nextHref:more?href(page+1):undefined}}/>
  </>;
 }
 return <CatalogShell preview={false}><header className={card}><p className="text-sm text-blue-300">{statusName(organization.status)}</p><h1 className="mt-2 break-words text-3xl font-black">{organization.name}</h1></header>
 <h2 className="text-xl font-bold">Турніри</h2>
 {tournaments.length?<TournamentCards organization={organization} tournaments={tournaments}/>:<p className={card}>На цій сторінці немає турнірів.</p>}
 <Pages page={page} more={more} href={p=>orgUrl(slug)+'?page='+(p+1)}/></CatalogShell>;
}
