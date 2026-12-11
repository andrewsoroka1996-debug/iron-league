import type { Metadata } from "next";
import { requireAdminPage } from "../../lib/admin-access-page-server";
import AdminClient from "./AdminClient";
import {resultV2Enabled} from "../../lib/player-result-v2-gate";
import { interseasonWriteEnabled } from "../../lib/interseason-write-gate.mjs";
import { interseasonResultsEnabled } from "../../lib/interseason-result-contract.mjs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  await requireAdminPage();
  return <AdminClient
    resultsEnabled={resultV2Enabled(process.env)}
    interseasonDrawEnabled={interseasonWriteEnabled(process.env)}
    interseasonMatchResultsEnabled={interseasonResultsEnabled(process.env)}
  />;
}
