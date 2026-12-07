import 'server-only';
import { notFound } from 'next/navigation';
import { adminAccessMode } from './admin-access-policy';
import { createPageSessionClient } from './player-session-page-server';
import { adminDiscordIdentityAllowed } from './player-account-admin-access-policy';
import { getDiscordProviderId } from './discord-identity-provider-id';

/** Per-page check, never a layout-only or proxy-only authorization decision. */
export async function requireAdminPage(alwaysRequired = false): Promise<void> {
  const mode = adminAccessMode(process.env);
  if (mode === 'legacy' && !alwaysRequired) return;
  if (mode === 'blocked') notFound();
  try {
    const client = await createPageSessionClient();
    if (!client) notFound();
    const {data,error} = await client.auth.getUser();
    const identity = data.user?.identities?.find(i => i.provider === 'discord');
    if (error || !data.user?.id || !adminDiscordIdentityAllowed(getDiscordProviderId(identity), process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)) notFound();
  } catch { notFound(); }
}
