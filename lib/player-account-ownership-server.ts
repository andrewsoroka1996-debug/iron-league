import "server-only";

import { createRequestSession } from "./player-session-server";
import type { NextRequest, NextResponse } from "next/server";
import { players } from "../data/players";
import { getDiscordProviderId } from "./discord-identity-provider-id";
import { dynamicProfilesEnabled, resolvePublicPlayer } from "./dynamic-player-profiles-server";
import {
  decidePlayerOwnership,
  playerAccountsEnabled,
  type PlayerOwnershipDecision,
} from "./player-account-access-policy";

const knownPlayerIds: ReadonlySet<string> = new Set(players.map((p) => p.id));

type CheckedAccess = {
  authUserId?: string;
  verifiedDiscordId?: string; // Server-only; never serialize this access object.
  decision: PlayerOwnershipDecision;
  /** Replay auth-cookie changes on the actual response, never on a shared cache. */
  applyAuthCookies: (response: NextResponse) => void;
};

function checked(decision: PlayerOwnershipDecision): CheckedAccess {
  return { decision, applyAuthCookies: () => undefined };
}

/**
 * Server-only ownership check for a Next.js route handler.
 * No elevated Supabase key is used. No database write is made.
 * NEVER use a display name or unapproved link request as authorization.
 */
export async function checkPlayerOwnershipForRequest(
  request: NextRequest,
  requestedPlayerId: string,
): Promise<CheckedAccess> {
  // Critical: do not even initialize Supabase when accounts are disabled.
  if (!playerAccountsEnabled(process.env.PLAYER_ACCOUNTS_ENABLED)) {
    return checked("disabled");
  }

  // Static historical IDs are immutable. Dynamic IDs are accepted only when
  // the public profile resolves from the admin-managed player_profiles table.
  // The requested ID alone, a nickname or an unapproved request is never proof.
  let validatedPlayerIds: ReadonlySet<string> = knownPlayerIds;
  if (!knownPlayerIds.has(requestedPlayerId)) {
    if (!dynamicProfilesEnabled()) return checked("invalid_profile");
    const profile = await resolvePublicPlayer(requestedPlayerId);
    if (!profile || profile.source !== "dynamic") return checked("invalid_profile");
    validatedPlayerIds = new Set([profile.id]);
  }

  const session = createRequestSession(request);
  if (!session) return checked("unavailable");
  const { client: supabase, applyAuthCookies } = session;
  try {
    // Auth server validation. Never trust getSession().user for authorization.
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return {
        decision:
          !authData.user && (!authError || authError.name === "AuthSessionMissingError")
            ? "unauthenticated"
            : "unavailable",
        applyAuthCookies,
      };
    }

    // The current verified OAuth provider ID must still be present. Do not
    // authorize a Supabase user who has lost/changed their Discord identity.
    const discordIdentity = authData.user.identities?.find(
      (identity) => identity.provider === "discord",
    );
    const verifiedDiscordId = getDiscordProviderId(discordIdentity);
    if (!verifiedDiscordId) {
      return { decision: "forbidden", applyAuthCookies };
    }

    const access = await supabase.rpc("il_account_erasure_self_access_v1");
    if (access.error || (access.data !== true && access.data !== false)) return { decision: "unavailable", applyAuthCookies };
    if (access.data === false) return { decision: "forbidden", applyAuthCookies };

    // Must be an admin-approved binding in a protected, RLS-governed table.
    // An absent table or insufficient RLS privileges FAILS CLOSED.
    const { data: link, error: linkError } = await supabase
      .from("player_discord_links")
      .select("auth_user_id, player_id, discord_user_id")
      .eq("auth_user_id", authData.user.id)
      .maybeSingle();

    if (linkError) {
      return { decision: "unavailable", applyAuthCookies };
    }

    return {
      authUserId: authData.user.id,
      verifiedDiscordId,
      decision: decidePlayerOwnership({
        requestedPlayerId,
        knownPlayerIds: validatedPlayerIds,
        verifiedAuthUserId: authData.user.id,
        verifiedDiscordId,
        approvedLink: link ?? null,
      }),
      applyAuthCookies,
    };
  } catch {
    return { decision: "unavailable", applyAuthCookies };
  }
}
