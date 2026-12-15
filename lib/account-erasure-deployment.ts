import 'server-only';
import { erasureOAuthPilotEnabled } from './account-erasure-oauth-review.mjs';
import { erasureReviewEnabled } from './account-erasure-entry-review.mjs';
/** General mode requires independent explicit activation. Retired live pilot must stay off. */
export function accountErasureDeploymentReady(): boolean {
  return process.env.IRON_LEAGUE_ACCOUNT_ERASURE_GENERAL_ENABLED === 'true' &&
    process.env.IRON_LEAGUE_ACCOUNT_ERASURE_AGASSI_PILOT_ENABLED === 'false' &&
    process.env.IRON_LEAGUE_ACCOUNT_ERASURE_OAUTH_PILOT_ENABLED !== 'true' &&
    erasureReviewEnabled(process.env);
}

/** Pilot can only open OAuth start/callback, never confirm. */
export function accountErasureOAuthPilotReady(): boolean {
  return process.env.IRON_LEAGUE_ACCOUNT_ERASURE_GENERAL_ENABLED !== 'true' && !accountErasureDeploymentReady() && erasureOAuthPilotEnabled(process.env);
}
