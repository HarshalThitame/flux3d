import { z } from "zod";
import {
  studioEnabled,
  studioOwner,
  guestOwner,
} from "@/lib/quote/studio-access";
import { recordStudio } from "@/lib/quote/studio-activity";
import { rateLimitResponse } from "@/lib/rate-limit";
const event = z.object({
  kind: z.enum([
    "Opened",
    "Selected",
    "Import failed",
    "Imported",
    "Upload failed",
    "Cart save failed",
  ]),
  count: z.number().int().min(0).max(10000),
  device: z.enum(["Mobile", "Desktop"]),
});
export async function POST(req: Request) {
  if (
    !studioEnabled() ||
    req.headers.get("origin") !== new URL(req.url).origin ||
    Number(req.headers.get("content-length") ?? Infinity) > 512
  )
    return new Response(null, { status: 403 });
  if (
    !(
      await rateLimitResponse(req, {
        prefix: "iq-activity",
        windowSeconds: 60,
        maxRequests: 50,
      })
    ).success
  )
    return new Response(null, { status: 429 });
  const body = event.safeParse(await req.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 400 });
  const { kind, ...detail } = body.data;
  recordStudio(
    req,
    (await studioOwner()) ?? (await guestOwner()),
    kind,
    detail,
  );
  return new Response(null, { status: 204 });
}
