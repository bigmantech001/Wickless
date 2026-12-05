import { actionJson, actionHeaders } from "../../lib/actions";
import { CLUSTER } from "../../lib/solana-server";

export const dynamic = "force-dynamic";

/** Maps website URLs to Action APIs so Blink clients unfurl /blink links. */
export function GET() {
  return actionJson(CLUSTER, {
    rules: [
      { pathPattern: "/blink", apiPath: "/api/actions/band" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
}

export function OPTIONS() {
  return new Response(null, { headers: actionHeaders(CLUSTER) });
}
