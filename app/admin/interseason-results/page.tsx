import { dqEnabled } from '../../../lib/interseason-disqualification-plan.mjs';
import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { interseasonResultsEnabled } from '../../../lib/interseason-result-contract.mjs';
import { interseasonRevertEnabled } from '../../../lib/interseason-revert-plan.mjs';
import { interseasonReplacementEnabled } from '../../../lib/interseason-replacement-plan.mjs';
import InterseasonResultsManager from './InterseasonResultsManager';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const metadata:Metadata = {title:'Міжсезонні матчі — Iron League',robots:{index:false,follow:false}};
export default async function InterseasonResultsPage() {
  // No local or preview bypass, no test data, no privileged reads before authorization.
  if (!interseasonResultsEnabled(process.env)) notFound();
  await requireAdminPage(true, "/admin/interseason-results");
  return <AdminWorkspace current="interseason"><InterseasonResultsManager dqAllowed={dqEnabled(process.env)} revertEnabled={interseasonRevertEnabled(process.env)} replacementEnabled={interseasonReplacementEnabled(process.env)} /></AdminWorkspace>;
}
