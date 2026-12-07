import type { NextRequest } from "next/server";
import { withLegacyAdminAccess } from "../../../../lib/admin-access-server";
import { readPublicAssociationPlayoff } from "../../../../lib/public-association-playoff-server";

export async function GET(request: NextRequest) {
  return withLegacyAdminAccess(request, async () => {
  return readPublicAssociationPlayoff(request);
  });
}
