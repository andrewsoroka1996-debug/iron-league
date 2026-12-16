import 'server-only';
import { createHash } from 'node:crypto';
import type { createServerClient } from '@supabase/ssr';
import type { Session, User } from '@supabase/supabase-js';
import { getDiscordProviderId } from './discord-identity-provider-id';

type Client = ReturnType<typeof createServerClient>;
type Result = 'unchanged' | 'renew' | 'ready';
type CleanupArgs = { p_user: string; p_identity: string; p_discord: string; p_session: string; p_apply: boolean };
type Cleanup = (args: CleanupArgs) => Promise<unknown>;
const TARGET = { user: '6e458f994e6add6ede3f73f66ed5e984', identity: 'a6d81cce6ca836737cb84fb4764015b6', discord: '0ae78c9bcf2e36ab5a7a2d5b653898a7', app: '1572694933423525888' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = (value: string) => createHash('md5').update(value).digest('hex');
const obj = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('PHASE18_SHAPE');
  return value as Record<string, unknown>;
};
function requireCheck(value: unknown, code: string): asserts value {
  if (!value) throw Error(code);
}
function noEmail(value: unknown) { return value === undefined || value === null || value === ''; }
function cleanMetadata(value: unknown) {
  const data = obj(value);
  return !Object.hasOwn(data, 'email') && data.email_verified === false;
}
function actor(user: User, discordId: string) {
  requireCheck(UUID.test(user.id) && hash(user.id) === TARGET.user && hash(discordId) === TARGET.discord, 'PHASE18_ACTOR');
  requireCheck(user.role === 'authenticated' && user.identities?.length === 1, 'PHASE18_ACTOR_SHAPE');
  const identity = user.identities[0];
  requireCheck(getDiscordProviderId(identity) === discordId && UUID.test(identity.identity_id) && hash(identity.identity_id) === TARGET.identity, 'PHASE18_IDENTITY');
  return identity;
}
function cleanUser(user: User, discordId: string) {
  const identity = actor(user, discordId);
  return noEmail(user.email) && noEmail(user.email_confirmed_at) && noEmail(user.confirmed_at) && cleanMetadata(user.user_metadata) && noEmail(obj(identity).email) && cleanMetadata(identity.identity_data);
}
async function verifiedClaims(client: Client, session: Session, userId: string) {
  requireCheck(session.user?.id === userId && !!session.access_token, 'PHASE18_SESSION');
  const result = await client.auth.getClaims(session.access_token);
  const claims = result.data?.claims;
  requireCheck(!result.error && claims?.sub === userId && claims.role === 'authenticated' && typeof claims.session_id === 'string' && UUID.test(claims.session_id), 'PHASE18_CLAIMS');
  return claims;
}
async function rpcCleanup(args: CleanupArgs) {
  // No privileged import until identity and provider grant are verified.
  const { supabaseAdmin } = await import('./supabase-admin');
  const result = await supabaseAdmin.rpc('il_phase18_agassi_email_cleanup_v1', args);
  requireCheck(!result.error, 'PHASE18_RPC');
  return result.data;
}
function providerGrant(value: unknown, discordId: string) {
  const grant = obj(value);
  requireCheck(obj(grant.application).id === TARGET.app && obj(grant.user).id === discordId, 'PHASE18_GRANT_ACTOR');
  const scopes = grant.scopes;
  requireCheck(Array.isArray(scopes) && scopes.includes('identify') && scopes.every(s => s === 'identify' || s === 'email') && new Set(scopes).size === scopes.length, 'PHASE18_GRANT_SCOPE');
  return scopes.includes('email');
}
function checkedReceipt(value: unknown, apply: boolean) {
  const receipt = obj(value);
  requireCheck(receipt.ok === true && (apply ? receipt.status === 'clean' || receipt.status === 'cleared' : receipt.status === 'eligible'), 'PHASE18_RPC_RECEIPT');
}
/** Pilot ONLY. Normal accounts never call Discord, RPC, refresh or sign-out here. */
export async function runPhase18AgassiTransition(client: Client, user: User, session: Session | null | undefined, discordId: string, env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch, cleanup: Cleanup = rpcCleanup): Promise<Result> {
  if (env.NODE_ENV !== 'production' || env.VERCEL_ENV !== 'production' || env.IRON_LEAGUE_PHASE18_AGASSI_ENABLED !== 'true') return 'unchanged';
  if (hash(user.id) !== TARGET.user && hash(discordId) !== TARGET.discord) return 'unchanged';
  const identity = actor(user, discordId);
  const admins = (env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS ?? '').split(',').map(s => s.trim());
  requireCheck(admins.length >= 1 && admins.length <= 10 && admins.every(s => /^\d{17,20}$/.test(s)) && new Set(admins).size === admins.length && !admins.includes(discordId), 'PHASE18_ADMIN_GUARD');
  requireCheck(session, 'PHASE18_NO_SESSION');
  const claims = await verifiedClaims(client, session, user.id);
  const token = session.provider_token;
  requireCheck(typeof token === 'string' && token.length > 0 && token.length <= 4096 && !/\s/.test(token), 'PHASE18_NO_PROVIDER_TOKEN');
  const grantRead = () => fetcher('https://discord.com/api/v10/oauth2/@me', { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(8000), cache: 'no-store' });
  const grant = await grantRead();
  requireCheck(grant.ok, 'PHASE18_GRANT_READ');
  const hasEmail = providerGrant(await grant.json(), discordId);
  const args = { p_user: user.id, p_identity: identity.identity_id, p_discord: discordId, p_session: claims.session_id, p_apply: !hasEmail };
  if (hasEmail) {
    // A read-only SQL eligibility check protects both the erasure fence and DB allowlist.
    const secret = env.IRON_LEAGUE_PHASE18_DISCORD_SECRET;
    requireCheck(typeof secret === 'string' && secret.length > 0 && secret.length <= 512 && !/[\r\n]/.test(secret), 'PHASE18_NO_SECRET');
    checkedReceipt(await cleanup(args), false);
    const revoked = await fetcher('https://discord.com/api/oauth2/token/revoke', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), cache: 'no-store', headers: { Authorization: 'Basic ' + Buffer.from(TARGET.app + ':' + secret).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, token_type_hint: 'access_token' }) });
    requireCheck(revoked.ok, 'PHASE18_REVOKE_UNKNOWN');
    requireCheck((await grantRead()).status === 401, 'PHASE18_REVOKE_UNVERIFIED');
    // Only the just-exchanged session. Never global sign-out. No retry on uncertainty.
    const ended = await client.auth.signOut({ scope: 'local' });
    requireCheck(!ended.error, 'PHASE18_SIGNOUT');
    return 'renew';
  }
  // The provider grant is identify-only. Clean the exact pilot record atomically.
  checkedReceipt(await cleanup(args), true);
  // A fresh JWT and session are required even on an idempotent clean receipt.
  const refreshed = await client.auth.refreshSession({ refresh_token: session.refresh_token });
  const fresh = refreshed.data?.session;
  requireCheck(!refreshed.error && fresh, 'PHASE18_REFRESH');
  const newClaims = await verifiedClaims(client, fresh, user.id);
  requireCheck(newClaims.session_id === claims.session_id && noEmail(newClaims.email) && cleanMetadata(newClaims.user_metadata), 'PHASE18_REFRESH_CLAIMS');
  requireCheck(!fresh.provider_token && !fresh.provider_refresh_token && cleanUser(fresh.user, discordId), 'PHASE18_REFRESH_USER');
  const actual = await client.auth.getUser(fresh.access_token);
  requireCheck(!actual.error && actual.data.user && cleanUser(actual.data.user, discordId), 'PHASE18_AUTH_USER');
  const access = await client.rpc('il_account_erasure_self_access_v1');
  requireCheck(!access.error && access.data === true, 'PHASE18_ACCESS');
  return 'ready';
}
