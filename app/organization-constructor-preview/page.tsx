import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import ConstructorEditor from '../admin/universal-constructor/ConstructorEditor';
import type {Activity} from '../../lib/universal-organization.mjs';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Локальний перегляд конструктора турнірів',robots:{index:false,follow:false}};
export default async function Page(){
 if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_ORGANIZATION_ADMIN_PREVIEW!=='true')notFound();
 const h=await headers();
 if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get('host')??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==h.get('host'))notFound();
 const catalog=Array.from({length:24},(_,i)=>({id:'preview-player-'+(i+1),nickname:'Гравець '+(i+1)}));
 const roster=catalog.slice(0,16).map((p,i)=>({playerId:p.id,activity:(i<12?'active':i<15?'reserve':'inactive') as Activity}));
 return <ConstructorEditor live={false} catalog={catalog} scope={{orgId:'preview-org',orgName:'Партнерська організація 1',roster,technicalEnabled:true}}/>;
}
