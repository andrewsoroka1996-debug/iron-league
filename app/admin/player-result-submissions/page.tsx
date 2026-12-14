import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { notFound } from "next/navigation";
import { resultV2Enabled } from "../../../lib/player-result-v2-gate";
import PlayerResultReviewPanel from "../../../components/admin/PlayerResultReviewPanel";

import {manualResultEvidenceEnabled} from '../../../lib/manual-result-evidence-gate';
import ManualResultEvidenceAdmin from '../../../components/admin/ManualResultEvidenceAdmin';

export const dynamic = "force-dynamic";

/** The page contains no privileged data; the POST API checks the admin secret. */
export default async function PlayerResultSubmissionsAdminPage() {
  if (!resultV2Enabled(process.env)) notFound();
  await requireAdminPage(true, "/admin/player-result-submissions");
  // Optional public presentation data, only after the existing admin page guard.
  let emblems: Record<string,string> = {};
  try {
    const { getPlayerEmblemUrls } = await import("../../../lib/player-emblem-urls");
    emblems = await getPlayerEmblemUrls();
  } catch { /* Initials fallback; the review panel must remain available. */ }
  return <AdminWorkspace current="results"><main className="mx-auto min-h-screen max-w-7xl space-y-6 px-3 py-5 text-white sm:px-5 sm:py-8">
    <PlayerResultReviewPanel emblems={emblems} />
    {manualResultEvidenceEnabled(process.env)&&<ManualResultEvidenceAdmin />}
  </main></AdminWorkspace>;
}
