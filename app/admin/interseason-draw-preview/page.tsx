import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import Link from "next/link";
import { interseasonResultsEnabled } from "../../../lib/interseason-result-contract.mjs";
import { notFound } from "next/navigation";
import { interseasonWriteEnabled } from "../../../lib/interseason-write-gate.mjs";
import type { Metadata } from "next";
import InterseasonDrawEditor from "./InterseasonDrawEditor";
import { players } from "../../../data/players";
import { mergePlayerDirectory } from "../../../lib/player-directory";
import { dynamicProfilesEnabled, listDynamicPlayers } from "../../../lib/dynamic-player-profiles-server";

// In production the editor requires BOTH verified feature gates and a server-verified
// allowlisted Discord identity. The publish API separately checks password + Discord.
// Preview builds remain inaccessible.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Жеребкування міжсезонного турніру — Iron League",
  robots: { index: false, follow: false },
};

export default async function InterseasonDrawPreviewPage() {
  const isLocal = process.env.NODE_ENV === "development";
  const canPublish = interseasonWriteEnabled(process.env);
  if (!isLocal && !canPublish) notFound();
  await requireAdminPage(!isLocal, "/admin/interseason-draw-preview");
  // Fail visibly on a broken dynamic catalog; never silently show an incomplete roster.
  const approved = dynamicProfilesEnabled() ? await listDynamicPlayers() : [];
  const catalog = mergePlayerDirectory(players, approved);
  return <AdminWorkspace current="draw">
    {interseasonResultsEnabled(process.env) && <div className="bg-[#030711] px-4 py-3 text-center text-sm font-bold text-blue-300"><Link href="/admin/interseason-results">Управління міжсезонними матчами →</Link></div>}
    <InterseasonDrawEditor catalog={catalog} publishingEnabled={canPublish} />
  </AdminWorkspace>;
}
