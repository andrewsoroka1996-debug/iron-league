import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { notFound } from "next/navigation";
import { resultV2Enabled } from "../../../lib/player-result-v2-gate";
import PlayerResultReviewPanel from "../../../components/admin/PlayerResultReviewPanel";

export const dynamic = "force-dynamic";

/** The page contains no privileged data; the POST API checks the admin secret. */
export default async function PlayerResultSubmissionsAdminPage() {
  if (!resultV2Enabled(process.env)) notFound();
  await requireAdminPage(true);
  return <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-white">
    <PlayerResultReviewPanel />
  </main>;
}
