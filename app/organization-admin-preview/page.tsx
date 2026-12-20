import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import OrganizationConsole,{type OrganizationPreview} from '../organization-admin/OrganizationConsole';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Локальний перегляд адмінки організації',robots:{index:false,follow:false}};
export default async function Page(){
 if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_ORGANIZATION_ADMIN_PREVIEW!=='true')notFound();
 const h=await headers();
 if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get('host')??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==h.get('host'))notFound();
 // Presentation-only fixture. No Supabase import, session, or real IDs.
 const org={id:'preview-org',slug:'partner-preview',name:'Партнерська організація 1',status:'active' as const,revision:1,ratingsEnabled:false,role:'owner' as const};
 const tournaments=[{id:'preview-cup',title:'Кубок партнера',status:'published',revision:1},{id:'preview-technical',title:'Технічна перевірка',status:'completed',revision:1,technical:true}];
 const fixture:OrganizationPreview={list:{platform:true,organizations:[org]},detail:{...org,roster:[{playerId:'preview-one',activity:'active'},{playerId:'preview-two',activity:'reserve'}],admins:[{discordId:'100000000000000001',role:'owner',revoked:false},{discordId:'100000000000000002',role:'admin',revoked:false}],tournaments},catalog:[{id:'preview-one',nickname:'Гравець 1'},{id:'preview-two',nickname:'Гравець 2'},{id:'preview-three',nickname:'Гравець 3'}],contexts:tournaments.map(t=>({id:t.id,title:t.title,status:t.status,revision:t.revision,technical:t.technical,stages:[{id:t.id+'-stage',name:'Перший етап',status:t.status,playerIds:['preview-one','preview-two']}]}))};
 return <OrganizationConsole publishEnabled resultsEnabled submissionsEnabled technicalEnabled previewData={fixture}/>;
}
