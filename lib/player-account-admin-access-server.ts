import "server-only";

import { createRequestSession } from "./player-session-server";
import { NextRequest, NextResponse } from "next/server";
import { getDiscordProviderId } from "./discord-identity-provider-id";
import { adminDiscordIdentityAllowed } from "./player-account-admin-access-policy";

/**
 * Additional factor for the two NEW account-admin POST routes, BEFORE their
 * existing ADMIN_PASSWORD check. Never grants admin rights from Discord alone.
 * Config: IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS="<verified snowflake>,..."
 * No allowlist => 404, including if the account feature is enabled.
 */
export type VerifiedAdminActor = { userId: string; discordId: string };

export async function withPlayerAccountAdminDiscordGuard(
  request: NextRequest,
  continueWithPasswordCheck: (actor: VerifiedAdminActor) => Promise<NextResponse>,
): Promise<NextResponse> {
  const allowedIds = process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const respond = (status: number, message: string) => {
    const result = NextResponse.json({ error: message }, { status });
    result.headers.set("Cache-Control", "private, no-store");
    result.headers.set("Vary", "Cookie");
    return result;
  };

  // Fail closed without a valid server-configured administrative Discord ID.
  if (!allowedIds || !url || !key) return respond(404, "Недоступно");
  const session = createRequestSession(request);
  if (!session) return respond(404, "Недоступно");
  const { client, applyAuthCookies } = session;
  try {
    // getUser verifies the Supabase session with Auth, not user-supplied metadata.
    const { data, error } = await client.auth.getUser();
    const discordIdentity = !error && data.user?.identities?.find(
      (identity) => identity.provider === "discord",
    );
    const discordId = getDiscordProviderId(discordIdentity || null);

    const result = error || !data.user?.id || !discordId || !adminDiscordIdentityAllowed(discordId, allowedIds)
      ? respond(403, "Для адміністрування потрібен дозволений Discord-акаунт")
      : await continueWithPasswordCheck({ userId: data.user.id, discordId });

    applyAuthCookies(result);
    return result;
  } catch {
    const result = respond(503, "Не вдалося перевірити адміністративний доступ");
    applyAuthCookies(result);
    return result;
  }
}
