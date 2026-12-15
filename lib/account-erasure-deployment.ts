import 'server-only';
import { erasureOAuthPilotEnabled } from './account-erasure-oauth-review.mjs';
/** Deliberate source interlock. A deployment flag alone cannot enable erasure.
 * Do not remove until SQL, RLS, all writer/reader fences and OAuth are validated.
 */
export function accountErasureDeploymentReady(): boolean {
  return false;
}

/** Pilot can only open OAuth start/callback, never confirm. */
export function accountErasureOAuthPilotReady(): boolean {
  return !accountErasureDeploymentReady() && erasureOAuthPilotEnabled(process.env);
}
