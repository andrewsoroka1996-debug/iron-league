import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { adminAccessMode, dispatchAdminAccess } from './admin-access-policy';
import { withPlayerAccountAdminDiscordGuard } from './player-account-admin-access-server';
import { markPrivateSessionResponse } from './player-session-policy';

/** Each legacy Route Handler calls this before any privileged read/write or body parsing. */
export async function withLegacyAdminAccess(request: NextRequest, handler: () => Promise<NextResponse>): Promise<NextResponse> {
  return dispatchAdminAccess(adminAccessMode(process.env), request, handler,
    (authorizedHandler) => withPlayerAccountAdminDiscordGuard(request, authorizedHandler),
    (status) => {
      const result = NextResponse.json({error: status === 403 ? 'Недозволене джерело запиту' : 'Недоступно'}, {status});
      markPrivateSessionResponse(result.headers);
      return result;
    });
}
