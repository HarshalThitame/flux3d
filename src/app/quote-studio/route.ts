import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getCspNonce } from "@/lib/csp";
import { studioEnabled } from "@/lib/quote/studio-access";

export async function GET() {
  if (!studioEnabled()) return new Response(null, { status: 404 });
  const nonce = await getCspNonce();
  const html = await readFile(
    join(process.cwd(), "quote-studio-preview", "Quote-Studio.html"),
    "utf8",
  );
  return new Response(
    html
      .replace(
        "<body>",
        process.env.FLUX_STUDIO_PRICING === "1"
          ? '<body data-activity data-relay="true" data-pricing="v2">'
          : '<body data-activity data-relay="true">',
      )
      .replace(
        " data-activity",
        process.env.FLUX_STUDIO_OWNER_ID ? " data-activity" : "",
      )
      .replace("<script>", '<script nonce="' + nonce + '">'),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "SAMEORIGIN",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}
