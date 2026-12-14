import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import type { Metadata } from "next";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import AdminClient from "./AdminClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  await requireAdminPage(false, "/admin/player-replacements");
  return <AdminWorkspace current="replacements"><AdminClient /></AdminWorkspace>;
}
