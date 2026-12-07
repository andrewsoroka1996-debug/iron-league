import { NextRequest, NextResponse } from "next/server";
import { withPlayerAccountAdminDiscordGuard } from "../../../../lib/player-account-admin-access-server";
import { handleAdminProfileRequest } from "../../../../lib/player-profile-request-server";

import { ACCOUNT_JSON_MAX_BYTES, checkAccountPost } from "../../../../lib/player-account-request-policy";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Two independent factors: verified allowlisted Discord session + ADMIN_PASSWORD.
// Never put the admin password in a URL or server log.
export async function POST(request: NextRequest) {
  const gate = checkAccountPost(request, process.env, "application/json", ACCOUNT_JSON_MAX_BYTES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
  return withPlayerAccountAdminDiscordGuard(request, () => handleAdminProfileRequest(request));
}
