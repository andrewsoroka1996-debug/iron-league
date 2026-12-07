import { readPublicAssociationPlayoff } from "../../../../lib/public-association-playoff-server";

export async function GET(request: Request) {
  return readPublicAssociationPlayoff(request);
}
