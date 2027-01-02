import { cardImage } from "@/lib/card-image";
import { sharedCard } from "@/lib/public-data";
import { shortLink } from "@/lib/site";
import { reportServerError } from "@/lib/server/report";

/** The card as a PNG: the link preview in chats, and the file people save. */
export async function GET(_request: Request, { params }: RouteContext<"/s/[code]/image">) {
  const { code } = await params;
  const shared = await sharedCard(code);
  if (!shared) return new Response("This card no longer exists", { status: 404 });
  try {
    return await cardImage(shared, shortLink(`/s/${code}`));
  } catch (e) {
    await reportServerError(e, "card image failed", `/s/${code}/image`);
    return new Response("The card could not be drawn", { status: 500 });
  }
}
