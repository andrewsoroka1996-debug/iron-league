import 'server-only';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { createSessionCookieBridge, productionSessionConfig } from './player-session-policy';

/** No service-role credentials. Each request gets a fresh client and cookie bridge. */
export function createRequestSession(request: NextRequest) {
  const config = productionSessionConfig(process.env, request.headers.get('host'), request.headers.get('x-forwarded-proto'));
  if (!config || request.nextUrl.origin !== 'https://ironleague.com.ua') return null;
  const bridge = createSessionCookieBridge<CookieOptions>(
    () => request.cookies.getAll(), (name, value) => { request.cookies.set(name, value); },
  );
  try {
    const client = createServerClient(config.url, config.key, { cookies: { getAll: bridge.getAll, setAll: bridge.setAll } });
    return { client, applyAuthCookies(response: NextResponse) {
      bridge.apply(response.headers, (name, value, options) => { response.cookies.set(name, value, options); });
    } };
  } catch { return null; }
}
