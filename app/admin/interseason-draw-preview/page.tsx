import { notFound } from "next/navigation";
import type { Metadata } from "next";
import InterseasonDrawEditor from "./InterseasonDrawEditor";
import { players } from "../../../data/players";
import { mergePlayerDirectory } from "../../../lib/player-directory";
import { dynamicProfilesEnabled, listDynamicPlayers } from "../../../lib/dynamic-player-profiles-server";

// Phase 2 has no server authorization, database persistence or publish API.
// Deliberately make the whole editor unavailable in Production and Preview builds.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Локальний редактор міжсезонної сітки — Iron League",
  robots: { index: false, follow: false },
};

export default async function InterseasonDrawPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  // Fail visibly on a broken dynamic catalog; never silently show an incomplete roster.
  const approved = dynamicProfilesEnabled() ? await listDynamicPlayers() : [];
  const catalog = mergePlayerDirectory(players, approved);
  return <InterseasonDrawEditor catalog={catalog} />;
}
