import { connection } from "next/server";
import { DataError } from "@/lib/data";
import { createShare, parseShareRequest, shareConfig } from "@/lib/server/share";
import { reportServerError } from "@/lib/server/report";

/**
 * GET /api/share returns {"configured": true} when this server can make cards, so pages can
 * leave the Share buttons out on a server without SUPABASE_SECRET_KEY.
 */
export async function GET() {
  // Read the environment when asked, not once at build time (a build may not have the key).
  await connection();
  return Response.json({ configured: !!shareConfig() }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/share with the user's access token (Authorization: Bearer <token>) and what to
 * share, for example {"kind": "result", "groupId": "...", "ref": "<match id>"}. Returns
 * {"code": "..."} for the link /s/<code>. The card itself is built here from real data.
 */
export async function POST(request: Request) {
  const config = shareConfig();
  if (!config) return Response.json({ error: "Sharing is not set up on this server yet." }, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in to continue" }, { status: 401 });
  try {
    const code = await createShare(config, token, parseShareRequest(await request.json().catch(() => null)));
    return Response.json({ code });
  } catch (e) {
    if (e instanceof DataError) return Response.json({ error: e.message }, { status: e.status });
    await reportServerError(e, "share failed", "/api/share");
    return Response.json({ error: "The card could not be made. Try again." }, { status: 500 });
  }
}
