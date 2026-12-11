import { notFound } from "next/navigation";
import { players } from "../../../data/players";
import { listDynamicPlayers } from "../../../lib/dynamic-player-profiles-server";
import { isLinkablePlayerId } from "../../../lib/player-account-link-policy";
import ExistingPlayerLinkForm from "../../../components/player-account/ExistingPlayerLinkForm";
import { existingPlayerApplicationsEnabled } from "../../../lib/player-account-access-policy";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = { robots: { index: false, follow: false } };

/** The application flow is unavailable until the account feature is explicitly enabled. */
export default async function LinkExistingPlayerPage() {
  if (!existingPlayerApplicationsEnabled(
    process.env.PLAYER_ACCOUNTS_ENABLED,
    process.env.IRON_LEAGUE_EXISTING_PLAYER_APPLICATIONS_ENABLED,
  )) notFound();

  // Only public, existing identities. A failed dynamic lookup must not be
  // disguised as a complete legacy-only list while dynamic profiles are enabled.
  let options: { id: string; nickname: string }[];
  try {
    options = [...players, ...await listDynamicPlayers()]
      .filter(({ id }) => isLinkablePlayerId(id))
      .map(({ id, nickname }) => ({ id, nickname }));
  } catch {
    return <main className="min-h-screen bg-[#030711] px-4 py-10 text-white">
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-black">Каталог гравців тимчасово недоступний</h1>
        <p>Не вдалося завантажити повний список профілів. Спробуйте пізніше.</p>
        <a href="/account/link-player" className="text-blue-300 underline">Спробувати знову</a>
        <a href="/account" className="block text-blue-300 underline">Повернутися до акаунта</a>
      </div>
    </main>;
  }

  return (
    <main className="min-h-screen bg-[#030711] px-4 py-10 text-white">
      <div className="mx-auto max-w-2xl">
        <ExistingPlayerLinkForm players={options} />
      </div>
    </main>
  );
}
