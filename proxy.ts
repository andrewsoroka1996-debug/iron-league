import { NextRequest, NextResponse } from 'next/server';
import { createRequestSession } from './lib/player-session-server';
import { markPrivateSessionResponse, shouldRefreshPlayerPage } from './lib/player-session-policy';

/** Refresh only pages which actually read a private session on the server.
 * API handlers independently verify users and replay their own cookie updates.
 * No OAuth callbacks, public profiles, assets or tournament pages intercepted. */
export async function proxy(request: NextRequest) {
  const next = () => {
    const response = NextResponse.next({ request: { headers: request.headers } });
    markPrivateSessionResponse(response.headers);
    return response;
  };
  if (!shouldRefreshPlayerPage(request.nextUrl.pathname, request.nextUrl.origin, request.method, process.env, request.cookies.getAll().map(c => c.name))) return next();
  const session = createRequestSession(request);
  if (!session) return next();
  try {
    // Refresh if expired; never use claims as a replacement for page/API getUser.
    await session.client.auth.getClaims();
  } catch { /* Page checks independently; never grant access in the proxy. */ }
  // Construct only AFTER cookie mutations so downstream sees the refreshed request.
  const response = next();
  session.applyAuthCookies(response);
  return response;
}

export const config = { matcher: ['/account', '/admin/interseason-draw-preview', '/admin/interseason-results'] };
