import AdminWorkspace from "../../../components/admin/AdminWorkspace";
import { requireAdminPage } from "../../../lib/admin-access-page-server";
import { notFound } from "next/navigation";
import { playerAccountsEnabled } from "../../../lib/player-account-access-policy";
import { playerApprovalEnabled } from "../../../lib/player-profile-request-server";
import PlayerAccountLinksAdminPanel from "../../../components/admin/PlayerAccountLinksAdminPanel";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** The page exposes no requests without a separate password-checked POST. */
export default async function PlayerAccountsAdminPage() {
  if (!playerAccountsEnabled(process.env.PLAYER_ACCOUNTS_ENABLED)) notFound();
  await requireAdminPage(false, "/admin/player-accounts");

  return (
    <AdminWorkspace current="accounts">
    <div className="il-preview-root il-account-ui il-preview-admin"><main className="min-h-screen bg-[#030711] px-4 py-8 text-white sm:py-12">
      <div className="mx-auto max-w-5xl">
        <PlayerAccountLinksAdminPanel allowApprovals={playerApprovalEnabled()} />
      </div>
    </main></div>
    </AdminWorkspace>
  );
}
