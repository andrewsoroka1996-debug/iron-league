import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { getDiscordProviderId } from "../../../lib/discord-identity-provider-id";
import {
  PUBLIC_ORIGIN,
  publicDiscordAuthEnabled,
} from "../../../lib/player-public-oauth-policy";

import { adminDiscordIdentityAllowed } from "../../../lib/player-account-admin-access-policy";
import { adminAccessMode } from "../../../lib/admin-access-policy";
import { ADMIN_RETURN_COOKIE, ADMIN_RETURN_COOKIE_PATH, parseAdminReturnPath, adminLoginPath } from "../../../lib/admin-login-return";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Separate callback: the reviewed private pilot /auth/callback is untouched. */
export async function GET(request: NextRequest) {
  const host = request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (
    host !== "ironleague.com.ua" ||
    (proto && proto !== "https") ||
    !publicDiscordAuthEnabled({
      nodeEnv: process.env.NODE_ENV,
      accountsEnabled: process.env.PLAYER_ACCOUNTS_ENABLED,
      publicEnabled: process.env.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED,
      pilotEnabled: process.env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED,
      localTestEnabled: process.env.IRON_LEAGUE_E2E_TEST_ONLY,
      requestOrigin: request.nextUrl.origin,
      supabaseUrl: url,
      supabasePublishableKey: key,
    })
  ) {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const returnHint = request.cookies.get(ADMIN_RETURN_COOKIE)?.value;
  const adminTarget = adminAccessMode(process.env) === "required" ? parseAdminReturnPath(returnHint) : null;
  const clearReturnHint = (response: NextResponse) => {
    if (returnHint !== undefined) response.cookies.set(ADMIN_RETURN_COOKIE, "", {
      path: ADMIN_RETURN_COOKIE_PATH, maxAge: 0, secure: true, sameSite: "lax",
    });
  };
  const failure = NextResponse.redirect(`${PUBLIC_ORIGIN}${adminTarget ? adminLoginPath(adminTarget, true) : "/auth/discord?oauth=error"}`);
  clearReturnHint(failure);
  failure.headers.set("Cache-Control", "private, no-store");
  const code = request.nextUrl.searchParams.get("code");
  if (!code || code.length > 4096) return failure;

  const success = NextResponse.redirect(`${PUBLIC_ORIGIN}/account`);
  clearReturnHint(success);
  success.headers.set("Cache-Control", "private, no-store");
  const client = createServerClient(url!, key!, {
    cookies: {
      getAll() { return request.cookies.getAll(); },
      setAll(changes) {
        for (const { name, value, options } of changes) {
          request.cookies.set(name, value);
          success.cookies.set(name, value, options);
        }
      },
    },
  });
  try {
    const { data: exchange, error } = await client.auth.exchangeCodeForSession(code);
    if (error) return failure;
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) return failure;
    const identity = user.identities?.find((item) => item.provider === "discord");
    const discordId = getDiscordProviderId(identity);
    if (!discordId) return failure;
    // Do not deliver newly issued cookies for a blocked or unverifiable account.
    const access = await client.rpc("il_account_erasure_self_access_v1");
    if (access.error || access.data !== true) return failure;
    // General and Agassi flags are independent. A real administrator never
    // enters the general transition, regardless of the requested return path.
    if (process.env.VERCEL_ENV === "production" && process.env.IRON_LEAGUE_PHASE18_ORDINARY_ENABLED === "true") {
      if (!adminDiscordIdentityAllowed(discordId, process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)) {
        const { runPhase18OrdinaryTransition } = await import("../../../lib/phase18-ordinary-transition-server");
        const transition = await runPhase18OrdinaryTransition(client, user, exchange?.session, discordId);
        if (transition === "renew") {
          // A non-admin cannot use an admin return hint to bypass minimization.
          failure.headers.set("Location", `${PUBLIC_ORIGIN}/auth/discord?oauth=renew`);
          failure.headers.set("Referrer-Policy", "no-referrer");
          return failure;
        }
      }
    // Independent, default-off, exact Agassi pilot. Never intercept admin routing.
    } else if (!adminTarget && process.env.VERCEL_ENV === "production" && process.env.IRON_LEAGUE_PHASE18_AGASSI_ENABLED === "true") {
      const { runPhase18AgassiTransition } = await import("../../../lib/phase18-agassi-transition-server");
      const transition = await runPhase18AgassiTransition(client, user, exchange?.session, discordId);
      if (transition === "renew") {
        // Do not forward any cookies from the discarded exchange.
        failure.headers.set("Location", `${PUBLIC_ORIGIN}/auth/discord?oauth=renew`);
        failure.headers.set("Referrer-Policy", "no-referrer");
        return failure;
      }
    }
    if (adminTarget) {
      // Re-check allowlist here for routing only; the destination independently authorizes.
      const destination = adminDiscordIdentityAllowed(discordId, process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)
        ? adminTarget : adminLoginPath(adminTarget);
      success.headers.set("Location", `${PUBLIC_ORIGIN}${destination}`);
    }
    // A valid Discord session does not grant player ownership. The /account
    // page checks a separately approved link under PostgreSQL RLS.
    return success;
  } catch {
    return failure;
  }
}
