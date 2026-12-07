/** Independent rollout: unset/false preserves legacy operation; malformed values deny. */
type Env = Readonly<Record<string, string | undefined>>;
export type AdminAccessMode = 'legacy' | 'required' | 'blocked';
export function adminAccessMode(env: Env): AdminAccessMode {
  const flag = env.IRON_LEAGUE_ADMIN_DISCORD_REQUIRED;
  if (flag === undefined || flag === 'false') return 'legacy';
  if (flag !== 'true' || env.NODE_ENV !== 'production' || env.VERCEL_ENV !== 'production' ||
      env.PLAYER_ACCOUNTS_ENABLED !== 'true' || env.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED !== 'true' ||
      env.IRON_LEAGUE_E2E_TEST_ONLY === 'true' || env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED === 'true') return 'blocked';
  return 'required';
}

/** Same-origin checks are additional to the server-verified session. GET/HEAD are reads. */
export function adminRequestOriginAllowed(request: Request): boolean {
  const origin = 'https://ironleague.com.ua';
  const h = request.headers;
  if (new URL(request.url).origin !== origin || h.get('host') !== 'ironleague.com.ua' ||
      (h.has('x-forwarded-proto') && h.get('x-forwarded-proto') !== 'https') ||
      h.get('sec-fetch-site') === 'cross-site') return false;
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  return ['POST','PUT','PATCH','DELETE'].includes(request.method) && h.get('origin') === origin;
}

/** Testable dispatcher: never calls a legacy handler directly in required or blocked mode. */
export async function dispatchAdminAccess<T>(mode: AdminAccessMode, request: Request,
    handler: () => Promise<T>, verify: (handler: () => Promise<T>) => Promise<T>, deny: (status: 403 | 404) => T): Promise<T> {
  if (mode === 'legacy') return handler();
  if (mode === 'blocked') return deny(404);
  if (!adminRequestOriginAllowed(request)) return deny(403);
  return verify(handler);
}
