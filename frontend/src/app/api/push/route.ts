import { flushPush, pushConfig } from "@/lib/server/push";
import { reportServerError } from "@/lib/server/report";

/**
 * POST /api/push with the user's access token (Authorization: Bearer <token>). Sends the
 * push notifications the database has queued. The app calls it straight after an action
 * that may notify someone (a friend request, a challenge, a dispute, a join request).
 */
export async function POST(request: Request) {
  const config = pushConfig();
  if (!config) return Response.json({ error: "Notifications are not set up on this server yet." }, { status: 503 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in to continue" }, { status: 401 });
  try {
    return Response.json(await flushPush(config, token));
  } catch (e) {
    if (e instanceof Error && e.message === "unauthorized") return Response.json({ error: "Sign in to continue" }, { status: 401 });
    await reportServerError(e, "push flush failed", "/api/push");
    return Response.json({ error: "Notifications could not be sent." }, { status: 500 });
  }
}
