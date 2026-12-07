import { readPublicAssociationSeries } from "../../../../lib/public-association-series-server";

export async function GET(request: Request) {
  return readPublicAssociationSeries(request);
}
