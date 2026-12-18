import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {orgEnabled,orgPublishEnabled,orgTechnicalEnabled} from '../../lib/universal-organization.mjs';
import {officialStageEnabled} from '../../lib/universal-official-stage.mjs';
import OrganizationConsole from './OrganizationConsole';
import {submissionsEnabled} from '../../lib/universal-requests.mjs';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Керування організаціями — Iron League',robots:{index:false,follow:false}};
// No private data is serialized in this shell: every request below verifies
// the Discord session and exact organization scope. No old /admin privilege.
export default function Page(){
 if(!orgEnabled(process.env))notFound();
 return <OrganizationConsole publishEnabled={orgPublishEnabled(process.env)} technicalEnabled={orgTechnicalEnabled(process.env)} resultsEnabled={officialStageEnabled(process.env)} submissionsEnabled={submissionsEnabled(process.env)}/>;
}
