import type { Metadata } from "next";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { accountWriteEnabled } from "../../../lib/player-account-request-policy";
import { ADMIN_CUTOVER_IMPLEMENTED } from "../../../lib/player-image-adapters.mjs";
import { ADMIN_IMAGE_API_IMPLEMENTED, adminImageWriteEnabled, imageWriterMode } from "../../../lib/player-image-admin-policy.mjs";
import AdminClient from "./AdminClient";
import AdminImagesClient from "./AdminImagesClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  await requireAdminPage();
  const mode=imageWriterMode(process.env,ADMIN_CUTOVER_IMPLEMENTED);
  if(mode==='legacy')return <AdminClient />;
  if(adminImageWriteEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED)&&accountWriteEnabled(process.env)){
    await requireAdminPage(true);
    return <AdminImagesClient />;
  }
  return <section className="rounded-xl border border-white/10 p-5"><h1 className="text-xl font-bold">Зображення гравців</h1><p role="status" className="mt-2">Керування зображеннями тимчасово недоступне.</p></section>;
}
