import 'server-only';
/** Deliberate source interlock. A deployment flag alone cannot enable erasure.
 * Do not remove until SQL, RLS, all writer/reader fences and OAuth are validated.
 */
export function accountErasureDeploymentReady(): boolean {
  return false;
}
