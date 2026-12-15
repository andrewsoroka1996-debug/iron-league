import { NextRequest, NextResponse } from 'next/server';
import { accountErasureDeploymentReady, accountErasureOAuthPilotReady } from '../../../../../lib/account-erasure-deployment';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(request:NextRequest) {
  // No auth, body, environment dependency or privileged import while disabled.
  if (!accountErasureDeploymentReady() && !accountErasureOAuthPilotReady()) return NextResponse.json({status:'unavailable'},{status:404,headers:{'Cache-Control':'private, no-store'}});
  const { callbackErasure } = await import('../../../../../lib/account-erasure-oauth-server');
  return callbackErasure(request);
}
