import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { adminAccessMode } from './admin-access-policy';
import { createPageSessionClient } from './player-session-page-server';
import { adminDiscordIdentityAllowed } from './player-account-admin-access-policy';
import { getDiscordProviderId } from './discord-identity-provider-id';
import { adminLoginPath, type AdminReturnPath } from './admin-login-return';

export type AdminPageState = 'allowed' | 'login' | 'denied' | 'unavailable' | 'blocked';

/** Identity is checked on the server, never inferred from a cookie or return hint. */
export async function adminPageState(alwaysRequired = false): Promise<AdminPageState> {
  const mode = adminAccessMode(process.env);
  if (mode === 'legacy' && !alwaysRequired) return 'allowed';
  if (mode === 'blocked') return 'blocked';
  try {
    const client = await createPageSessionClient();
    if (!client) return 'blocked';
    const {data,error} = await client.auth.getUser();
    if (error || !data.user?.id) return 'login';
    const identity = data.user.identities?.find(i => i.provider === 'discord');
    return adminDiscordIdentityAllowed(getDiscordProviderId(identity), process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)
      ? 'allowed' : 'denied';
  } catch { return 'unavailable'; }
}

/** Per-page check, never a layout-only or proxy-only authorization decision. */
export async function requireAdminPage(alwaysRequired = false, returnTo: AdminReturnPath = '/admin'): Promise<void> {
  const state = await adminPageState(alwaysRequired);
  if (state === 'allowed') return;
  if (state === 'blocked' || adminAccessMode(process.env) !== 'required') notFound();
  // Next redirects throw internally; do not catch them as auth failures.
  redirect(adminLoginPath(returnTo));
}
