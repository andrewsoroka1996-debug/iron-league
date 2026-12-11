import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import ResultEvidencePreview from '../../components/ResultEvidencePreview';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Локальний макет доказів результату',robots:{index:false,follow:false}};
export default async function Preview(){
 if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_RESULT_EVIDENCE_UI_PREVIEW!=='true')notFound();
 const h=await headers(),host=h.get('host');
 if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(host??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==host)notFound();
 return <ResultEvidencePreview/>;
}
