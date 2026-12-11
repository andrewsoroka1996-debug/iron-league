"use client";

import { useEffect, useState } from "react";

/** Public profile: show only a shortcut after the existing server ownership check. */
export default function PlayerCabinetOwnerLink({ playerId }: { playerId: string }) {
  const [verifiedPlayerId, setVerifiedPlayerId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setVerifiedPlayerId(null);

    async function verify() {
      try {
        const response = await fetch(
          `/api/player-account/ownership?playerId=${encodeURIComponent(playerId)}`,
          { credentials: "same-origin", cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) return;
        const payload: unknown = await response.json();
        if (alive && payload && typeof payload === "object" &&
            "isOwner" in payload && payload.isOwner === true) {
          setVerifiedPlayerId(playerId);
        }
      } catch {
        // Fail closed; public profile stays available even if verification fails.
      }
    }

    void verify();
    return () => {
      alive = false;
      controller.abort();
    };
  }, [playerId]);

  if (verifiedPlayerId !== playerId) return null;

  return (
    <section aria-label="Персональний доступ" className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
      <a
        href="/account"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/15 px-4 py-3 text-sm font-bold text-blue-200 transition hover:bg-blue-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 sm:w-auto"
      >
        Мій особистий кабінет <span aria-hidden="true">→</span>
      </a>
    </section>
  );
}
