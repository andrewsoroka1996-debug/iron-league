import Link from "next/link";
import { interseasonResultsEnabled } from "../../../lib/interseason-result-contract.mjs";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { interseasonWriteEnabled } from "../../../lib/interseason-write-gate.mjs";
import { getDiscordProviderId } from "../../../lib/discord-identity-provider-id";
import { adminDiscordIdentityAllowed } from "../../../lib/player-account-admin-access-policy";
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
  if (!isLocal) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const allowed = process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS;
    if (!url || !key || !allowed) notFound();
    try {
      const cookieStore = await cookies();
      const client = createServerClient(url, key, {
        cookies: {
          getAll: () => cookieStore.getAll(),
          // This page never mutates auth cookies; POST guard refreshes when needed.
          setAll: () => {},
        },
      });
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) notFound();
      const discord = data.user.identities?.find((identity) => identity.provider === "discord");
      if (!adminDiscordIdentityAllowed(getDiscordProviderId(discord), allowed)) notFound();
    } catch {
      notFound();
    }
  }
  // Fail visibly on a broken dynamic catalog; never silently show an incomplete roster.
  const approved = dynamicProfilesEnabled() ? await listDynamicPlayers() : [];
  const catalog = mergePlayerDirectory(players, approved);
  return <>
    {interseasonResultsEnabled(process.env) && <div className="bg-[#030711] px-4 py-3 text-center text-sm font-bold text-blue-300"><Link href="/admin/interseason-results">Управління міжсезонними матчами →</Link></div>}
    <InterseasonDrawEditor catalog={catalog} publishingEnabled={canPublish} />
  </>;
}
