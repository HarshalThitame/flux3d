import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isCurrentUserAdmin } from "@/lib/admin/server";
import { getCspNonce } from "@/lib/csp";

export async function GET() {
  if (!process.env.FLUX_STUDIO_KEY || !(await isCurrentUserAdmin()))
    return new Response(null, { status: 404 });
  const nonce = await getCspNonce();
  const html = await readFile(
    join(process.cwd(), "quote-studio-preview", "Quote-Studio.html"),
    "utf8",
  );
  return new Response(
    html
      .replace("<body>", '<body data-relay="true" data-pricing="v2">')
      .replace(
        "<script>",
        nonce ? '<script nonce="' + nonce + '">' : "<script>",
      ),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "DENY",
      },
    },
  );
}
