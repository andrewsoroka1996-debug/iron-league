/** Pure request/refresh policy. A cookie's existence is never proof of identity. */
type Env = Readonly<Record<string, string | undefined>>;
const ORIGIN = 'https://ironleague.com.ua';
const DB_ORIGIN = 'https://mrihbcbmpzenhepaglcm.supabase.co';
const SESSION_COOKIE = /^sb-mrihbcbmpzenhepaglcm-auth-token(?:\.\d+)?$/;

export function productionSessionConfig(env: Env, host: string | null, proto: string | null) {
  if (env.NODE_ENV !== 'production' || env.VERCEL_ENV !== 'production' ||
      env.IRON_LEAGUE_E2E_TEST_ONLY === 'true' || host !== 'ironleague.com.ua' ||
      (proto !== null && proto !== 'https') || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) return null;
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    if (url.origin !== DB_ORIGIN || url.pathname !== '/' || url.username || url.password || url.search || url.hash) return null;
    return { url: DB_ORIGIN, key: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
  } catch { return null; }
}

export function shouldRefreshPlayerPage(path: string, origin: string, method: string, env: Env, cookieNames: readonly string[]) {
  if (origin !== ORIGIN || method !== 'GET' || !cookieNames.some(name => SESSION_COOKIE.test(name))) return false;
  if (path === '/account') return env.PLAYER_ACCOUNTS_ENABLED === 'true';
  if ((path === '/admin' || path.startsWith('/admin/')) && env.IRON_LEAGUE_ADMIN_DISCORD_REQUIRED === 'true') return true;
  if (path === '/admin/interseason-draw-preview' || path === '/admin/interseason-results') {
    return env.IRON_LEAGUE_INTERSEASON_WRITE_ENABLED === 'true' &&
      env.IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED === 'true' &&
      (path !== '/admin/interseason-results' || env.IRON_LEAGUE_INTERSEASON_RESULTS_ENABLED === 'true') &&
      !!env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS?.trim();
  }
  return false;
}

export function markPrivateSessionResponse(headers: Headers) {
  headers.set('Cache-Control', 'private, no-store');
  // Preserve framework RSC/content-negotiation Vary fields instead of replacing them.
  const vary = (headers.get('Vary') ?? '').split(',').map(v => v.trim()).filter(Boolean);
  if (!vary.includes('*') && !vary.some(v => v.toLowerCase() === 'cookie')) vary.push('Cookie');
  headers.set('Vary', vary.join(', '));
}

/** Request-scoped cookie bridge, reusable without Next/Supabase in tests. */
export function createSessionCookieBridge<T>(read: () => {name: string; value: string}[], update: (name: string, value: string) => void) {
  const changes: {name: string; value: string; options: T}[] = [];
  const cacheHeaders: Record<string, string> = {};
  return {
    getAll: read,
    setAll(items: {name: string; value: string; options: T}[], headers?: Record<string, string>) {
      for (const item of items) { update(item.name, item.value); changes.push(item); }
      for (const [name, value] of Object.entries(headers ?? {})) {
        const lower = name.toLowerCase();
        if (lower === 'expires' || lower === 'pragma') cacheHeaders[lower] = value;
      }
    },
    apply(headers: Headers, write: (name: string, value: string, options: T) => void) {
      for (const item of changes) write(item.name, item.value, item.options);
      for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
      markPrivateSessionResponse(headers);
    },
  };
}
