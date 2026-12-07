import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { productionSessionConfig } from './player-session-policy';

/** Page reads use the cookies forwarded by the narrowly scoped proxy.
 * getUser at the caller still verifies identity; proxy refresh is not authorization. */
export async function createPageSessionClient() {
  const h = await headers();
  const config = productionSessionConfig(process.env, h.get('host'), h.get('x-forwarded-proto'));
  if (!config) return null;
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: { getAll: () => store.getAll(), setAll: () => { /* Server Components cannot persist cookies. */ } },
  });
}
