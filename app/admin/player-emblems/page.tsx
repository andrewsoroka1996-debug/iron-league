import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import type { Metadata } from "next";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { accountWriteEnabled } from "../../../lib/player-account-request-policy";
import { ADMIN_CUTOVER_IMPLEMENTED } from "../../../lib/player-image-adapters.mjs";
import { ADMIN_IMAGE_API_IMPLEMENTED, adminImageWriteEnabled, imageWriterMode } from "../../../lib/player-image-admin-policy.mjs";
import {recoveryEnabled} from '../../../lib/player-image-recovery-server';
import {IMAGE_AUDIT_IMPLEMENTED} from '../../../lib/player-image-audit-server';
import AdminClient from "./AdminClient";
import AdminImagesClient from "./AdminImagesClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminPage() {
  await requireAdminPage(false, "/admin/player-emblems");
  const mode=imageWriterMode(process.env,ADMIN_CUTOVER_IMPLEMENTED);
  if(mode==='legacy')return <AdminWorkspace current="emblems"><AdminClient /></AdminWorkspace>;
  const maintenance=recoveryEnabled(process.env);
  if((maintenance||adminImageWriteEnabled(process.env,ADMIN_CUTOVER_IMPLEMENTED,ADMIN_IMAGE_API_IMPLEMENTED))&&accountWriteEnabled(process.env)){
    await requireAdminPage(true, "/admin/player-emblems");
    return <AdminWorkspace current="emblems"><AdminImagesClient maintenance={maintenance} audit={IMAGE_AUDIT_IMPLEMENTED}/></AdminWorkspace>;
  }
  return <AdminWorkspace current="emblems"><section className="rounded-xl border border-white/10 p-5"><h1 className="text-xl font-bold">Зображення гравців</h1><p role="status" className="mt-2">Керування зображеннями тимчасово недоступне.</p></section></AdminWorkspace>;
}
