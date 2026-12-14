/** A return hint, never a credential. No URLs, queries, or arbitrary paths. */
export const ADMIN_RETURN_PATHS = [
  '/admin', '/admin/coefficient-adjustments', '/admin/featured-matches',
  '/admin/interseason-draw-preview', '/admin/interseason-results', '/admin/news',
  '/admin/player-accounts', '/admin/player-emblems', '/admin/player-replacements',
  '/admin/player-result-submissions', '/admin/tournaments',
] as const;
export type AdminReturnPath = typeof ADMIN_RETURN_PATHS[number];
export const ADMIN_RETURN_COOKIE = 'il_admin_return_v1';
export const ADMIN_RETURN_COOKIE_PATH = '/auth/public-callback';
export const ADMIN_RETURN_MAX_AGE = 600;

export function parseAdminReturnPath(value: unknown): AdminReturnPath | null {
  return typeof value === 'string' && ADMIN_RETURN_PATHS.some(path => path === value)
    ? value as AdminReturnPath : null;
}

export function adminLoginPath(value: unknown, oauthError = false): string {
  const query = new URLSearchParams({ next: parseAdminReturnPath(value) ?? '/admin' });
  if (oauthError) query.set('oauth', 'error');
  return `/admin/login?${query}`;
}

/** Same-origin navigation hint only; always clear it on a regular player login. */
export function adminReturnCookieHeader(value: unknown): string {
  const path = parseAdminReturnPath(value);
  return `${ADMIN_RETURN_COOKIE}=${path ?? ''}; Path=${ADMIN_RETURN_COOKIE_PATH}; Max-Age=${path ? ADMIN_RETURN_MAX_AGE : 0}; Secure; SameSite=Lax`;
}
