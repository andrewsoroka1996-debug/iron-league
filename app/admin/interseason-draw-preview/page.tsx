import { notFound } from "next/navigation";
import type { Metadata } from "next";
import InterseasonDrawEditor from "./InterseasonDrawEditor";

// Phase 2 has no server authorization, database persistence or publish API.
// Deliberately make the whole editor unavailable in Production and Preview builds.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Локальний редактор міжсезонної сітки — Iron League",
  robots: { index: false, follow: false },
};

export default function InterseasonDrawPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <InterseasonDrawEditor />;
}
