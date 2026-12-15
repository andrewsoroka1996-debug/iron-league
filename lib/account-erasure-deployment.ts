import 'server-only';
import { erasureOAuthPilotEnabled } from './account-erasure-oauth-review.mjs';
import { erasureReviewEnabled } from './account-erasure-entry-review.mjs';
/** One-account pilot ONLY. The SQL pilot-access RPC and the restricted SQL
 * confirmation routine are independently required. No general activation path.
 */
export function accountErasureDeploymentReady(): boolean {
  return process.env.IRON_LEAGUE_ACCOUNT_ERASURE_AGASSI_PILOT_ENABLED === 'true' &&
    process.env.IRON_LEAGUE_ACCOUNT_ERASURE_OAUTH_PILOT_ENABLED !== 'true' &&
    erasureReviewEnabled(process.env);
}

/** Pilot can only open OAuth start/callback, never confirm. */
export function accountErasureOAuthPilotReady(): boolean {
  return !accountErasureDeploymentReady() && erasureOAuthPilotEnabled(process.env);
}
