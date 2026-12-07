import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { Metadata } from 'next';
import { interseasonResultsEnabled } from '../../../lib/interseason-result-contract.mjs';
import { getDiscordProviderId } from '../../../lib/discord-identity-provider-id';
import { adminDiscordIdentityAllowed } from '../../../lib/player-account-admin-access-policy';
import { interseasonRevertEnabled } from '../../../lib/interseason-revert-plan.mjs';
import { interseasonReplacementEnabled } from '../../../lib/interseason-replacement-plan.mjs';
import InterseasonResultsManager from './InterseasonResultsManager';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const metadata:Metadata = {title:'Міжсезонні матчі — Iron League',robots:{index:false,follow:false}};
export default async function InterseasonResultsPage() {
  // No local or preview bypass, no test data, no privileged reads before authorization.
  if (!interseasonResultsEnabled(process.env)) notFound();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const allowed = process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS;
  if (!url || !key || !allowed) notFound();
  try {
    const store = await cookies();
    const client = createServerClient(url,key,{cookies:{getAll:()=>store.getAll(),setAll:()=>{}}});
    const {data,error} = await client.auth.getUser();
    if (error || !data.user) notFound();
    const discord = data.user.identities?.find(i=>i.provider==='discord');
    if (!adminDiscordIdentityAllowed(getDiscordProviderId(discord),allowed)) notFound();
  } catch { notFound(); }
  return <InterseasonResultsManager revertEnabled={interseasonRevertEnabled(process.env)} replacementEnabled={interseasonReplacementEnabled(process.env)} />;
}
